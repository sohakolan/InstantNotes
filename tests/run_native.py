#!/usr/bin/env python3
"""Exercise the Zinc/Rust boundary on disposable files, never on the user's vault."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parent.parent
with tempfile.TemporaryDirectory(prefix="instantnotes-zinc-") as tmp:
    base = Path(tmp)
    vault = base / "vault"
    vault.mkdir()
    (vault / "Bienvenue.md").write_text("# Bienvenue\n", encoding="utf-8")
    data = base / "data"
    data.mkdir()
    (data / "settings.json").write_text(json.dumps({"settings": {
        "vaultPath": str(vault), "theme": "light", "gitEnabled": False,
        "shortcut": "", "clipboardShortcut": ""
    }}))
    env = dict(os.environ, ZINC_HEADLESS="1", ZINC_FRAMES="100000", INSTANTNOTES_DATA_DIR=str(data), ZINC_SYSTEM_LOG=str(data / "system.log"))
    result = subprocess.run([str(root / "tools/zinc"), "run", "tests/native/workflow.ts"],
                            cwd=root, env=env, capture_output=True, text=True, timeout=180)
    print(result.stdout, end="")
    print(result.stderr, end="")
    assert result.returncode == 0 and "NATIVE_WORKFLOW_OK" in result.stdout
    assert (vault / "Projets/Renamed.md").read_text().count("[[Bienvenue]]") == 1
    assert not (vault / "Created.md").exists()
    assert (data / "tray.png").read_bytes() == (root / "static/tray.png").read_bytes()

    result = subprocess.run([str(root / "tools/zinc"), "run", "tests/native/ui.tsx"],
                            cwd=root, env=env, capture_output=True, text=True, timeout=180)
    print(result.stdout, end="")
    print(result.stderr, end="")
    assert result.returncode == 0 and "NATIVE_UI_OK" in result.stdout
    assert (vault / "Keyboard note.md").exists()
    assert (vault / "Dev/PHP/Premier cours.md").read_text() == "Mon cours"
    assert (vault / "Renamed visually.md").read_text() == "preserved"
    assert not (base / "escape.md").exists()
    system_log = (data / "system.log").read_text()
    assert "menu.popup" in system_log and "Renommer" in system_log
    assert "window.center" not in system_log
