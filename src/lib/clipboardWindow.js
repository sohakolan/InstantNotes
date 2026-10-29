export const CARD_STRIDE = 168;

/** @param {number} scrollLeft @param {number} width @param {number} count */
export function clipboardWindow(scrollLeft, width, count) {
  const visible = Math.ceil(width / CARD_STRIDE);
  const offset = Math.max(0, Math.min(Math.floor(scrollLeft / CARD_STRIDE) - 4, count - 1));
  return { offset, limit: Math.min(64, Math.max(12, visible + 8)) };
}
