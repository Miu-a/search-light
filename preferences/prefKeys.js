import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';

export let PrefKeys = class {
  constructor() {
    this._keys = {};
  }

  setKeys(keys) {
    Object.keys(keys).forEach((name) => {
      let key = keys[name];
      this.setKey(
        name,
        key.default_value,
        key.widget_type,
        key.options,
      );
    });
  }

  setKey(name, default_value, widget_type, options) {
    this._keys[name] = {
      name,
      default_value,
      widget_type,
      value: default_value,
      options,
      object: null,
    };
  }

  setValue(name, value) {
    // a widget that shows a stored value must not store it again
    if (this._loading) return;

    this._keys[name].value = value;

    let settings = this._settings;
    let keys = this._keys;
    if (settings) {
      let key = keys[name];
      switch (key.widget_type) {
        case 'switch': {
          settings.set_boolean(name, value);
          break;
        }
        case 'dropdown': {
          settings.set_int(name, value);
          break;
        }
        case 'scale': {
          settings.set_double(name, value);
          break;
        }
        case 'color': {
          settings.set_value(name, new GLib.Variant('(dddd)', value));
          break;
        }
      }
    }
  }

  getKey(name) {
    return this._keys[name];
  }

  // reads the stored value and shows it in the widget
  load(name) {
    let settings = this._settings;
    let key = this._keys[name];
    this._loading = true;
    switch (key.widget_type) {
      case 'switch': {
        key.value = settings.get_boolean(name);
        key.object?.set_active(key.value);
        break;
      }
      case 'dropdown': {
        key.value = settings.get_int(name);
        key.object?.set_selected(key.value);
        break;
      }
      case 'scale': {
        key.value = settings.get_double(name);
        key.object?.set_value(key.value);
        break;
      }
      case 'color': {
        key.value = settings.get_value(name).deepUnpack();
        let [red, green, blue, alpha] = key.value;
        key.object?.set_rgba(new Gdk.RGBA({ red, green, blue, alpha }));
        break;
      }
      case 'shortcut': {
        key.value = settings.get_value(name).deepUnpack();
        break;
      }
    }
    this._loading = false;
  }

  // a new model resets the selection, which must not reach the settings
  setModel(name, model) {
    this._loading = true;
    this._keys[name].object.set_model(model);
    this.load(name);
  }

  connectSettings(settings, callback) {
    this._settings = settings;
    this._settingsListeners = Object.keys(this._keys).map((name) => {
      this.load(name);
      return settings.connect(`changed::${name}`, () => {
        this.load(name);
        if (callback) callback(name, this._keys[name].value);
      });
    });
  }

  disconnectSettings() {
    this._settingsListeners.forEach((id) => {
      this._settings.disconnect(id);
    });
    this._settingsListeners = [];
  }

  connectBuilder(builder) {
    let keys = this._keys;
    Object.keys(keys).forEach((name) => {
      let key = keys[name];
      key.object = builder.get_object(key.name);
      if (!key.object) {
        return;
      }

      switch (key.widget_type) {
        case 'switch': {
          key.object.set_active(key.default_value);
          key.object.connect('state-set', (w) => {
            this.setValue(name, w.get_active());
          });
          break;
        }
        case 'dropdown': {
          key.object.connect('notify::selected-item', (w) => {
            this.setValue(name, w.get_selected());
          });
          break;
        }
        case 'scale': {
          key.object.connect('value-changed', (w) => {
            this.setValue(name, w.get_value());
          });
          break;
        }
        case 'color': {
          key.object.connect('color-set', (w) => {
            let { red, green, blue, alpha } = w.get_rgba();
            this.setValue(name, [red, green, blue, alpha]);
          });
          break;
        }
      }
    });
  }
};
