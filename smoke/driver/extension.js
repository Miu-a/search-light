import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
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
    this._unredirectOff = 0;
    const compositor = global.compositor;
    const disable = compositor.disable_unredirect.bind(compositor);
    const enable = compositor.enable_unredirect.bind(compositor);
    const fromTarget = () => new Error().stack.includes(`/extensions/${TARGET}/`);
    compositor.disable_unredirect = () => {
      if (fromTarget()) this._unredirectOff++;
      disable();
    };
    compositor.enable_unredirect = () => {
      if (fromTarget()) this._unredirectOff--;
      enable();
    };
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
      this._touch = backend
        .get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.TOUCHSCREEN_DEVICE);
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
        case 'unredirect':
          if (this._unredirectOff !== Number(arg)) {
            throw new Error(
              `unredirect disabled ${this._unredirectOff} times, expected ${arg}`,
            );
          }
          return arg;
        case 'lock':
          return await this._lock(arg !== 'off');
        case 'prefs':
          return await this._prefs(args);
        case 'launch':
          this._app(arg).launch(0, -1, Shell.AppLaunchGpu.DEFAULT);
          return arg;
        case 'monitors':
          return await this._monitors(Number(arg));
        case 'monitor-list':
          return await this._monitorList(Number(arg));
        case 'quit':
          this._app(arg).request_quit();
          return arg;
        case 'app':
          return await this._expectAppState(args[0], args[1]);
        case 'zone':
          if (/^\d/.test(arg)) return this._zone(arg);
          if (this._zoneHit !== arg) {
            throw new Error(`zone got ${this._zoneHit}, expected ${arg}`);
          }
          return arg;
        case 'press':
          return await this._buttonDown(arg);
        case 'move':
          return await this._movePointer(arg);
        case 'release':
          return await this._buttonUp();
        case 'hold':
          return await this._hold(args[0], Number(args[1]));
        case 'click':
          return await this._click(arg);
        case 'menus': {
          const open = Object.keys(Main.panel.statusArea).filter(
            (name) => Main.panel.statusArea[name].menu?.isOpen,
          );
          if ((open.length === 0) !== (arg === 'closed')) {
            throw new Error(`open panel menus: [${open.join(', ')}]`);
          }
          return open.join(', ');
        }
        case 'tap':
          return await this._tap(arg);
        case 'scroll':
          return await this._scroll(arg);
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
        case 'drop-results':
          Main.overview.searchLight._searchResults._clearDisplay();
          return '';
        case 'answer':
          return this._expectAnswer(arg);
        case 'clipboard':
          return await this._expectClipboard(arg);
        case 'set':
          return this._set(args[0], args.slice(1).join(' '));
        case 'setting':
          return this._expectSetting(args[0], args.slice(1).join(' '));
        case 'gset':
          return this._gset(args[0], args[1], args.slice(2).join(' '));
        case 'behind':
          return await this._expectBehind(arg);
        case 'styles':
          return this._expectStyles();
        case 'backdrop':
          return await this._expectBackdrop(args.at(-1), args.length > 1);
        case 'content':
          return await this._expectContent(arg);
        case 'icon':
          return await this._expectContent(
            arg,
            Main.overview.searchLight?._indicator,
          );
        case 'animations':
          // the shell turns them off without 3D acceleration
          St.Settings.get().uninhibit_animations();
          return String(St.Settings.get().enable_animations);
        case 'fade':
          return await this._expectFade(arg);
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

  _point(target) {
    const [x, y] = target.split(',').map(Number);
    const sl = Main.overview.searchLight;
    const draggable = (actor) =>
      actor._draggable && actor.mapped
        ? actor
        : actor.get_children().map(draggable).find(Boolean);
    const actors = {
      'panel-icon': sl?._indicator,
      'search-entry': sl?._entry,
      'calculator-row': sl?._calculator,
      'result-icon': sl?._searchResults && draggable(sl._searchResults),
    };
    if (target in actors) {
      const actor = actors[target];
      if (!actor?.mapped) throw new Error(`${target} is not on screen`);
      const [ax, ay] = actor.get_transformed_position();
      const [w, h] = actor.get_transformed_size();
      return [ax + w / 2, ay + h / 2];
    }
    if (isNaN(x) || isNaN(y)) {
      throw new Error(`target needs ${Object.keys(actors).join(', ')} or x,y`);
    }
    return [x, y];
  }

  async _click(target) {
    const [x, y] = this._point(target);
    this._pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    await sleep(300);
    const time = GLib.get_monotonic_time();
    this._pointer.notify_button(time, Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    this._pointer.notify_button(time, Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    await sleep(300);
    return `${Math.round(x)},${Math.round(y)}`;
  }

  async _buttonDown(target) {
    // search results can still move into place, as on GNOME 48
    let x, y;
    for (let i = 0; i < 10; i++) {
      [x, y] = this._point(target);
      this._pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
      await sleep(300);
      const [nx, ny] = this._point(target);
      if (nx === x && ny === y) break;
    }
    this._pointer.notify_button(
      GLib.get_monotonic_time(),
      Clutter.BUTTON_PRIMARY,
      Clutter.ButtonState.PRESSED,
    );
    this._at = [x, y];
    return `${Math.round(x)},${Math.round(y)}`;
  }

  async _movePointer(target) {
    const [x0, y0] = this._at;
    const [x1, y1] = this._point(target);
    for (let i = 1; i <= 20; i++) {
      this._pointer.notify_absolute_motion(
        GLib.get_monotonic_time(),
        x0 + ((x1 - x0) * i) / 20,
        y0 + ((y1 - y0) * i) / 20,
      );
      await sleep(30);
    }
    this._at = [x1, y1];
    await sleep(300);
    return `${Math.round(x1)},${Math.round(y1)}`;
  }

  async _buttonUp() {
    this._pointer.notify_button(
      GLib.get_monotonic_time(),
      Clutter.BUTTON_PRIMARY,
      Clutter.ButtonState.RELEASED,
    );
    await sleep(500);
    return '';
  }

  _zone(target) {
    const [x, y] = this._point(target);
    const zone = new St.Widget({
      reactive: true,
      style: 'background-color: black;',
      x: x - 50,
      y: y - 50,
      width: 100,
      height: 100,
    });
    this._zoneHit = 'empty';
    zone.connect('button-press-event', () => {
      this._zoneHit = 'click';
      return Clutter.EVENT_STOP;
    });
    zone._delegate = {
      handleDragOver: () => DND.DragMotionResult.COPY_DROP,
      acceptDrop: () => {
        this._zoneHit = 'drop';
        return true;
      },
    };
    global.window_group.add_child(zone);
    return `${Math.round(x)},${Math.round(y)}`;
  }

  async _monitors(count) {
    const call = (method, params) =>
      new Promise((resolve, reject) =>
        Gio.DBus.session.call(
          'org.gnome.Mutter.DisplayConfig',
          '/org/gnome/Mutter/DisplayConfig',
          'org.gnome.Mutter.DisplayConfig',
          method,
          params,
          null,
          Gio.DBusCallFlags.NONE,
          -1,
          null,
          (conn, res) => {
            try {
              resolve(conn.call_finish(res).deepUnpack());
            } catch (e) {
              reject(e);
            }
          },
        ),
      );
    const [serial, monitors] = await call('GetCurrentState', null);
    if (monitors.length < count) {
      throw new Error(`only ${monitors.length} monitors exist`);
    }
    let x = 0;
    const logical = monitors.slice(0, count).map(([[connector], modes], i) => {
      const mode =
        modes.find((m) => m[6]['is-current']?.unpack()) ?? modes[0];
      const config = [x, 0, 1.0, 0, i === 0, [[connector, mode[0], {}]]];
      x += mode[1];
      return config;
    });
    await call(
      'ApplyMonitorsConfig',
      new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [serial, 1, logical, {}]),
    );
    for (let i = 0; i < 50 && Main.layoutManager.monitors.length !== count; i++) {
      await sleep(100);
    }
    if (Main.layoutManager.monitors.length !== count) {
      throw new Error(`${Main.layoutManager.monitors.length} monitors active`);
    }
    await sleep(500);
    return `stage ${global.stage.width}x${global.stage.height}`;
  }

  async _monitorList(expected) {
    if (!this._monitorsConfig) {
      const path = Main.extensionManager.lookup(TARGET).path;
      const { MonitorsConfig } = await import(`file://${path}/monitors.js`);
      this._monitorsConfig = new MonitorsConfig();
      this._monitorListUpdates = 0;
      this._monitorListSeen = 0;
      this._monitorsConfig.connect('updated', () => this._monitorListUpdates++);
    }
    for (let i = 0; i < 50 && this._monitorListUpdates === this._monitorListSeen; i++) {
      await sleep(100);
    }
    if (this._monitorListUpdates === this._monitorListSeen) {
      throw new Error('monitor list did not update');
    }
    this._monitorListSeen = this._monitorListUpdates;
    const names = this._monitorsConfig.monitors.map((m) => m.connector);
    if (names.length !== expected) {
      throw new Error(`monitor list [${names.join(', ')}]`);
    }
    return names.join(', ');
  }

  _app(id) {
    const app = Shell.AppSystem.get_default().lookup_app(id);
    if (!app) throw new Error(`app ${id} not found`);
    return app;
  }

  async _expectAppState(id, expected) {
    const app = this._app(id);
    const state = () =>
      Object.keys(Shell.AppState).find((k) => Shell.AppState[k] === app.state);
    const start = GLib.get_monotonic_time();
    for (let i = 0; i < 300 && state() !== expected.toUpperCase(); i++) {
      await sleep(100);
    }
    if (state() !== expected.toUpperCase()) {
      throw new Error(`app ${id} is ${state()}, expected ${expected}`);
    }
    const ms = Math.round((GLib.get_monotonic_time() - start) / 1000);
    return `${expected} after ${ms} ms`;
  }

  async _tap(target) {
    const [x, y] = this._point(target);
    const time = GLib.get_monotonic_time();
    this._touch.notify_touch_down(time, 0, x, y);
    this._touch.notify_touch_up(time, 0);
    await sleep(300);
    return `${Math.round(x)},${Math.round(y)}`;
  }

  async _scroll(target) {
    const [x, y] = this._point(target);
    this._pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    await sleep(300);
    this._pointer.notify_discrete_scroll(
      GLib.get_monotonic_time(),
      Clutter.ScrollDirection.DOWN,
      Clutter.ScrollSource.WHEEL,
    );
    await sleep(300);
    return `${Math.round(x)},${Math.round(y)}`;
  }

  async _lock(locked) {
    if (locked) Main.sessionMode.pushMode('unlock-dialog');
    else Main.sessionMode.popMode('unlock-dialog');
    for (let i = 0; i < 50 && Main.sessionMode.isLocked !== locked; i++) {
      await sleep(100);
    }
    if (Main.sessionMode.isLocked !== locked) {
      throw new Error(`session mode ${Main.sessionMode.currentMode}`);
    }
    return Main.sessionMode.currentMode;
  }

  async _prefs(inputs) {
    const prefsWindow = () =>
      global.display
        .list_all_windows()
        .find((w) => w.get_wm_class() === 'org.gnome.Shell.Extensions');
    Main.extensionManager.openExtensionPrefs(TARGET, '', {});
    for (let i = 0; i < 100 && !prefsWindow(); i++) await sleep(100);
    const win = prefsWindow();
    if (!win) throw new Error('preferences window did not open');
    await sleep(2000);
    for (const input of inputs) {
      if (input.endsWith('.png')) await this._screenshot(input);
      else if (input.includes(',')) await this._click(input);
      else await this._key(input);
      await sleep(700);
    }
    const title = win.get_title();
    win.delete(global.get_current_time());
    await sleep(500);
    return title;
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
    const sl = Main.overview.searchLight;
    const actual = Boolean(
      sl?.mainContainer?.visible && sl.mainContainer.opacity > 0,
    );
    const hidden = !sl?.mainContainer?.visible && !sl?._clickCatcher?.visible;
    if (expected ? !actual : !hidden) {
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

  _expectAnswer(expected) {
    const row = Main.overview.searchLight._calculator;
    const answer = row.visible ? row._answer.text.replace('= ', '') : 'none';
    if (answer !== expected) {
      throw new Error(`the answer is ${answer}, expected ${expected}`);
    }
    return answer;
  }

  async _expectClipboard(expected) {
    const text = await new Promise((resolve) => {
      St.Clipboard.get_default().get_text(
        St.ClipboardType.CLIPBOARD,
        (_, content) => resolve(content),
      );
    });
    if (text !== expected) {
      throw new Error(`the clipboard holds ${text}, expected ${expected}`);
    }
    return text;
  }

  _set(key, value) {
    const ext = Main.extensionManager.lookup(TARGET);
    const settings = ext.stateObj.getSettings(ext.metadata['schema-id']);
    settings.set_value(key, GLib.Variant.parse(null, value, null, null));
    return `${key}=${value}`;
  }

  _expectSetting(key, expected) {
    const ext = Main.extensionManager.lookup(TARGET);
    const settings = ext.stateObj.getSettings(ext.metadata['schema-id']);
    const stored = settings.get_user_value(key)?.print(false) ?? 'default';
    if (expected === 'changed' && stored !== 'default') return stored;
    const actual =
      expected === 'default' ? stored : settings.get_value(key).print(false);
    if (actual !== expected) {
      throw new Error(`${key} is ${actual}, expected ${expected}`);
    }
    return actual;
  }

  _gset(schema, key, value) {
    new Gio.Settings({ schema_id: schema }).set_value(
      key,
      GLib.Variant.parse(null, value, null, null),
    );
    return `${schema} ${key}=${value}`;
  }

  _expectStyles() {
    const files = Object.values(Main.overview.searchLight._style.styles);
    const paths = files.map((file) => file.get_path());
    const misplaced = paths.filter(
      (path) => !path.startsWith(GLib.get_user_runtime_dir()),
    );
    if (!paths.length || misplaced.length) {
      throw new Error(`stylesheets ${paths.join(', ')}`);
    }
    return paths.join(', ');
  }

  // reads a row above the search entry, where nothing covers the background
  async _expectBehind(expected) {
    const [x, y, w] = this._popupArea();
    const row = (await this._pixels(x + 40, y + 2, w - 80, 1)).map(
      ([red]) => red,
    );
    const range = Math.max(...row) - Math.min(...row);
    const edge = Math.max(
      ...row.slice(1).map((value, i) => Math.abs(value - row[i])),
    );
    const found = range < 64 ? 'nothing' : edge < 32 ? 'blurred' : 'sharp';
    const detail = `${found}, range ${range}, sharpest edge ${edge}`;
    if (found !== expected) throw new Error(detail);
    return detail;
  }

  _popupArea() {
    const popup = Main.overview.searchLight?.mainContainer;
    if (!popup?.mapped) throw new Error('popup is not shown');
    return [
      ...popup.get_transformed_position(),
      ...popup.get_transformed_size(),
    ].map(Math.round);
  }

  // the [red, green, blue] of every pixel in the area, row by row
  async _pixels(x, y, width, height) {
    const stream = Gio.MemoryOutputStream.new_resizable();
    await new Promise((resolve, reject) =>
      new Shell.Screenshot().screenshot_area(
        x,
        y,
        width,
        height,
        stream,
        (shooter, res) => {
          try {
            shooter.screenshot_area_finish(res);
            resolve();
          } catch (e) {
            reject(e);
          }
        },
      ),
    );
    stream.close(null);
    const pixbuf = GdkPixbuf.Pixbuf.new_from_stream(
      Gio.MemoryInputStream.new_from_bytes(stream.steal_as_bytes()),
      null,
    );
    const bytes = pixbuf.get_pixels();
    const pixels = [];
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const i = row * pixbuf.rowstride + col * pixbuf.n_channels;
        pixels.push([bytes[i], bytes[i + 1], bytes[i + 2]]);
      }
    }
    return pixels;
  }

  async _expectBackdrop(expected, corner) {
    const [x, y, w, h] = this._popupArea();
    const [[value]] = corner
      ? await this._pixels(x, y, 1, 1)
      : await this._pixels(x + 4, y + Math.round(h / 2), 1, 1);
    if (expected === 'light' ? value < 160 : value > 64) {
      throw new Error(`popup background is ${value}, expected ${expected}`);
    }
    return `${value} in ${w}x${h}`;
  }

  async _expectContent(expected, actor) {
    const area = actor
      ? [
          ...actor.get_transformed_position(),
          ...actor.get_transformed_size(),
        ].map(Math.round)
      : this._popupArea();
    const pixels = await this._pixels(...area);
    if (expected === 'warm' || expected === 'cold') {
      const warmth = pixels.reduce((max, [r, , b]) => Math.max(max, r - b), 0);
      if (expected === 'warm' ? warmth < 32 : warmth > 16) {
        throw new Error(`warmest color is ${warmth}, expected ${expected}`);
      }
      return String(warmth);
    }
    const color = pixels.reduce(
      (max, rgb) => Math.max(max, Math.max(...rgb) - Math.min(...rgb)),
      0,
    );
    if (expected === 'colored' ? color < 32 : color > 16) {
      throw new Error(`strongest color is ${color}, expected ${expected}`);
    }
    return String(color);
  }

  async _expectFade(duration) {
    for (let i = 0; i < 50; i++) {
      const popup = Main.overview.searchLight?.mainContainer;
      const fade = popup?.get_transition('opacity');
      if (fade) {
        if (fade.duration !== Number(duration)) {
          throw new Error(`fade takes ${fade.duration}, expected ${duration}`);
        }
        return `${fade.duration} ms`;
      }
      await sleep(10);
    }
    if (duration !== 'none') throw new Error('popup does not fade');
    return 'none';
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
