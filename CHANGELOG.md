# Changelog

## Unreleased

The first release of the fork, compared with Search Light by icedman in
December 2026.

### Added

* Support for GNOME Shell 51, based on pull requests to the original project by
  juanresendiz813, HackerShohag and Yirgacheffe-SO.
* Automated tests on GNOME Shell 48, 49, 50 and 51.
* The result of a typed expression in the first row. Return or a click copies it.
* A color picker with opacity for every color.
* Blur strength, and a background color of its own while the blur is on.
* A button that resets a page of the preferences to its defaults.

### Changed

* The background blur covers the windows and the wallpaper behind the popup.
  ImageMagick is no longer needed.
* The preferences show the default shortcut, Ctrl+Super+Space, and clearing it
  turns it off.
* The background is 90% opaque and the corners are rounded by default. The
  corner radius is in pixels.
* The preferences are grouped by what they change. Rows without an effect are
  greyed out.
* Monochrome turns every color into shades of one color, Tint keeps the colors
  and adds one.
* The panel icon is new and follows the icon color.
* A click or a tap outside the popup only closes it and does not reach the window
  below. Dragging a result keeps the popup open until the drop.

### Fixed

* A click outside the empty search box could crash the shell, and so could
  shutting it down.
* The popup stayed on screen when it was closed while still opening, and the
  shortcut stopped working.
* Holding the shortcut opened and closed the popup over and over.
* The popup stayed open after launching an app that opens no window.
* The preferences listed monitors twice and reset the preferred monitor.

### Removed

* Blur sigma and blur brightness, which had no effect.

# Search Light by icedman

The releases below come from the original project.

## release 38

* fork gnome 48 from 47
* add multi-user support
* add fade-in animation
* add blurred background
* add panel icon (with color settings)

## release 16

* add web search (scrapped)
* add unit conversion (scrapped)
* add currency conversion (scrapped)

## release 15

* fix monitor preference

## release 14

* port to gnome 45
* remove blur background (permanently?)
* remove panel icon (temporarily?)

## release 11

* fix close on enter/click

## release 9

* add panel search icon
* fix close on escape

## release 8

* fix follow cursor, preferred monitor

## release 7

* improve background blurring
* add custom text color
* fix scroll issue
* fix fullscreen issue

## release 5

* add window borders
* add background blur
* add font-size settings

## release 4

* takes gnome's search outside of overview
* custom search window size
* bind to super+custom keys
* bind to preferred monitor or to cursor
