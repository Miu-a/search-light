import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { ExtensionState } from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

const TARGET = 'search-light@icedman.github.com';
const MODIFIERS = {
  Control: 'Control_L',
  Primary: 'Control_L',
  Super: 'Super_L',
  Shift: 'Shift_L',
  Alt: 'Alt_L',
};

const sleep = (ms) =>
  new Promise((resolve) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      resolve();
      return GLib.SOURCE_REMOVE;
    }),
  );

const stateName = (state) =>
  Object.keys(ExtensionState).find((k) => ExtensionState[k] === state) ??
  String(state);

const keyval = (name) => {
  const value = Clutter[`KEY_${name}`] ?? Clutter[`KEY_${name.toLowerCase()}`];
  if (value === undefined) throw new Error(`unknown key ${name}`);
  return value;
};

let started = false;

export default class SmokeDriver extends Extension {
  enable() {
    if (started) return;
    started = true;
    this._out = GLib.getenv('SMOKE_OUT');
    this._scenario = GLib.getenv('SMOKE_SCENARIO');
    if (Main.layoutManager._startingUp) {
      Main.layoutManager.connectObject(
        'startup-complete',
        () => this._run(),
        this,
      );
    } else {
      this._run();
    }
  }

  disable() {
    Main.layoutManager.disconnectObject(this);
  }

  async _run() {
    const steps = [];
    let ok = true;
    try {
      const backend =
        Clutter.get_default_backend?.() ??
        global.stage.get_context().get_backend();
      this._keyboard = backend
        .get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
      this._pointer = backend
        .get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
      const [, bytes] = GLib.file_get_contents(this._scenario);
      const lines = new TextDecoder()
        .decode(bytes)
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));
      for (const line of lines) {
        console.log(`[smoke] ${line}`);
        const detail = await this._step(line);
        steps.push({ step: line, ok: true, detail });
      }
    } catch (e) {
      ok = false;
      steps.push({ step: e.step ?? 'driver', ok: false, detail: String(e) });
    }
    GLib.file_set_contents(
      `${this._out}/result.json`,
      JSON.stringify({ ok, steps }, null, 2),
    );
    global.context.terminate();
  }

  async _step(line) {
    const [cmd, ...args] = line.split(/\s+/);
    const arg = args.join(' ');
    try {
      switch (cmd) {
        case 'state':
          return await this._expectState(args[0]);
        case 'key':
          return await this._key(arg);
        case 'type':
          return await this._type(arg);
        case 'hold':
          return await this._hold(args[0], Number(args[1]));
        case 'click':
          return await this._click(arg);
        case 'wait':
          await sleep(Number(arg));
          return '';
        case 'extension':
          if (arg === 'disable') Main.extensionManager.disableExtension(TARGET);
          else Main.extensionManager.enableExtension(TARGET);
          await sleep(500);
          return arg;
        case 'overview':
          return await this._overview(arg === 'show');
        case 'visible':
          return this._expectVisible(arg === 'true');
        case 'results':
          return await this._expectResult(arg);
        case 'set':
          return this._set(args[0], args.slice(1).join(' '));
        case 'screenshot':
          return await this._screenshot(arg);
        default:
          throw new Error(`unknown step ${cmd}`);
      }
    } catch (e) {
      e.step = line;
      throw e;
    }
  }

  async _expectState(expected) {
    let ext;
    for (let i = 0; i < 100; i++) {
      ext = Main.extensionManager.lookup(TARGET);
      if (ext && stateName(ext.state) === expected) return expected;
      await sleep(100);
    }
    const actual = ext ? stateName(ext.state) : 'NOT_FOUND';
    throw new Error(`state ${actual}, expected ${expected}: ${ext?.error ?? ''}`);
  }

  _press(value, pressed) {
    this._keyboard.notify_keyval(
      GLib.get_monotonic_time(),
      value,
      pressed ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED,
    );
  }

  _keyvals(accelerator) {
    const mods = [...accelerator.matchAll(/<(\w+)>/g)].map((m) =>
      keyval(MODIFIERS[m[1]] ?? m[1]),
    );
    return [...mods, keyval(accelerator.replace(/<\w+>/g, ''))];
  }

  async _key(accelerators) {
    let activated = 0;
    const id = global.display.connect('accelerator-activated', () => activated++);
    for (const accelerator of accelerators.split(' ')) {
      const values = this._keyvals(accelerator);
      values.forEach((v) => this._press(v, true));
      values.reverse().forEach((v) => this._press(v, false));
    }
    await sleep(300);
    global.display.disconnect(id);
    return `accelerator-activated x${activated}`;
  }

  async _hold(accelerator, ms) {
    const keyboard = new Gio.Settings({
      schema_id: 'org.gnome.desktop.peripherals.keyboard',
    });
    keyboard.set_boolean('repeat', true);
    let activated = 0;
    const id = global.display.connect('accelerator-activated', () => activated++);
    const values = this._keyvals(accelerator);
    values.forEach((v) => this._press(v, true));
    await sleep(ms);
    values.reverse().forEach((v) => this._press(v, false));
    await sleep(300);
    global.display.disconnect(id);
    keyboard.set_boolean('repeat', false);
    if (activated !== 1) throw new Error(`accelerator-activated x${activated}, expected x1`);
    return `accelerator-activated x${activated}`;
  }

  async _type(text) {
    for (const ch of text) {
      const value = Clutter.unicode_to_keysym(ch.codePointAt(0));
      this._press(value, true);
      this._press(value, false);
      await sleep(30);
    }
    return '';
  }

  async _click(target) {
    let [x, y] = target.split(',').map(Number);
    if (target === 'panel-icon') {
      const actor = Main.overview.searchLight?._indicator;
      if (!actor?.mapped) throw new Error(`${target} is not on screen`);
      const [ax, ay] = actor.get_transformed_position();
      const [w, h] = actor.get_transformed_size();
      [x, y] = [ax + w / 2, ay + h / 2];
    } else if (isNaN(x) || isNaN(y)) {
      throw new Error(`click needs panel-icon or x,y`);
    }
    this._pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    await sleep(300);
    const time = GLib.get_monotonic_time();
    this._pointer.notify_button(time, Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    this._pointer.notify_button(time, Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    await sleep(300);
    return `${Math.round(x)},${Math.round(y)}`;
  }

  async _overview(show) {
    if (show) Main.overview.show();
    else Main.overview.hide();
    for (let i = 0; i < 50 && Main.overview.visible !== show; i++) {
      await sleep(100);
    }
    if (Main.overview.visible !== show) {
      throw new Error(`overview visible=${Main.overview.visible}`);
    }
    return String(show);
  }

  _expectVisible(expected) {
    const actual = Boolean(
      Main.overview.searchLight?.mainContainer?.visible &&
        Main.overview.searchLight.mainContainer.opacity > 0,
    );
    if (actual !== expected) {
      const sl = Main.overview.searchLight;
      throw new Error(
        `search light visible=${actual}, expected ${expected} ` +
          `(overview.visible=${Main.overview.visible} inOverview=${sl?._inOverview} ` +
          `_visible=${sl?._visible} opacity=${sl?.mainContainer?.opacity})`,
      );
    }
    return String(actual);
  }

  async _expectResult(text) {
    const labels = (actor) =>
      actor.visible
        ? [
            ...(typeof actor.text === 'string' && actor.text ? [actor.text] : []),
            ...actor.get_children().flatMap(labels),
          ]
        : [];
    let found = [];
    for (let i = 0; i < 50; i++) {
      const results = Main.overview.searchLight?._searchResults;
      found = results ? labels(results) : [];
      if (found.some((t) => t.includes(text))) return text;
      await sleep(100);
    }
    throw new Error(`no result "${text}" in [${found.join(', ')}]`);
  }

  _set(key, value) {
    const ext = Main.extensionManager.lookup(TARGET);
    const settings = ext.stateObj.getSettings(ext.metadata['schema-id']);
    settings.set_value(key, GLib.Variant.parse(null, value, null, null));
    return `${key}=${value}`;
  }

  async _screenshot(name) {
    if (GLib.getenv('SMOKE_SHOTS') !== '1') return 'skipped, run with SHOTS=1';
    const file = Gio.File.new_for_path(`${this._out}/${name}`);
    const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Promise((resolve, reject) =>
      new Shell.Screenshot().screenshot(false, stream, (shooter, res) => {
        try {
          shooter.screenshot_finish(res);
          resolve();
        } catch (e) {
          reject(e);
        }
      }),
    );
    stream.close(null);
    const size = file.query_info('standard::size', 0, null).get_size();
    if (size === 0) throw new Error(`${name} is empty`);
    return file.get_path();
  }
}
