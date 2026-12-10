https://developer.gnome.org/documentation/tutorials/search-provider.html

## Checks

`make test` runs `make check` and `make smoke`. GitHub Actions runs it on every
push and pull request (`.github/workflows/test.yml`) and uploads `smoke/out/` when
it fails.

`make check` runs both static checks inside a podman container. The container has
no network, a read-only root, and the source mounted read-only, so nothing is
installed on your machine. You only need `podman` and `make` on the host.

- `make lint` runs ESLint (`eslint.config.mjs`, `eslint:recommended` rules only;
  formatting belongs to prettier).
- `make check-metadata` validates `metadata.json` and fails unless `shell-version`
  contains `GNOME_TARGET` (default in `Makefile`). Override it with
  `make check-metadata GNOME_TARGET=50`.

The lint image (`localhost/search-light-lint`) is built from `lint/Containerfile`
with the versions pinned in `package-lock.json`. To change ESLint, edit
`package.json` and regenerate the lockfile inside a container, never with a host
`npm install`.

## Smoke test

`make smoke` runs every scenario in `smoke/scenarios/`, each in a fresh podman
container with a headless GNOME Shell 51.1 (Fedora 45). `podman run --rm` removes
the container when the scenario ends; only the image stays cached. The container
has no network, no capabilities, SELinux on, and the source mounted read-only.
Your user maps to the image's `tester` user (uid 1000), so the run works under any
host uid.
Each run writes `result.json` and `shell.log` to a new folder under `smoke/out/`.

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
| `click panel-icon` / `click 100,700` | click the panel icon or a screen point |
| `type calc` | type text |
| `wait 1000` | wait in milliseconds |
| `visible true` / `visible false` | assert the popup state |
| `results Calculator` | wait up to 5 s for a search result with this text |
| `set window-effect 1` | write a GSettings key of the extension |
| `extension disable` / `extension enable` | toggle the extension |
| `screenshot 01-search.png` | save a screenshot, only with `SHOTS=1` |

`make smoke SCENARIO=name` runs only `smoke/scenarios/name.txt`. The `shutdown`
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
