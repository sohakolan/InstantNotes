.DEFAULT_GOAL := dev

.PHONY: dev build run check

# Lance Tauri et Vite avec rechargement automatique.
dev:
	npm run tauri -- dev

# Produit l’application macOS et le DMG.
build:
	npm run tauri -- build

# Compile puis ouvre l’application compilée.
run: build
	open src-tauri/target/release/bundle/macos/InstantNotes.app

check:
	npm run check
	node --test tests/*.test.mjs
	cargo test --manifest-path src-tauri/Cargo.toml --lib
