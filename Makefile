GNOME ?= 48 49 50 51
FEDORA = registry.fedoraproject.org/fedora
BASE_48 = $(FEDORA):42@sha256:e78cd1a688cd079c23864f289a89a49a3f4ad66d817864e325e1d058310ee95c
BASE_49 = $(FEDORA):43@sha256:540a478fc25d266a6c63f13050b6dfd6232e9937c8af9025e7eb3c4e6e7d8a51
BASE_50 = $(FEDORA):44@sha256:d381f14286f97db2acefefdd60722eb7b9080f07aaf6a16ea4d495e4bb31a5d7
BASE_51 = $(FEDORA):45@sha256:2d871ac436f240861970d3400262a3f6b8d7941f1c4993c64407a55dd9ea3a73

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
	$(LINT_RUN) node lint/check-metadata.mjs metadata.json $(GNOME)

SMOKE_IMAGE = localhost/search-light-smoke
SCENARIO ?= $(basename $(notdir $(wildcard smoke/scenarios/*.txt)))
SHOTS ?= 0
JOBS ?= $(shell expr \( $$(nproc) + 3 \) / 4)

smoke-image:
	$(foreach g,$(GNOME),podman build -q -t $(SMOKE_IMAGE):$(g) \
		--build-arg BASE=$(BASE_$(g)) --build-arg GNOME=$(g) \
		-f smoke/Containerfile smoke &&) true

smoke: smoke-image
	mkdir -p smoke/out
	@printf '%s\n' $(foreach g,$(GNOME),$(addprefix $(g)/,$(SCENARIO))) | \
	xargs -P $(JOBS) -I{} sh -c 'g=$${1%/*}; s=$${1#*/}; \
		if log=$$(podman run --rm --network=none --cap-drop=all --security-opt=no-new-privileges \
			-e SMOKE_SHOTS=$(SHOTS) \
			--userns=keep-id:uid=1000,gid=1000 -v "$(CURDIR)":/src:ro,z -v "$(CURDIR)/smoke/out":/out:z \
			$(SMOKE_IMAGE):$$g sh /src/smoke/run.sh $$s $$g 2>&1); \
		then echo "ok   GNOME $$g $$s"; \
		else printf "== GNOME %s %s\n%s\n" "$$g" "$$s" "$$log"; exit 1; fi' _ {}

xml-lint:
	cd ui ; \
	find . -name "*.ui" -type f -exec xmllint --output '{}' --format '{}' \;

pretty: xml-lint
	rm -rf ./build/*
	prettier --single-quote --write "**/*.js"
