mod clipboard;
mod git;
mod markdown;
mod vault;

use serde::Serialize;
use serde_json::{json, Value};
use std::{
    ffi::{c_char, CString},
    path::PathBuf,
    sync::{mpsc, Arc, Mutex, OnceLock},
};

struct Backend {
    vault: vault::VaultState,
    clipboard: Arc<clipboard::ClipboardState>,
    settings: PathBuf,
}
impl Backend {
    fn dispatch(&self, command: &str, a: Value) -> Result<Value, String> {
        let string = |key: &str| {
            a[key]
                .as_str()
                .map(str::to_owned)
                .ok_or_else(|| format!("Champ invalide : {key}"))
        };
        let number = |key: &str| {
            a[key]
                .as_u64()
                .ok_or_else(|| format!("Champ invalide : {key}"))
        };
        match command {
            "tray_icon" => {
                // The system tray needs a real file, including in the standalone bundle.
                let path = self.settings.with_file_name("tray.png");
                std::fs::create_dir_all(path.parent().ok_or("Dossier de données absent")?)
                    .map_err(|e| e.to_string())?;
                std::fs::write(&path, include_bytes!("../../../../static/tray.png"))
                    .map_err(|e| e.to_string())?;
                Ok(json!(path))
            }
            "set_vault" => vault::set_vault(string("path")?, &self.vault).map(|_| Value::Null),
            "read_tree" => {
                serde_json::to_value(vault::read_tree(&self.vault)?).map_err(|e| e.to_string())
            }
            "read_note" => vault::read_note(string("path")?, &self.vault).map(Value::String),
            "write_note" => vault::write_note(string("path")?, string("content")?, &self.vault)
                .map(|_| Value::Null),
            "create_note" => vault::create_note(string("path")?, &self.vault).map(Value::String),
            "create_folder" => {
                vault::create_folder(string("path")?, &self.vault).map(|_| Value::Null)
            }
            "move_path" => {
                vault::move_path(string("from")?, string("to")?, &self.vault).map(|_| Value::Null)
            }
            "delete_path" => vault::delete_path(string("path")?, &self.vault).map(|_| Value::Null),
            "git_init" => git::git_init(&self.vault).map(|_| Value::Null),
            "git_commit" => git::git_commit(&self.vault).map(Value::Bool),
            "git_set_remote" => {
                git::git_set_remote(&self.vault, string("url")?).map(|_| Value::Null)
            }
            "git_get_remote" => Ok(json!(git::git_get_remote(&self.vault)?)),
            "git_push" => git::git_push(&self.vault).map(Value::String),
            "clipboard_history" => clipboard::clipboard_history(
                number("offset")? as usize,
                number("limit")? as usize,
                string("query")?,
                &self.clipboard,
            ),
            "clipboard_pause" => clipboard::clipboard_pause(
                a["paused"].as_bool().ok_or("Pause invalide")?,
                &self.clipboard,
            )
            .map(|_| Value::Null),
            "clipboard_clear" => clipboard::clipboard_clear(&self.clipboard).map(|_| Value::Null),
            "clipboard_remove" => {
                clipboard::clipboard_remove(number("id")?, &self.clipboard).map(|_| Value::Null)
            }
            "clipboard_copy" => {
                clipboard::clipboard_copy(number("id")?, &self.clipboard).map(|_| Value::Null)
            }
            "markdown" => serde_json::to_value(markdown::parse(&string("content")?))
                .map_err(|e| e.to_string()),
            "settings_load" => {
                if !self.settings.exists() {
                    return Ok(json!({}));
                }
                let text = std::fs::read_to_string(&self.settings).map_err(|e| e.to_string())?;
                let store: Value = serde_json::from_str(&text)
                    .map_err(|e| format!("Réglages illisibles (fichier conservé) : {e}"))?;
                Ok(store.get("settings").cloned().unwrap_or(json!({})))
            }
            "settings_save" => {
                if !a.is_object() {
                    return Err("Réglages invalides".into());
                }
                let mut store = if self.settings.exists() {
                    serde_json::from_str::<Value>(
                        &std::fs::read_to_string(&self.settings).map_err(|e| e.to_string())?,
                    )
                    .map_err(|e| e.to_string())?
                } else {
                    json!({"settings": {}})
                };
                if !store.is_object() {
                    return Err("Fichier de réglages invalide".into());
                }
                if !store["settings"].is_object() {
                    store["settings"] = json!({});
                }
                for (key, value) in a.as_object().unwrap() {
                    store["settings"][key] = value.clone();
                }
                let parent = self
                    .settings
                    .parent()
                    .ok_or("Dossier de réglages invalide")?;
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                let tmp = self.settings.with_extension("json.tmp");
                std::fs::write(
                    &tmp,
                    serde_json::to_vec_pretty(&store).map_err(|e| e.to_string())?,
                )
                .map_err(|e| e.to_string())?;
                std::fs::rename(tmp, &self.settings).map_err(|e| e.to_string())?;
                Ok(Value::Null)
            }
            _ => Err(format!("Commande inconnue : {command}")),
        }
    }
}

#[derive(Serialize)]
struct Reply {
    id: i32,
    value: String,
    error: String,
}
struct Request {
    id: i32,
    command: String,
    args: String,
}
static REPLIES: Mutex<Vec<Reply>> = Mutex::new(Vec::new());
static WORKER: OnceLock<mpsc::Sender<Request>> = OnceLock::new();
fn worker() -> &'static mpsc::Sender<Request> {
    WORKER.get_or_init(|| {
        let (tx, rx) = mpsc::channel::<Request>();
        let clipboard = Arc::new(clipboard::ClipboardState::default());
        if std::env::var("ZINC_HEADLESS").unwrap_or_default() != "1" {
            clipboard::start(Arc::clone(&clipboard));
        }
        let data = std::env::var_os("INSTANTNOTES_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                PathBuf::from(std::env::var_os("HOME").expect("HOME absent"))
                    .join("Library/Application Support/com.sohane.instantnotes")
            });
        std::thread::spawn(move || {
            let backend = Backend {
                vault: vault::VaultState::default(),
                clipboard,
                settings: data.join("settings.json"),
            };
            for request in rx {
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    let args = serde_json::from_str(&request.args).map_err(|e| e.to_string())?;
                    backend.dispatch(&request.command, args)
                }))
                .unwrap_or_else(|_| Err("Erreur interne du service natif".into()));
                let (value, error) = match result {
                    Ok(v) => (v.to_string(), String::new()),
                    Err(e) => (String::new(), e),
                };
                REPLIES.lock().unwrap().push(Reply {
                    id: request.id,
                    value,
                    error,
                });
            }
        });
        tx
    })
}

#[no_mangle]
pub unsafe extern "C" fn notes_request(
    id: i32,
    command: *const u8,
    command_len: usize,
    args: *const u8,
    args_len: usize,
) {
    let command =
        String::from_utf8_lossy(std::slice::from_raw_parts(command, command_len)).into_owned();
    let args = String::from_utf8_lossy(std::slice::from_raw_parts(args, args_len)).into_owned();
    if worker().send(Request { id, command, args }).is_err() {
        REPLIES.lock().unwrap().push(Reply {
            id,
            value: String::new(),
            error: "Service natif arrêté".into(),
        });
    }
}
#[no_mangle]
pub extern "C" fn notes_events() -> *mut c_char {
    let replies = std::mem::take(&mut *REPLIES.lock().unwrap());
    CString::new(serde_json::to_string(&replies).unwrap())
        .unwrap()
        .into_raw()
}
#[no_mangle]
pub unsafe extern "C" fn notes_free(value: *mut c_char) {
    if !value.is_null() {
        drop(CString::from_raw(value));
    }
}
#[no_mangle]
pub extern "C" fn notes_clipboard_revision() -> f64 {
    clipboard::REVISION.load(std::sync::atomic::Ordering::Relaxed) as f64
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vault_and_settings_survive_migration() {
        let root =
            std::env::temp_dir().join(format!("instantnotes-migrate-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let backend = Backend {
            vault: vault::VaultState::default(),
            clipboard: Arc::default(),
            settings: root.join("settings.json"),
        };
        std::fs::write(
            &backend.settings,
            r#"{"settings":{"theme":"dark","unknown":"keep"},"other":1}"#,
        )
        .unwrap();
        backend
            .dispatch("settings_save", json!({"theme":"light"}))
            .unwrap();
        assert_eq!(
            backend.dispatch("settings_load", json!({})).unwrap()["unknown"],
            "keep"
        );
        backend.dispatch("set_vault", json!({"path":root})).unwrap();
        backend
            .dispatch("create_note", json!({"path":"Notes/A"}))
            .unwrap();
        backend
            .dispatch(
                "write_note",
                json!({"path":"Notes/A.md","content":"# Préservé"}),
            )
            .unwrap();
        backend
            .dispatch("move_path", json!({"from":"Notes/A.md","to":"Notes/B.md"}))
            .unwrap();
        assert_eq!(
            backend
                .dispatch("read_note", json!({"path":"Notes/B.md"}))
                .unwrap(),
            "# Préservé"
        );
        assert!(backend
            .dispatch("create_note", json!({"path":"Notes/B"}))
            .is_err());
        assert!(backend
            .dispatch("read_note", json!({"path":"../private"}))
            .is_err());
        assert!(backend.dispatch("unknown", json!({})).is_err());
        std::fs::remove_dir_all(root).unwrap();
    }
}
