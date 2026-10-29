import { test } from "node:test";
import assert from "node:assert/strict";
import { clipboardWindow, CARD_STRIDE } from "../src/lib/clipboardWindow.js";

test("the rendered window stays bounded regardless of history size", () => {
  assert.deepEqual(clipboardWindow(0, 420, 100000), { offset: 0, limit: 12 });
  assert.deepEqual(clipboardWindow(50000 * CARD_STRIDE, 420, 100000), { offset: 49996, limit: 12 });
  assert.equal(clipboardWindow(0, 100000, 100000).limit, 64);
});

test("empty, short and overscrolled histories have valid offsets", () => {
  assert.equal(clipboardWindow(0, 420, 0).offset, 0);
  assert.equal(clipboardWindow(-20, 420, 100).offset, 0);
  assert.equal(clipboardWindow(100000, 420, 3).offset, 2);
});
