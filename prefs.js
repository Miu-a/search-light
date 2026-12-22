// loosely based on JustPerfection & Blur-My-Shell

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';

import './colorbutton.js';
import { ShortcutSettingWidget } from './shortcuts.js';

import { schemaId, SettingsKeys } from './preferences/keys.js';
import { MonitorsConfig } from './monitors.js';

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class Preferences extends ExtensionPreferences {
  constructor(metadata) {
    super(metadata);
    let iconTheme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default());
    let UIFolderPath = `${this.path}/ui`;
    iconTheme.add_search_path(`${UIFolderPath}/icons`);
    // ExtensionUtils.initTranslations(GETTEXT_DOMAIN);
  }

  find(n, name) {
    if (n.get_name() == name) {
      return n;
    }
    let c = n.get_first_child();
    while (c) {
      let cn = this.find(c, name);
      if (cn) {
        return cn;
      }
      c = c.get_next_sibling();
    }
    return null;
  }

  addMenu(window, builder) {
    // let menu_util = builder.get_object('menu_util');
    // window.add(menu_util);

    // let gwc = this.find(window, 'GtkWindowControls');
    // gwc.visible = false;
    // console.log(gwc);

    let headerbar = this.find(window, 'AdwHeaderBar');
    if (!headerbar) {
      return;
    }
    headerbar.pack_start(builder.get_object('info_menu'));

    // setup menu actions
    const actionGroup = new Gio.SimpleActionGroup();
    window.insert_action_group('prefs', actionGroup);

    // a list of actions with their associated link
    const actions = [
      {
        name: 'open-bug-report',
        link: 'https://github.com/icedman/search-light/issues',
      },
      {
        name: 'open-readme',
        link: 'https://github.com/icedman/search-light',
      },
      {
        name: 'open-buy-coffee',
        link: 'https://www.buymeacoffee.com/icedman',
      },
      {
        name: 'open-license',
        link: 'https://github.com/icedman/search-light/blob/master/LICENSE',
      },
    ];

    actions.forEach((action) => {
      let act = new Gio.SimpleAction({ name: action.name });
      act.connect('activate', () =>
        Gtk.show_uri(window, action.link, Gdk.CURRENT_TIME),
      );
      actionGroup.add_action(act);
    });

    // window.remove(menu_util);
  }

  fillPreferencesWindow(window) {
    let builder = new Gtk.Builder();

    let UIFolderPath = `${this.path}/ui`;

    let css = new Gtk.CssProvider();
    css.load_from_path(`${UIFolderPath}/prefs.css`);
    Gtk.StyleContext.add_provider_for_display(
      window.get_display(),
      css,
      Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
    );

    builder.add_from_file(`${UIFolderPath}/general.ui`);
    builder.add_from_file(`${UIFolderPath}/appearance.ui`);
    builder.add_from_file(`${UIFolderPath}/accelerator.ui`);
    builder.add_from_file(`${UIFolderPath}/menu.ui`);
    window.add(builder.get_object('general'));
    window.add(builder.get_object('appearance'));
    window.set_search_enabled(true);

    if (builder.get_object('qr')) {
      builder
        .get_object('qr')
        .set_from_file(`${UIFolderPath}/images/qr_icedman.png`);
    }

    // builder.get_object("providers-group").visible = false;

    let settings = this.getSettings(schemaId);
    let settingsKeys = SettingsKeys();
    settingsKeys.connectBuilder(builder);
    settingsKeys.connectSettings(settings);

    this.addMenu(window, builder);

    this._monitorsConfig = new MonitorsConfig();
    this._monitorsConfig.connect('updated', () => this.updateMonitors());

    // shortcuts widget
    {
      let placeholder = builder.get_object('shortcut-search-placeholder');
      placeholder.append(
        new ShortcutSettingWidget(
          builder.get_object('accelerator'),
          settings,
          'shortcut-search',
        ),
      );
    }

    {
      let placeholder = builder.get_object(
        'secondary-shortcut-search-placeholder',
      );
      placeholder.append(
        new ShortcutSettingWidget(
          builder.get_object('accelerator'),
          settings,
          'secondary-shortcut-search',
        ),
      );
    }

    this._builder = builder;
    this._settingsKeys = settingsKeys;
    this.updateMonitors();

    // a color has no use while its dropdown says None
    for (let [name, colorRow] of [
      ['border-thickness', 'border-color-row'],
      ['window-effect', 'window-effect-color-row'],
    ]) {
      let dropdown = builder.get_object(name);
      let row = builder.get_object(colorRow);
      let update = () => (row.sensitive = dropdown.selected > 0);
      dropdown.connect('notify::selected', update);
      update();
    }

    this._shell = Gio.DBusProxy.new_for_bus_sync(
      Gio.BusType.SESSION,
      Gio.DBusProxyFlags.NONE,
      null,
      'org.gnome.Shell',
      '/org/gnome/Shell/Introspect',
      'org.gnome.Shell.Introspect',
      null,
    );
    this._shell.connect('g-properties-changed', () => this.updateAnimations());
    this.updateAnimations();

    for (let page of ['general', 'appearance']) {
      builder
        .get_object(`reset-${page}`)
        .connect('clicked', () =>
          this.confirmReset(window, builder.get_object(page), settings),
        );
    }
  }

  confirmReset(window, page, settings) {
    let dialog = new Adw.AlertDialog({
      heading: `Reset ${page.title}?`,
      body: 'Every setting on this page returns to its default value.',
      close_response: 'cancel',
      default_response: 'cancel',
    });
    dialog.add_response('cancel', '_Cancel');
    dialog.add_response('reset', '_Reset');
    dialog.set_response_appearance('reset', Adw.ResponseAppearance.DESTRUCTIVE);
    dialog.connect('response::reset', () => {
      for (let name of settings.settings_schema.list_keys()) {
        let widget =
          this._builder.get_object(name) ??
          this._builder.get_object(`${name}-placeholder`);
        if (widget?.is_ancestor(page)) settings.reset(name);
      }
    });
    dialog.present(window);
  }

  updateAnimations() {
    let enabled =
      this._shell.get_cached_property('AnimationsEnabled')?.unpack() ?? true;
    let row = this._builder.get_object('use-animations-row');
    row.subtitle = enabled
      ? 'Fade the window in and out.'
      : 'GNOME has animations turned off, in its accessibility settings or because there is no 3D acceleration.';
    row.sensitive = enabled;
    this._builder.get_object('animation-speed-row').sensitive = enabled;
  }

  updateMonitors() {
    let monitors = this._monitorsConfig.monitors;
    let count = monitors.length;
    let list = new Gtk.StringList();
    list.append('Primary Monitor');
    for (let i = 0; i < count; i++) {
      let m = monitors[i];
      list.append(m.displayName);
    }
    this._settingsKeys.setModel('preferred-monitor', list);
  }
}
