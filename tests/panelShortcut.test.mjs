import { test } from "node:test";
import assert from "node:assert/strict";
import { panelShortcutAction } from "../src/lib/panelShortcut.js";

test("a hidden or unfocused panel opens on the requested area", () => {
  for (const target of ["notes", "clipboard"]) {
    for (const focused of ["notes", "clipboard"]) {
      assert.equal(panelShortcutAction(target, focused, false, false), target);
    }
  }
});

test("the other shortcut switches focus and repeating it closes", () => {
  assert.equal(panelShortcutAction("notes", "clipboard", true, false), "notes");
  assert.equal(panelShortcutAction("notes", "notes", true, false), "close");
  assert.equal(panelShortcutAction("clipboard", "notes", true, false), "clipboard");
  assert.equal(panelShortcutAction("clipboard", "clipboard", true, false), "close");
});

test("a shortcut dismisses an overlay and focuses its destination", () => {
  for (const target of ["notes", "clipboard"]) {
    assert.equal(panelShortcutAction(target, target, true, true), target);
  }
});
