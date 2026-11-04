import * as ui from 'zinc:ui';
import { setClipboardText } from 'zinc:gfx';
import { Ed, EditorState, edited, sync, norm, touched, lineStart, lineEnd, editCommand, move, duplicateLines, one, selectNext, M_LEFT, M_RIGHT, M_WORD_LEFT, M_WORD_RIGHT, M_HOME, M_END, M_UP, M_DOWN, M_TOP, M_BOTTOM, erase, copyText, typeText, deleteLines, noteKey } from 'zinc:editor';

// Edits use UTF-16 offsets, as Zinc does, and retain every selection for undo.
export function indentation(e: Ed, width: i32, spaces: boolean, key: string, shift: boolean): Ed {
  const unit = spaces ? ' '.repeat(width) : '\t';
  const starts: i32[] = [], ends: i32[] = [], inserts: string[] = [];
  const selected = e.sels.some((v: i32, i: i32): boolean => i % 2 === 0 && v !== e.sels[i + 1]);
  if (key === 'Tab' && (shift || selected)) {
    for (const start of touched(e)) {
      let end = start;
      if (shift) {
        if (e.text.charAt(start) === '\t') end++;
        else while (end < start + width && e.text.charAt(end) === ' ') end++;
      }
      starts.push(start); ends.push(end); inserts.push(shift ? '' : unit);
    }
  } else {
    for (let i = 0; i < e.count(); i++) {
      const lo = e.lo(i), hi = e.hi(i), start = lineStart(e.text, lo);
      let insert = '';
      if (key === 'Tab') {
        let col: i32 = 0;
        for (let p = start; p < lo; p++) col += e.text.charAt(p) === '\t' ? width - col % width : 1;
        insert = spaces ? ' '.repeat(width - col % width) : '\t';
      } else {
        let end = start;
        while (end < lo && (e.text.charAt(end) === ' ' || e.text.charAt(end) === '\t')) end++;
        insert = '\n' + e.text.slice(start, end);
      }
      starts.push(lo); ends.push(hi); inserts.push(insert);
    }
  }
  let text = '', from: i32 = 0;
  for (let i = 0; i < starts.length; i++) { text += e.text.slice(from, starts[i]) + inserts[i]; from = ends[i]; }
  text += e.text.slice(from);
  function map(p: i32): i32 {
    let delta: i32 = 0;
    for (let i = 0; i < starts.length; i++) {
      if (p < starts[i]) break;
      if (p <= ends[i]) return starts[i] + delta + inserts[i].length;
      delta += inserts[i].length - (ends[i] - starts[i]);
    }
    return p + delta;
  }
  const sels: i32[] = [];
  for (let i = 0; i < e.count(); i++) {
    if (key === 'Enter' || (key === 'Tab' && !shift && !selected)) { const p = map(e.hi(i)); sels.push(p, p); }
    else sels.push(map(e.anchor(i)), map(e.head(i)));
  }
  return norm(text, sels, e.main);
}
function rowStart(b: EditorState, row: i32): i32 {
  let lo: i32 = 0, hi: i32 = b.text().length;
  while (lo < hi) {
    const mid: i32 = Math.floor((lo + hi) / 2);
    if (ui.editRowOf(b.node(), mid) < row) lo = mid + 1; else hi = mid;
  }
  return lo;
}
function visualMove(b: EditorState, e: Ed, how: i32, extend: boolean): Ed {
  const rows: i32 = ui.editView(b.node())[5], sels: i32[] = [];
  const vertical = how === M_UP || how === M_DOWN;
  if (vertical && b.goal.length !== e.count()) {
    b.goal = [];
    for (let i = 0; i < e.count(); i++) b.goal.push(e.head(i) - rowStart(b, ui.editRowOf(b.node(), e.head(i))));
  }
  for (let i = 0; i < e.count(); i++) {
    const current = ui.editRowOf(b.node(), e.head(i));
    const row = Math.max(0, Math.min(rows - 1, current + (how === M_UP ? -1 : how === M_DOWN ? 1 : 0)));
    const start = rowStart(b, row), end = row + 1 < rows ? rowStart(b, row + 1) - 1 : e.text.length;
    let p: i32 = how === M_END ? end : start;
    if (vertical) p = current === row ? (how === M_UP ? 0 : e.text.length) : Math.min(end, start + b.goal[i]);
    else if (how === M_HOME) {
      let indent = start; while (indent < end && (e.text.charAt(indent) === ' ' || e.text.charAt(indent) === '\t')) indent++;
      p = e.head(i) === indent ? start : indent;
    }
    // Never put a caret between the UTF-16 halves of a supplementary character.
    if (p > start && e.text.charCodeAt(p) >= 0xdc00 && e.text.charCodeAt(p) < 0xe000) p--;
    sels.push(extend ? e.anchor(i) : p, p);
  }
  return norm(e.text, sels, e.main);
}
function apply(b: EditorState, before: Ed, after: Ed, vertical: boolean = false): void {
  if (before.text !== after.text) b.hist.record(before, false); else b.hist.typing = false;
  b.sels = after.sels; b.main = after.main;
  if (!vertical) b.goal = [];
  if (before.text !== after.text) { ui.setValue(b.node(), after.text); edited(b, after.text); }
  ui.select(b.node(), after.anchor(after.main), after.head(after.main)); ui.repaint();
}
export function editingKey(b: EditorState, e: ui.KeyEvent, width: i32, spaces: boolean): boolean {
  noteKey(e); sync(b);
  const before = new Ed(b.text(), b.sels.slice(), b.main), k = e.key;
  if (e.primary && !e.alt && k === 'x') {
    const selected = before.sels.some((v: i32, i: i32): boolean => i % 2 === 0 && v !== before.sels[i + 1]);
    if (selected) {
      setClipboardText(copyText(before)); apply(b, before, typeText(before, '', false));
    } else if (before.text !== '') {
      const lines: string[] = [];
      for (const start of touched(before)) lines.push(before.text.slice(start, lineEnd(before.text, start)));
      setClipboardText(lines.join('\n') + '\n'); apply(b, before, deleteLines(before));
    }
    return true;
  }
  // Route commands explicitly: Zinc's menu mode otherwise swallows commands absent from the menu.
  if (e.primary && e.alt && (k === 'ArrowDown' || k === 'ArrowUp')) return editCommand(b, k === 'ArrowDown' ? 'cursor-below' : 'cursor-above');
  if (!e.primary && e.alt && (k === 'ArrowDown' || k === 'ArrowUp')) {
    if (e.shift) {
      const after = duplicateLines(before);
      if (k === 'ArrowUp') {
        for (let i = 0; i < after.count(); i++) {
          const lines = touched(before);
          let start = lines[0], end = lines[0], delta: i32 = 0;
          for (let j = 1; j <= lines.length; j++) {
            if (j < lines.length && lines[j] === lineEnd(before.text, end) + 1) { end = lines[j]; continue; }
            if (before.lo(i) >= start && before.lo(i) <= lineEnd(before.text, end)) { delta = lineEnd(before.text, end) - start + 1; break; }
            if (j < lines.length) { start = lines[j]; end = start; }
          }
          after.sels[2 * i] -= delta; after.sels[2 * i + 1] -= delta;
        }
      }
      apply(b, before, after); return true;
    }
    return editCommand(b, k === 'ArrowDown' ? 'line-down' : 'line-up');
  }
  if (e.primary && !e.alt && k === 'd') return editCommand(b, e.shift ? 'line-duplicate' : 'select-next');
  if (e.primary && e.shift && k === 'k') return editCommand(b, 'line-delete');
  if (e.primary && (k === 'a' || k === 'l')) {
    let after = one(before.text, 0, before.text.length);
    if (k === 'l' && !e.shift) {
      const sels: i32[] = [];
      for (let i = 0; i < before.count(); i++) sels.push(lineStart(before.text, before.lo(i)), Math.min(before.text.length, lineEnd(before.text, before.hi(i)) + 1));
      after = norm(before.text, sels, before.main);
    } else if (k === 'l') {
      after = selectNext(before);
      for (;;) { const next = selectNext(after); if (next.count() === after.count()) break; after = next; }
    }
    apply(b, before, after); return true;
  }
  let motion: i32 = -1;
  if (k === 'ArrowLeft') motion = e.meta ? M_HOME : e.alt ? M_WORD_LEFT : M_LEFT;
  if (k === 'ArrowRight') motion = e.meta ? M_END : e.alt ? M_WORD_RIGHT : M_RIGHT;
  if (k === 'ArrowUp') motion = e.meta ? M_TOP : M_UP;
  if (k === 'ArrowDown') motion = e.meta ? M_BOTTOM : M_DOWN;
  if (k === 'Home') motion = e.meta ? M_TOP : M_HOME;
  if (k === 'End') motion = e.meta ? M_BOTTOM : M_END;
  if (e.ctrl && !e.meta && !e.alt) {
    if (k === 'a') motion = M_HOME; if (k === 'e') motion = M_END;
    if (k === 'b') motion = M_LEFT; if (k === 'f') motion = M_RIGHT;
    if (k === 'p') motion = M_UP; if (k === 'n') motion = M_DOWN;
  }
  if (motion >= 0) {
    const vertical = motion === M_UP || motion === M_DOWN;
    const visual = vertical || ((motion === M_HOME || motion === M_END) && !e.ctrl);
    apply(b, before, visual ? visualMove(b, before, motion, e.shift) : move(before, motion, e.shift, b.goal), vertical); return true;
  }
  if (k === 'Escape' && (before.count() > 1 || before.lo(0) !== before.hi(0))) {
    apply(b, before, one(before.text, before.head(before.main), before.head(before.main))); return true;
  }
  if (k === 'Enter' && e.primary && !e.alt) {
    const sels: i32[] = [];
    for (let i = 0; i < before.count(); i++) {
      const pos = e.shift ? lineStart(before.text, before.lo(i)) : lineEnd(before.text, before.hi(i));
      sels.push(pos, pos);
    }
    const at = norm(before.text, sels, before.main);
    const after = indentation(at, width, spaces, 'Enter', false);
    if (e.shift) for (let i = 0; i < after.sels.length; i++) after.sels[i]--;
    apply(b, before, after); return true;
  }
  if (k === 'Backspace' && !e.primary && !e.alt && !e.ctrl) {
    const sels = before.sels.slice();
    for (let i = 0; i < before.count(); i++) {
      const head = before.head(i), start = lineStart(before.text, head);
      if (before.lo(i) !== before.hi(i) || !/^[ \t]*$/.test(before.text.slice(start, head))) continue;
      let column: i32 = 0;
      for (let p = start; p < head; p++) column += before.text.charAt(p) === '\t' ? width - column % width : 1;
      let left = head, count: i32 = (column - 1 + width) % width + 1;
      while (left > start && count > 0 && before.text.charAt(left - 1) === ' ') { left--; count--; }
      sels[2 * i] = left;
    }
    apply(b, before, erase(norm(before.text, sels, before.main), false)); return true;
  }
  if ((k !== 'Tab' && k !== 'Enter') || e.primary || e.alt || e.ctrl) return false;
  apply(b, before, indentation(before, width, spaces, k, e.shift)); return true;
}
