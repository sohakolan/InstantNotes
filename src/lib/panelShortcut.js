/**
 * @param {"notes" | "clipboard"} target
 * @param {"notes" | "clipboard"} focused
 * @param {boolean} active
 * @param {boolean} overlayOpen
 */
export function panelShortcutAction(target, focused, active, overlayOpen) {
  return active && !overlayOpen && target === focused ? "close" : target;
}
