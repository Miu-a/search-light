import Adw from 'gi://Adw';
import Cairo from 'cairo';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

const KNOB_RADIUS = 9;
const HUES = [0, 1, 2, 3, 4, 5, 6].map((i) => i / 6);

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function fillGradient(cr, w, h, [x, y], stops) {
  let gradient = new Cairo.LinearGradient(0, 0, x, y);
  for (let [offset, ...rgba] of stops) {
    gradient.addColorStopRGBA(offset, ...rgba);
  }
  cr.setSource(gradient);
  cr.rectangle(0, 0, w, h);
  cr.fill();
}

function fillChecks(cr, w, h) {
  const size = 6;
  cr.setSourceRGB(1, 1, 1);
  cr.paint();
  cr.setSourceRGB(0.8, 0.8, 0.8);
  for (let x = 0; x * size < w; x++) {
    for (let y = x % 2; y * size < h; y += 2) {
      cr.rectangle(x * size, y * size, size, size);
    }
  }
  cr.fill();
}

/// A color swatch that opens a color picker in a popover. A change applies at
/// once.
export const ColorButton = GObject.registerClass(
  {
    GTypeName: 'SearchLightColorButton',
    Signals: { 'color-set': {} },
  },
  class SearchLightColorButton extends Adw.Bin {
    _init(params) {
      super._init(params);
      this._hue = 0;
      this._saturation = 0;
      this._value = 0;
      this._alpha = 1;

      this._swatch = this._area(40, 24, 'swatch', (cr, w, h) => {
        let { red, green, blue } = this.get_rgba();
        if (this._alpha < 1) fillChecks(cr, w, h);
        cr.setSourceRGBA(red, green, blue, this._alpha);
        cr.paint();
      });

      this._plane = this._area(264, 176, 'color-plane', (cr, w, h) =>
        this._drawPlane(cr, w, h),
      );
      let drag = new Gtk.GestureDrag();
      let pick = (x, y) => {
        this._saturation = clamp(x / this._plane.get_width(), 0, 1);
        this._value = 1 - clamp(y / this._plane.get_height(), 0, 1);
        this._colorChanged();
      };
      drag.connect('drag-begin', (_, x, y) => pick(x, y));
      drag.connect('drag-update', (_, dx, dy) => {
        let [, x, y] = drag.get_start_point();
        pick(x + dx, y + dy);
      });
      this._plane.add_controller(drag);

      this._hueSlider = this._slider('Hue', 1 / 360, (cr, w, h) =>
        fillGradient(
          cr,
          w,
          h,
          [w, 0],
          HUES.map((hue) => [hue, ...Gtk.hsv_to_rgb(hue, 1, 1), 1]),
        ),
      );
      this._hueSlider.scale.connect('value-changed', (scale) => {
        if (this._loading) return;
        this._hue = scale.get_value();
        this._colorChanged();
      });

      this._alphaSlider = this._slider('Opacity', 0.01, (cr, w, h) => {
        let { red, green, blue } = this.get_rgba();
        fillChecks(cr, w, h);
        fillGradient(
          cr,
          w,
          h,
          [w, 0],
          [
            [0, red, green, blue, 0],
            [1, red, green, blue, 1],
          ],
        );
      });
      this._alphaSlider.scale.connect('value-changed', (scale) => {
        if (this._loading) return;
        this._alpha = scale.get_value();
        this._changed();
      });

      this._entry = new Gtk.Entry({
        hexpand: true,
        max_length: 7,
        width_chars: 7,
      });
      this._entry.connect('changed', () => {
        if (this._loading) return;
        let [, hex] = this._entry.text.match(/^#?([0-9a-f]{6})$/i) ?? [];
        if (!hex) {
          this._entry.add_css_class('error');
          return;
        }
        this._entry.remove_css_class('error');
        let rgba = new Gdk.RGBA();
        rgba.parse(`#${hex}`);
        this._setRgb(rgba);
        this._colorChanged();
      });

      let eyedropper = new Gtk.Button({
        icon_name: 'color-select-symbolic',
        tooltip_text: 'Pick a color from the screen',
      });
      eyedropper.connect('clicked', () => this._pickFromScreen());

      let codeRow = new Gtk.Box({ spacing: 12 });
      codeRow.append(this._entry);
      codeRow.append(eyedropper);

      let picker = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 12,
      });
      picker.append(this._plane);
      picker.append(this._hueSlider);
      picker.append(this._alphaSlider);
      picker.append(codeRow);

      let popover = new Gtk.Popover({
        child: picker,
        css_classes: ['color-picker'],
      });
      popover.connect('closed', () => this._refresh());

      this._button = new Gtk.MenuButton({
        valign: Gtk.Align.CENTER,
        child: this._swatch,
        popover,
      });
      this.child = this._button;
      this._refresh();
    }

    _area(content_width, content_height, cssClass, draw) {
      let area = new Gtk.DrawingArea({
        content_width,
        content_height,
        overflow: Gtk.Overflow.HIDDEN,
        css_classes: [cssClass],
      });
      area.set_draw_func((_, cr, w, h) => {
        draw(cr, w, h);
        cr.$dispose();
      });
      return area;
    }

    // a slider without a trough over a bar with the colors
    _slider(tooltip_text, step, draw) {
      let bar = this._area(-1, 12, 'color-bar', draw);
      bar.valign = Gtk.Align.CENTER;
      let scale = Gtk.Scale.new_with_range(
        Gtk.Orientation.HORIZONTAL,
        0,
        1,
        step,
      );
      scale.set({ draw_value: false, has_origin: false, tooltip_text });
      let slider = new Gtk.Overlay({ child: bar });
      slider.add_overlay(scale);
      slider.set_measure_overlay(scale, true);
      return Object.assign(slider, { bar, scale });
    }

    _drawPlane(cr, w, h) {
      let hue = Gtk.hsv_to_rgb(this._hue, 1, 1);
      fillGradient(
        cr,
        w,
        h,
        [w, 0],
        [
          [0, 1, 1, 1, 1],
          [1, ...hue, 1],
        ],
      );
      fillGradient(
        cr,
        w,
        h,
        [0, h],
        [
          [0, 0, 0, 0, 0],
          [1, 0, 0, 0, 1],
        ],
      );

      let { red, green, blue } = this.get_rgba();
      let margin = KNOB_RADIUS + 3;
      let x = clamp(this._saturation * w, margin, w - margin);
      let y = clamp((1 - this._value) * h, margin, h - margin);
      cr.arc(x, y, KNOB_RADIUS + 1, 0, 2 * Math.PI);
      cr.setSourceRGBA(0, 0, 0, 0.35);
      cr.fill();
      cr.arc(x, y, KNOB_RADIUS, 0, 2 * Math.PI);
      cr.setSourceRGB(1, 1, 1);
      cr.fill();
      cr.arc(x, y, KNOB_RADIUS - 3, 0, 2 * Math.PI);
      cr.setSourceRGB(red, green, blue);
      cr.fill();
    }

    _pickFromScreen() {
      let bus = Gio.DBus.session;
      let portal = 'org.freedesktop.portal.Desktop';
      let path = '/org/freedesktop/portal/desktop';
      let token = `search_light_${GLib.random_int()}`;
      let sender = bus.get_unique_name().slice(1).replaceAll('.', '_');
      let subscription = bus.signal_subscribe(
        portal,
        'org.freedesktop.portal.Request',
        'Response',
        `${path}/request/${sender}/${token}`,
        null,
        Gio.DBusSignalFlags.NONE,
        (_bus, _sender, _path, _interface, _signal, parameters) => {
          bus.signal_unsubscribe(subscription);
          let [response, results] = parameters.recursiveUnpack();
          if (response !== 0) return;
          let [red, green, blue] = results.color;
          this._setRgb({ red, green, blue });
          this._colorChanged();
        },
      );
      bus.call(
        portal,
        path,
        'org.freedesktop.portal.Screenshot',
        'PickColor',
        new GLib.Variant('(sa{sv})', [
          '',
          { handle_token: new GLib.Variant('s', token) },
        ]),
        null,
        Gio.DBusCallFlags.NONE,
        -1,
        null,
        (_, result) => {
          try {
            bus.call_finish(result);
          } catch (e) {
            bus.signal_unsubscribe(subscription);
            console.error(e, 'Search Light: no color from the screen');
          }
        },
      );
    }

    // grey has no hue and black no saturation, so the sliders keep theirs
    _setRgb({ red, green, blue }) {
      let [hue, saturation, value] = Gtk.rgb_to_hsv(red, green, blue);
      if (saturation > 0) this._hue = hue;
      if (value > 0) this._saturation = saturation;
      this._value = value;
    }

    // a color that is not set has alpha 0 and would stay invisible
    _colorChanged() {
      if (this._alpha === 0) this._alpha = 1;
      this._changed();
    }

    _changed() {
      this._refresh();
      this.emit('color-set');
    }

    _refresh() {
      this._loading = true;
      let { red, green, blue } = this.get_rgba();
      let hex = [red, green, blue]
        .map((c) =>
          Math.round(c * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
      // the text stays as typed while it means the same color
      if (this._entry.text.replace('#', '').toLowerCase() !== hex) {
        this._entry.text = `#${hex}`;
      }
      this._entry.remove_css_class('error');
      this._hueSlider.scale.set_value(this._hue);
      this._alphaSlider.scale.set_value(this._alpha);
      this._swatch.queue_draw();
      this._plane.queue_draw();
      this._alphaSlider.bar.queue_draw();
      this._loading = false;
    }

    get_rgba() {
      let [red, green, blue] = Gtk.hsv_to_rgb(
        this._hue,
        this._saturation,
        this._value,
      );
      return new Gdk.RGBA({
        red,
        green,
        blue,
        alpha: this._alpha,
      });
    }

    set_rgba(rgba) {
      // both ends of the hue slider are the same red, so stay where it is
      if (this.get_rgba().equal(rgba)) return;
      this._setRgb(rgba);
      this._alpha = rgba.alpha;
      this._refresh();
    }

    vfunc_mnemonic_activate() {
      this._button.popup();
      return Gdk.EVENT_STOP;
    }
  },
);
