https://developer.gnome.org/documentation/tutorials/search-provider.html

## Checks

`make test` runs `make check` and `make smoke` for every GNOME Shell version in
`GNOME` (default in `Makefile`: 48, 49, 50 and 51). `make test GNOME=48` checks
one version. GitHub Actions runs one job per version on every push and pull
request (`.github/workflows/test.yml`) and uploads `smoke/out/` when a job fails.

`make check` runs both static checks inside a podman container. The container has
no network, a read-only root, and the source mounted read-only, so nothing is
installed on your machine. You only need `podman` and `make` on the host.

- `make lint` runs ESLint (`eslint.config.mjs`, `eslint:recommended` rules only;
  formatting belongs to prettier).
- `make check-metadata` validates `metadata.json` and fails unless `shell-version`
  contains every version in `GNOME`.

The lint image (`localhost/search-light-lint`) is built from `lint/Containerfile`
with the versions pinned in `package-lock.json`. To change ESLint, edit
`package.json` and regenerate the lockfile inside a container, never with a host
`npm install`.

## Smoke test

`make smoke` runs every scenario in `smoke/scenarios/`, each in a fresh podman
container with a headless GNOME Shell. Each version gets its own image,
`localhost/search-light-smoke:<version>`, built on the Fedora release that ships
it: 48 on Fedora 42, 49 on 43, 50 on 44 and 51 on 45, each pinned by digest in
the `Makefile`. `podman run --rm` removes
the container when the scenario ends; only the image stays cached. The container
has no network, no capabilities, SELinux on, and the source mounted read-only.
Your user maps to the image's `tester` user (uid 1000), so the run works under any
host uid.
Each run writes `result.json` and `shell.log` to a new folder under `smoke/out/`.

The runs go side by side, one for every four processor threads.
`make smoke JOBS=1` runs them one after another. A run that passes prints one
line, a run that fails prints its steps, and the rest still finish.

The run fails when a step fails, when the shell crashes, when any line of the
shell log points into the extension's files, warnings included, or when the log
reports a shortcut the extension failed to grab or release.

A scenario is one step per line, `#` starts a comment:

| step | effect |
|---|---|
| `state ACTIVE` | wait up to 10 s for the extension state |
| `overview hide` / `overview show` | toggle the overview and wait for it |
| `key <Control><Super>space` | press and release a key combination; several, separated by spaces, go back to back |
| `hold <Control><Super>space 1500` | hold a key combination with key repeat on, fail unless it fires once |
| `click panel-icon` / `click search-entry` / `click 100,700` | click the panel icon, the search entry or a screen point; `result-icon` targets the first draggable search result, `calculator-row` the result of an expression |
| `zone 100,700` / `zone empty` / `zone click` / `zone drop` | put a black 100×100 target among the windows at a point, then assert what last reached it: nothing, a click or a drop |
| `tap 100,700` / `scroll 100,700` | tap with a touchscreen, or scroll the mouse wheel, at the same kinds of targets |
| `menus closed` / `menus open` | assert whether any top panel menu is open |
| `lock` / `lock off` | switch the session to the lock screen mode and back, which disables and re-enables extensions |
| `prefs` / `prefs <Alt>r <Alt>r` | open the preferences window, wait for it to load, press the given key combinations or click the given screen points in order, and close it; a name ending in `.png` saves a screenshot |
| `setting preferred-monitor 1` / `setting preferred-monitor default` / `setting preferred-monitor changed` | assert the stored value of an extension GSettings key, that nothing is stored, or that anything is |
| `launch smoke-background.desktop` / `quit org.gnome.Calculator.desktop` | start or quit an app by its desktop file id; `smoke/apps/` holds test apps |
| `monitors 2` | turn the first N virtual monitors on, side by side, and the rest off; a scenario starts with more monitors when its first line is `# monitors: 2` |
| `monitor-list 2` | wait up to 5 s for the next update of the monitor list the preferences show, then assert how many monitors it holds |
| `press result-icon` / `move 100,700` / `release` | press the mouse button on a target once it stops moving, move there with the button held, release it |
| `app org.gnome.Calculator.desktop running` | wait up to 30 s for an app state: `stopped`, `starting` or `running` |
| `gset org.gnome.desktop.interface color-scheme 'prefer-dark'` | set a key of another GSettings schema, such as the wallpaper or the color scheme; the image ships the wallpapers `smoke-light.png` and `smoke-dark.png` in `/usr/share/backgrounds/` |
| `behind sharp` / `behind blurred` / `behind nothing` | assert how the edges of a window or a `zone` behind the top of the popup show through it |
| `backdrop light` / `backdrop dark` | assert whether the popup background renders light (160 or more) or dark (64 or less), read from a screenshot pixel; `backdrop corner light` reads the top left corner pixel instead |
| `content colored` / `content grey` | assert whether any pixel of the popup has a color, 32 or more between its strongest and weakest channel, or none does, 16 or less; `content warm` and `content cold` do the same for pixels with more red than blue; `icon colored` reads the panel icon instead |
| `animations on` | turn on the shell animations, which are off without 3D acceleration |
| `fade 900` / `fade none` | assert that the popup starts to fade within half a second and how long the fade takes in milliseconds, or that it does not fade |
| `styles` | assert that the stylesheets the extension generates live in the user runtime directory |
| `unredirect 1` | assert how many times the extension has turned off unredirect for fullscreen windows without turning it back on |
| `type calc` | type text |
| `wait 1000` | wait in milliseconds |
| `visible true` / `visible false` | assert the popup state |
| `results Calculator` | wait up to 5 s for a search result with this text |
| `drop-results` | destroy the search results and leave GNOME Shell pointing at the first one, as a cancelled search does |
| `answer 14` / `answer none` | assert the result in the calculator row, or that the row is hidden |
| `clipboard 14` | assert the text in the clipboard |
| `set window-effect 1` | write a GSettings key of the extension |
| `extension disable` / `extension enable` | toggle the extension |
| `screenshot 01-search.png` | save a screenshot, only with `SHOTS=1` |

A `wait 1000` after an action lets the popup animation finish. A wait that
depends on a timer in the extension says so in a comment next to it.

`make smoke SCENARIO=name` runs only `smoke/scenarios/name.txt`, and
`make smoke GNOME=48 SCENARIO=name` runs it on one version. The `shutdown`
scenario ends with the popup open, so the shell shuts down around it.

Screenshots need `make smoke SHOTS=1`. GNOME 51 encodes images through glycin,
which starts its loaders through `bwrap`, and SELinux blocks `bwrap` inside a
container. The image replaces `bwrap` with `smoke/bwrap.sh`, which runs the loader
directly, so screenshots work with the same container restrictions.

The driver in `smoke/driver/` is a test-only extension. It is listed before Search
Light in `enabled-extensions` because GNOME Shell re-enables every extension that
comes after one you disable, and it runs its scenario once per shell. Key repeat is
off in the container so a slow frame cannot turn one key press into several, and
hot corners are off so a pointer jump cannot open the overview.
