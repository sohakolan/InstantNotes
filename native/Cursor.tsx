import { EditorState, theme } from 'zinc:editor';
import * as ui from 'zinc:ui';
import { font, textWidth, rrect, clip, unclip } from 'zinc:gfx';
import * as sys from 'zinc:sys';
import { createEffect } from 'zinc:ui/solid';
import * as s from './state';
export function easeCursor(current: number, target: number, dt: number, smooth: boolean): number {
  return !smooth || Math.abs(current - target) < 0.1 ? target : current + (target - current) * (1 - Math.exp(-dt / 32));
}
export function Cursor(props: { state: EditorState }): i32 {
  const b = props.state;
  let px: number = -1, py: number = -1, last: number = 0, changed: number = 0, caret: i32 = -1;
  createEffect(() => {
    const t = theme();
    // Zinc paints its caret itself; the canvas owns the animated caret instead.
    ui.setEditColors(b.node(), [t.lineNumber, t.lineNumberActive, -2, t.selection, t.bg, t.indentGuide]);
  });
  return <Canvas className="absolute inset-0 pointer-events-none" style={{lazy: 0}} onDraw={(x: i32, y: i32, w: i32, h: i32) => {
    if (s.reading() || s.busy() || ui.focusedField() !== b.node() || s.paletteOpen()) { px = -1; return; }
    const v = ui.editView(b.node()), now = sys.clock(), dt = Math.min(50, Math.max(1, now - last)); last = now;
    if (b.caret() !== caret) { caret = b.caret(); changed = now; }
    const k = h / (v[3] + b.padTop), left = b.padLeft + v[6];
    clip(x + left * k, y, w - left * k, h);
    for (let i = 0; i < b.sels.length; i += 2) {
      const pos = b.sels[i + 1], row = ui.editRowOf(b.node(), pos);
      let lo: i32 = 0, hi: i32 = pos;
      while (lo < hi) { const mid: i32 = Math.floor((lo + hi) / 2); if (ui.editRowOf(b.node(), mid) < row) lo = mid + 1; else hi = mid; }
      const tx = x + (left + textWidth(font('mono', b.fontPx()), b.text().slice(lo, pos), 0) - v[0]) * k;
      const ty = y + (b.padTop + row * v[4] - v[1]) * k;
      let cx = tx, cy = ty;
      if (i === 2 * b.main) {
        if (px < 0 || Math.abs(tx - px) > w / 3 || Math.abs(ty - py) > v[4] * k * 2) { px = tx; py = ty; }
        px = easeCursor(px, tx, dt, s.settings().caretSmooth); py = easeCursor(py, ty, dt, s.settings().caretSmooth); cx = px; cy = py;
      }
      if (!s.settings().caretBlink || Math.floor((now - changed) / 530) % 2 === 0) rrect(cx - 0.5, cy, 2, v[4] * k, 0, theme().caret, 255);
    }
    unclip();
  }} />;
}
