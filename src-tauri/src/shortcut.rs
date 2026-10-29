use std::str::FromStr;
use std::sync::Mutex;

use tauri::{AppHandle, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

use crate::panel::PanelState;

#[derive(Default)]
pub struct ShortcutStore(pub Mutex<ShortcutCfg>);

#[derive(Default)]
pub struct ShortcutCfg {
    pub toggle: Option<Shortcut>,
    pub newnote: Option<Shortcut>,
    pub clipboard: Option<Shortcut>,
}

impl ShortcutCfg {
    fn parse(toggle: &str, newnote: &str, clipboard: &str) -> Result<Self, String> {
        let parse = |value: &str| {
            Shortcut::from_str(value).map_err(|e| format!("Raccourci invalide : {e}"))
        };
        let cfg = Self {
            toggle: Some(parse(toggle)?),
            newnote: if newnote.is_empty() {
                None
            } else {
                Some(parse(newnote)?)
            },
            clipboard: Some(parse(clipboard)?),
        };
        let keys = cfg.keys();
        for (i, key) in keys.iter().enumerate() {
            if keys[..i].contains(key) {
                return Err(
                    "Choisis des raccourcis différents pour les notes et le presse-papiers.".into(),
                );
            }
        }
        Ok(cfg)
    }

    fn keys(&self) -> Vec<Shortcut> {
        [self.toggle, self.newnote, self.clipboard]
            .into_iter()
            .flatten()
            .collect()
    }
}

/// Valide et réserve les nouvelles combinaisons avant de retirer les anciennes.
#[tauri::command]
pub fn set_shortcut(
    app: AppHandle,
    toggle: String,
    newnote: String,
    clipboard: String,
    width_pct: f64,
    panel: State<PanelState>,
    shortcuts: State<ShortcutStore>,
) -> Result<(), String> {
    let next = ShortcutCfg::parse(&toggle, &newnote, &clipboard)?;
    let old_keys = shortcuts.0.lock().unwrap().keys();
    let next_keys = next.keys();
    let gs = app.global_shortcut();
    let mut added = Vec::new();
    for key in next_keys.iter().filter(|key| !old_keys.contains(key)) {
        if let Err(e) = gs.register(*key) {
            for key in added {
                let _ = gs.unregister(key);
            }
            return Err(format!("Raccourci déjà pris : {e}"));
        }
        added.push(*key);
    }
    for key in old_keys.iter().filter(|key| !next_keys.contains(key)) {
        if let Err(e) = gs.unregister(*key) {
            for key in &old_keys {
                if !gs.is_registered(*key) {
                    let _ = gs.register(*key);
                }
            }
            for key in added {
                let _ = gs.unregister(key);
            }
            return Err(format!("Impossible de remplacer les raccourcis : {e}"));
        }
    }
    *shortcuts.0.lock().unwrap() = next;
    *panel.0.lock().unwrap() = width_pct;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn clipboard_default_is_distinct_and_optional_shift_is_supported() {
        let cfg = ShortcutCfg::parse(
            "CmdOrCtrl+Alt+Ctrl+K",
            "CmdOrCtrl+Alt+Ctrl+Shift+K",
            "CmdOrCtrl+Alt+Ctrl+C",
        )
        .unwrap();
        assert_eq!(cfg.keys().len(), 3);
        assert_eq!(
            ShortcutCfg::parse("CmdOrCtrl+Shift+J", "", "CmdOrCtrl+Alt+Ctrl+C")
                .unwrap()
                .keys()
                .len(),
            2
        );
    }
    #[test]
    fn invalid_or_conflicting_shortcuts_are_rejected() {
        assert!(ShortcutCfg::parse("invalid shortcut", "", "Ctrl+C").is_err());
        assert!(ShortcutCfg::parse("Ctrl+J", "Ctrl+Shift+J", "Control+J").is_err());
        assert!(ShortcutCfg::parse("Ctrl+J", "Ctrl+Shift+J", "Ctrl+Shift+J").is_err());
    }
}
