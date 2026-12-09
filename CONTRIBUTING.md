https://developer.gnome.org/documentation/tutorials/search-provider.html

## Checks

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
