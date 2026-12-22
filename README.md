# Search Light

Search apps, files and settings in a popup over your windows, without opening the
GNOME overview. Works on GNOME Shell 48, 49, 50 and 51.

[![Tests](https://github.com/Miu-a/search-light/actions/workflows/test.yml/badge.svg)](https://github.com/Miu-a/search-light/actions/workflows/test.yml) [![Support on Ko-fi](https://img.shields.io/badge/Ko--fi-Support-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/miua_)

This is a fork of [Search Light](https://github.com/icedman/search-light) by
icedman. The [changelog](CHANGELOG.md) lists what is different.

## Features

* The search of the GNOME overview, with all its results, in a popup
* The result of a typed expression in the first row
* Background blur of the windows and the wallpaper behind the popup
* Colors with opacity, rounded corners, borders, text size and window effects
* A choice of monitor, or the one with the mouse pointer

## Usage

Press **Ctrl+Super+Space** to open the popup, and type. Super is the key with the
Windows or Command logo. You can change the shortcut, or add a second one, in the
preferences.

The same shortcut closes the popup, and so do Escape and a click or tap anywhere
outside it. That click only closes the popup; it does not reach the window or panel
below.

### Calculator

Type an expression such as `12+2` or `(3+4)*2^3` to see its result. Return or a
click on the result copies it to the clipboard. The extension never reads the
clipboard.

Use `+`, `-`, `*`, `/`, `^`, `%` and parentheses. A percentage after a plus or a
minus counts from the number before it, so `200+10%` is 220.

### Background blur

Turn on Background Blur in the preferences. To see more of what is behind the
popup, lower Blur Strength or the opacity of Color with Blur.

## Installation

You need `git`, `make`, `zip` and `gnome-extensions`.

```bash
git clone https://github.com/Miu-a/search-light
cd search-light
make publish
gnome-extensions install --force search-light@icedman.github.com.zip
```

Log out and back in, then turn the extension on:

```bash
gnome-extensions enable search-light@icedman.github.com
```

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) describes the checks and the smoke tests.

## Credits

* [Search Light](https://github.com/icedman/search-light) by icedman, the original
  project
* [Blur my Shell](https://github.com/aunetx/blur-my-shell), the shader effects
* [Dash to Dock](https://github.com/micheleg/dash-to-dock), the list of monitors
* [Caffeine](https://github.com/eonpatapon/gnome-shell-extension-caffeine), the
  shortcut editor

## License

[GPL-3.0](LICENSE)
