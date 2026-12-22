import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

const TOKEN = /\s*(\d+(?:\.\d+)?|\.\d+|[-+*/^%()])/y;

function decimalComma() {
  return (1.5).toLocaleString().includes(',');
}

function tokenize(text) {
  text = text
    .replace(/=\s*$/, '')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    // thousands are grouped by a space, or by a comma where it is not decimal
    .replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1');
  if (!decimalComma()) text = text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  text = text.replace(/,/g, '.').trim();

  let tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    let match = TOKEN.exec(text);
    if (!match) return null;
    tokens.push(match[1]);
  }
  return tokens;
}

/// The result of a typed expression, or null when the text is not one.
export function calculate(text) {
  let tokens = tokenize(text);
  if (!tokens) return null;
  let position = 0;
  let operations = 0;
  let take = (...operators) =>
    operators.includes(tokens[position]) ? tokens[position++] : null;

  let sum = () => {
    let { value } = product();
    let operator;
    while ((operator = take('+', '-'))) {
      operations++;
      let right = product();
      // 200 + 10% adds a tenth of the 200
      let change = right.percent ? value * right.value : right.value;
      value += operator === '+' ? change : -change;
    }
    return value;
  };

  let product = () => {
    let { value, percent } = signed();
    let operator;
    while ((operator = take('*', '/'))) {
      operations++;
      let right = signed().value;
      value = operator === '*' ? value * right : value / right;
      percent = false;
    }
    return { value, percent };
  };

  let signed = () => {
    let sign = take('+', '-');
    if (!sign) return power();
    let { value, percent } = signed();
    return { value: sign === '-' ? -value : value, percent };
  };

  let power = () => {
    let value = number();
    let percent = false;
    while (take('%')) {
      value /= 100;
      percent = true;
    }
    if (take('^')) {
      operations++;
      value = value ** signed().value;
      percent = false;
    }
    return { value, percent };
  };

  let number = () => {
    if (take('(')) {
      let value = sum();
      return take(')') ? value : NaN;
    }
    return /\d/.test(tokens[position]) ? Number(tokens[position++]) : NaN;
  };

  let value = sum();
  if (position < tokens.length || !operations || !Number.isFinite(value)) {
    return null;
  }
  let result = String(Number(value.toPrecision(12)));
  return decimalComma() ? result.replace('.', ',') : result;
}

/// The row with the result above the search results, a click copies it.
export const CalculatorRow = GObject.registerClass(
  class SearchLightCalculatorRow extends St.Button {
    _init() {
      super._init({
        style_class: 'calculator-row',
        visible: false,
        x_expand: true,
      });
      this._expression = new St.Label({ style_class: 'calculator-expression' });
      this._answer = new St.Label({ style_class: 'calculator-answer' });
      let labels = new St.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
      });
      labels.add_child(this._expression);
      labels.add_child(this._answer);

      let box = new St.BoxLayout({ x_expand: true });
      box.add_child(labels);
      box.add_child(
        new St.Icon({
          icon_name: 'edit-copy-symbolic',
          style_class: 'calculator-copy',
          y_align: Clutter.ActorAlign.CENTER,
        }),
      );
      this.child = box;
    }

    update(text) {
      this._result = calculate(text);
      this.visible = this._result !== null;
      this._expression.text = text.replace(/=\s*$/, '').trim();
      this._answer.text = `= ${this._result}`;
    }

    copy() {
      St.Clipboard.get_default().set_text(
        St.ClipboardType.CLIPBOARD,
        this._result,
      );
    }
  },
);
