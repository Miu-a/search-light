GNOME_TARGET ?= 51

all: build install lint

.PHONY: build install test check lint-image lint check-metadata smoke-image smoke

build:
	glib-compile-schemas --strict --targetdir=schemas/ schemas

install:
	mkdir -p ~/.local/share/gnome-shell/extensions/search-light@icedman.github.com/
	cp -R ./* ~/.local/share/gnome-shell/extensions/search-light@icedman.github.com/

publish:
	rm -rf build
	mkdir build
	cp LICENSE ./build
	cp *.js ./build
	cp metadata.json ./build
	cp stylesheet.css ./build
	cp -r ui ./build
	cp -r preferences ./build
	cp -r effects ./build
	cp -r apps ./build
	cp README.md ./build
	cp CHANGELOG.md ./build
	cp -R schemas ./build
	rm -rf ./build/_*.js
	rm -rf ./build/utils.js
	rm -rf ./build/drawing.js
	rm -rf ./build/chamfer.js
	rm -rf ./build/imports_*
	rm -rf ./*.zip
	cd build ; \
	zip -qr ../search-light@icedman.github.com.zip .

install-zip: publish
	echo "installing zip..."
	rm -rf ~/.local/share/gnome-shell/extensions/search-light@icedman.github.com
	mkdir -p ~/.local/share/gnome-shell/extensions/search-light@icedman.github.com/
	unzip -q search-light@icedman.github.com.zip -d ~/.local/share/gnome-shell/extensions/search-light@icedman.github.com/

test-prefs:
	gnome-extensions prefs search-light@icedman.github.com

test-shell: install
	env GNOME_SHELL_SLOWDOWN_FACTOR=1 \
		MUTTER_DEBUG_DUMMY_MODE_SPECS=1280x800 \
	 	MUTTER_DEBUG_DUMMY_MONITOR_SCALES=1.5 \
		dbus-run-session -- gnome-shell --devkit --wayland
	rm /run/user/1000/gnome-shell-disable-extensions

LINT_IMAGE = localhost/search-light-lint
LINT_RUN = podman run --rm --network=none --read-only --cap-drop=all \
	--security-opt=no-new-privileges -v "$(CURDIR)":/lint/src:ro,z $(LINT_IMAGE)

test: check smoke

check: lint check-metadata

lint-image:
	podman build -q -t $(LINT_IMAGE) -f lint/Containerfile .

lint: lint-image
	$(LINT_RUN) /lint/node_modules/.bin/eslint .

check-metadata: lint-image
	$(LINT_RUN) node lint/check-metadata.mjs metadata.json $(GNOME_TARGET)

SMOKE_IMAGE = localhost/search-light-smoke
SCENARIO ?= $(basename $(notdir $(wildcard smoke/scenarios/*.txt)))
SHOTS ?= 0

smoke-image:
	podman build -q -t $(SMOKE_IMAGE) -f smoke/Containerfile smoke

smoke: smoke-image
	mkdir -p smoke/out
	set -e; for s in $(SCENARIO); do \
		echo "== $$s"; \
		podman run --rm --network=none --cap-drop=all --security-opt=no-new-privileges \
			-e SMOKE_SHOTS=$(SHOTS) \
			--userns=keep-id:uid=1000,gid=1000 -v "$(CURDIR)":/src:ro,z -v "$(CURDIR)/smoke/out":/out:z \
			$(SMOKE_IMAGE) sh /src/smoke/run.sh $$s; \
	done

xml-lint:
	cd ui ; \
	find . -name "*.ui" -type f -exec xmllint --output '{}' --format '{}' \;

pretty: xml-lint
	rm -rf ./build/*
	prettier --single-quote --write "**/*.js"
