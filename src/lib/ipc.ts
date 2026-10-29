import { invoke } from "@tauri-apps/api/core";

export interface TreeNode {
  name: string;
  path: string;
  is_dir: boolean;
  children?: TreeNode[];
}

export const setVault = (path: string) => invoke<void>("set_vault", { path });
export const readTree = () => invoke<TreeNode[]>("read_tree");
export const readNote = (path: string) => invoke<string>("read_note", { path });
export const writeNote = (path: string, content: string) =>
  invoke<void>("write_note", { path, content });
export const createNote = (path: string) => invoke<string>("create_note", { path });
export const createFolder = (path: string) => invoke<void>("create_folder", { path });
export const movePath = (from: string, to: string) => invoke<void>("move_path", { from, to });
export const deletePath = (path: string) => invoke<void>("delete_path", { path });

// Panneau, fenêtres & raccourci global
export const hidePanel = () => invoke<void>("hide_panel");
export const showPanel = () => invoke<void>("show_panel_cmd");
export const openManager = () => invoke<void>("open_manager");
export const setShortcut = (toggle: string, newnote: string, widthPct: number, clipboard: string) =>
  invoke<void>("set_shortcut", { toggle, newnote, widthPct, clipboard });

// Git (local)
export const gitInit = () => invoke<void>("git_init");
export const gitCommit = () => invoke<boolean>("git_commit");

// Git distant (push via le `git` système)
export const gitSetRemote = (url: string) => invoke<void>("git_set_remote", { url });
export const gitGetRemote = () => invoke<string | null>("git_get_remote");
export const gitPush = () => invoke<string>("git_push");

export interface ClipboardItem {
  id: number;
  text: string | null;
  image: string | null;
  appName: string;
  appIcon: string | null;
  copiedAt: number;
}
export interface ClipboardHistory { items: ClipboardItem[]; paused: boolean; total: number; matched: number; offset: number }
export const clipboardHistory = (offset = 0, limit = 20, query = "") =>
  invoke<ClipboardHistory>("clipboard_history", { offset, limit, query });
export const clipboardCopy = (id: number) => invoke<void>("clipboard_copy", { id });
export const clipboardPause = (paused: boolean) => invoke<void>("clipboard_pause", { paused });
export const clipboardClear = () => invoke<void>("clipboard_clear");
export const clipboardRemove = (id: number) => invoke<void>("clipboard_remove", { id });
