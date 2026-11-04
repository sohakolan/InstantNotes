.DEFAULT_GOAL := dev
ZINC_ROOT ?= $(abspath ../zinc)
export ZINC_ROOT

.PHONY: dev engine build run check

# Compile le moteur du checkout local si nécessaire, puis lance l’interface native.
dev:
	./tools/zinc run .

engine:
	BUILD_DIR="$(CURDIR)/.zinc-engine" "$(ZINC_ROOT)/tools/build" zinc

build:
	./tools/zinc export . --target macos --dmg

run: build
	open dist/InstantNotes-macos/InstantNotes.app

check:
	./tools/zinc check native/main.tsx
	cargo test --manifest-path plugins/notes/rust/Cargo.toml --lib --offline
	python3 tests/run_native.py
