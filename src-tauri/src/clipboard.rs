use serde::Serialize;
use std::{
    collections::{HashMap, VecDeque},
    hash::{Hash, Hasher},
    sync::{Arc, Condvar, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager};

const MAX_BYTES: usize = 8 * 1024 * 1024;
const MAX_PAGE: usize = 64;

#[derive(Default)]
struct Source {
    name: String,
    bundle_id: String,
    icon: Option<String>,
}

struct Clip {
    id: u64,
    text: Option<String>,
    preview: Option<String>,
    source: Arc<Source>,
    copied_at: u64,
    png: Vec<u8>,
    fingerprint: u64,
}

#[derive(Default)]
pub struct History {
    items: VecDeque<Clip>,
    paused: bool,
    change: Option<isize>,
    next_id: u64,
    sources: HashMap<String, Arc<Source>>,
    capture_epoch: u64,
}

#[derive(Default)]
pub struct ClipboardState {
    history: Mutex<History>,
    wake: Condvar,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipView<'a> {
    id: u64,
    text: Option<String>,
    image: &'a Option<String>,
    app_name: &'a str,
    app_icon: &'a Option<String>,
    copied_at: u64,
}

#[derive(Serialize)]
pub struct HistoryPage<'a> {
    items: Vec<ClipView<'a>>,
    total: usize,
    matched: usize,
    offset: usize,
    paused: bool,
}

impl History {
    fn remove(&mut self, id: u64) {
        self.items.retain(|clip| clip.id != id);
    }

    fn insert(&mut self, mut clip: Clip) {
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        clip.text.hash(&mut hasher);
        clip.png.hash(&mut hasher);
        clip.fingerprint = hasher.finish();
        self.items.retain(|old| {
            !(old.fingerprint == clip.fingerprint && old.text == clip.text && old.png == clip.png)
        });
        self.next_id += 1;
        clip.id = self.next_id;
        self.items.push_front(clip);
    }

    fn page(&self, offset: usize, limit: usize, query: &str) -> HistoryPage<'_> {
        let query = query.to_lowercase();
        let matches = |clip: &&Clip| {
            query.is_empty()
                || clip
                    .text
                    .as_deref()
                    .unwrap_or("Image")
                    .to_lowercase()
                    .contains(&query)
                || clip.source.name.to_lowercase().contains(&query)
        };
        let matched = if query.is_empty() {
            self.items.len()
        } else {
            self.items.iter().filter(matches).count()
        };
        let offset = offset.min(matched.saturating_sub(1));
        let items = self
            .items
            .iter()
            .filter(matches)
            .skip(offset)
            .take(limit.min(MAX_PAGE))
            .map(|clip| ClipView {
                id: clip.id,
                text: clip
                    .text
                    .as_ref()
                    .map(|text| text.chars().take(500).collect()),
                image: &clip.preview,
                app_name: &clip.source.name,
                app_icon: &clip.source.icon,
                copied_at: clip.copied_at,
            })
            .collect();
        HistoryPage {
            items,
            total: self.items.len(),
            matched,
            offset,
            paused: self.paused,
        }
    }
}

// Hidden windows catch up on focus instead of serializing and rendering every copy.
fn notify(app: &tauri::AppHandle) {
    for window in app.webview_windows().values() {
        if window.is_visible().unwrap_or(false) {
            let _ = window.emit("clipboard-changed", ());
        }
    }
}

#[tauri::command]
pub async fn clipboard_history(
    offset: usize,
    limit: usize,
    query: String,
    state: tauri::State<'_, ClipboardState>,
) -> Result<serde_json::Value, String> {
    if query.len() > 4096 {
        return Err("Recherche trop longue".into());
    }
    let history = state.history.lock().map_err(|e| e.to_string())?;
    serde_json::to_value(history.page(offset, limit, &query)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn clipboard_pause(
    app: tauri::AppHandle,
    paused: bool,
    state: tauri::State<'_, ClipboardState>,
) -> Result<(), String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    history.paused = paused;
    history.capture_epoch += 1;
    #[cfg(target_os = "macos")]
    {
        history.change = Some(objc2_app_kit::NSPasteboard::generalPasteboard().changeCount());
    }
    drop(history);
    state.wake.notify_one();
    notify(&app);
    Ok(())
}

#[tauri::command]
pub fn clipboard_clear(
    app: tauri::AppHandle,
    state: tauri::State<'_, ClipboardState>,
) -> Result<(), String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    history.capture_epoch += 1;
    history.items.clear();
    history.items.shrink_to_fit();
    history.sources.clear();
    history.sources.shrink_to_fit();
    #[cfg(target_os = "macos")]
    {
        history.change = Some(objc2_app_kit::NSPasteboard::generalPasteboard().changeCount());
    }
    drop(history);
    notify(&app);
    Ok(())
}

#[tauri::command]
pub fn clipboard_remove(
    app: tauri::AppHandle,
    id: u64,
    state: tauri::State<'_, ClipboardState>,
) -> Result<(), String> {
    state.history.lock().map_err(|e| e.to_string())?.remove(id);
    notify(&app);
    Ok(())
}

#[tauri::command]
pub fn clipboard_copy(id: u64, state: tauri::State<'_, ClipboardState>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{NSPasteboard, NSPasteboardTypePNG, NSPasteboardTypeString};
        use objc2_foundation::{NSData, NSString};
        let mut history = state.history.lock().map_err(|e| e.to_string())?;
        let clip = history
            .items
            .iter()
            .find(|c| c.id == id)
            .ok_or("Cet élément n’est plus disponible")?;
        let pb = NSPasteboard::generalPasteboard();
        pb.clearContents();
        let ok = unsafe {
            if let Some(text) = &clip.text {
                pb.setString_forType(&NSString::from_str(text), NSPasteboardTypeString)
            } else {
                pb.setData_forType(Some(&NSData::with_bytes(&clip.png)), NSPasteboardTypePNG)
            }
        };
        if ok {
            pb.setString_forType(
                &NSString::from_str(&clip.source.bundle_id),
                &NSString::from_str("org.nspasteboard.source"),
            );
        }
        history.change = Some(pb.changeCount());
        if !ok {
            return Err("Impossible de recopier cet élément".into());
        }
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    Err("Historique disponible sur macOS uniquement".into())
}

#[cfg(target_os = "macos")]
mod native {
    use super::*;
    use objc2::{rc::autoreleasepool, AnyThread};
    use objc2_app_kit::{
        NSBitmapImageFileType, NSBitmapImageRep, NSCompositingOperation, NSDeviceRGBColorSpace,
        NSGraphicsContext, NSImage, NSPasteboard, NSPasteboardTypePNG, NSPasteboardTypeString,
        NSPasteboardTypeTIFF, NSWorkspace,
    };
    use objc2_foundation::{
        NSDataBase64EncodingOptions, NSDictionary, NSPoint, NSRect, NSSize, NSString,
    };

    // Render the native image at its display resolution, never serialize full-size app icons.
    fn thumbnail(image: &NSImage, edge: f64) -> Option<String> {
        let size = image.size();
        if size.width <= 0.0 || size.height <= 0.0 {
            return None;
        }
        let scale = (edge / size.width.max(size.height)).min(1.0);
        let width = (size.width * scale).round().max(1.0) as isize;
        let height = (size.height * scale).round().max(1.0) as isize;
        let bitmap = unsafe {
            NSBitmapImageRep::initWithBitmapDataPlanes_pixelsWide_pixelsHigh_bitsPerSample_samplesPerPixel_hasAlpha_isPlanar_colorSpaceName_bytesPerRow_bitsPerPixel(
                NSBitmapImageRep::alloc(), std::ptr::null_mut(), width, height, 8, 4, true, false, NSDeviceRGBColorSpace, 0, 0,
            )?
        };
        let context = NSGraphicsContext::graphicsContextWithBitmapImageRep(&bitmap)?;
        NSGraphicsContext::saveGraphicsState_class();
        NSGraphicsContext::setCurrentContext(Some(&context));
        image.drawInRect_fromRect_operation_fraction(
            NSRect::new(
                NSPoint::new(0.0, 0.0),
                NSSize::new(width as f64, height as f64),
            ),
            NSRect::new(NSPoint::new(0.0, 0.0), size),
            NSCompositingOperation::Copy,
            1.0,
        );
        context.flushGraphics();
        NSGraphicsContext::restoreGraphicsState_class();
        let data = unsafe {
            bitmap.representationUsingType_properties(
                NSBitmapImageFileType::PNG,
                &NSDictionary::new(),
            )?
        };
        Some(format!(
            "data:image/png;base64,{}",
            data.base64EncodedStringWithOptions(NSDataBase64EncodingOptions::empty())
        ))
    }

    fn source(pb: &NSPasteboard, history: &mut History) -> Arc<Source> {
        let workspace = NSWorkspace::sharedWorkspace();
        let foreground = workspace.frontmostApplication();
        let declared = pb.stringForType(&NSString::from_str("org.nspasteboard.source"));
        let bundle_id = declared
            .as_ref()
            .map(|s| s.to_string())
            .or_else(|| {
                foreground
                    .as_ref()
                    .and_then(|a| a.bundleIdentifier())
                    .map(|s| s.to_string())
            })
            .unwrap_or_default();
        let url = if declared.is_some() {
            workspace.URLForApplicationWithBundleIdentifier(&NSString::from_str(&bundle_id))
        } else {
            foreground.as_ref().and_then(|a| a.bundleURL())
        };
        let path = url.and_then(|u| u.path());
        let key = path
            .as_ref()
            .map(|p| p.to_string())
            .unwrap_or_else(|| bundle_id.clone());
        if let Some(source) = history.sources.get(&key) {
            return Arc::clone(source);
        }
        let name = if declared.is_none() {
            foreground
                .as_ref()
                .and_then(|a| a.localizedName())
                .map(|s| s.to_string())
        } else {
            None
        }
        .or_else(|| {
            path.as_ref().and_then(|p| {
                std::path::Path::new(&p.to_string())
                    .file_stem()
                    .map(|s| s.to_string_lossy().into_owned())
            })
        })
        .unwrap_or_else(|| {
            if bundle_id.is_empty() {
                "Application inconnue".into()
            } else {
                bundle_id.clone()
            }
        });
        let icon = path
            .as_ref()
            .and_then(|p| thumbnail(&workspace.iconForFile(p), 32.0))
            .or_else(|| {
                if declared.is_none() {
                    foreground
                        .as_ref()
                        .and_then(|a| a.icon())
                        .and_then(|i| thumbnail(&i, 32.0))
                } else {
                    None
                }
            });
        let source = Arc::new(Source {
            name,
            bundle_id,
            icon,
        });
        history.sources.insert(key, Arc::clone(&source));
        source
    }

    fn capture(app: &tauri::AppHandle) {
        let state = app.state::<ClipboardState>();
        let Ok(mut history) = state.history.lock() else {
            return;
        };
        let pb = NSPasteboard::generalPasteboard();
        let count = pb.changeCount();
        if history.change == Some(count) || history.paused {
            return;
        }
        history.change = Some(count);
        if let Some(types) = pb.types() {
            if [
                "org.nspasteboard.ConcealedType",
                "org.nspasteboard.TransientType",
                "org.nspasteboard.AutoGeneratedType",
            ]
            .iter()
            .any(|t| types.containsObject(&NSString::from_str(t)))
            {
                return;
            }
        }
        let source = source(&pb, &mut history);
        let epoch = history.capture_epoch;
        drop(history);
        let (text, preview, png) = unsafe {
            let raw_png = pb.dataForType(NSPasteboardTypePNG);
            let is_png = raw_png.is_some();
            let raw = raw_png.or_else(|| pb.dataForType(NSPasteboardTypeTIFF));
            if let Some(raw) = raw {
                if raw.len() > MAX_BYTES {
                    return;
                }
                let Some(rep) = NSBitmapImageRep::imageRepWithData(&raw) else {
                    return;
                };
                if rep.pixelsWide() > 8192 || rep.pixelsHigh() > 8192 {
                    return;
                }
                // PNG copies retain their original bytes; only TIFF needs conversion.
                let data = if is_png {
                    raw
                } else {
                    let Some(data) = rep.representationUsingType_properties(
                        NSBitmapImageFileType::PNG,
                        &NSDictionary::new(),
                    ) else {
                        return;
                    };
                    data
                };
                if data.len() > MAX_BYTES {
                    return;
                }
                let Some(image) = NSImage::initWithData(NSImage::alloc(), &data) else {
                    return;
                };
                let Some(preview) = thumbnail(&image, 320.0) else {
                    return;
                };
                (None, Some(preview), data.to_vec())
            } else {
                let Some(text) = pb
                    .stringForType(NSPasteboardTypeString)
                    .map(|s| s.to_string())
                else {
                    return;
                };
                if text.trim().is_empty() || text.len() > 256 * 1024 {
                    return;
                }
                (Some(text), None, Vec::new())
            }
        };
        if pb.changeCount() != count {
            return;
        }
        let Ok(mut history) = state.history.lock() else {
            return;
        };
        if history.paused || history.capture_epoch != epoch || history.change != Some(count) {
            return;
        }
        history.insert(Clip {
            id: 0,
            text,
            preview,
            source,
            png,
            fingerprint: 0,
            copied_at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
        });
        drop(history);
        notify(app);
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use objc2_foundation::{NSData, NSDataBase64DecodingOptions};

        #[test]
        fn thumbnail_is_small_decodable_png_on_a_worker_thread() {
            std::thread::spawn(|| autoreleasepool(|_| {
                let bytes = include_bytes!("../../static/logo.png");
                let data = NSData::with_bytes(bytes);
                let image = NSImage::initWithData(NSImage::alloc(), &data).unwrap();
                let preview = thumbnail(&image, 320.0).unwrap();
                let icon = thumbnail(&image, 32.0).unwrap();
                for (url, edge) in [(&preview, 320), (&icon, 32)] {
                    let data = NSData::initWithBase64EncodedString_options(NSData::alloc(),
                        &NSString::from_str(url.strip_prefix("data:image/png;base64,").unwrap()),
                        NSDataBase64DecodingOptions::empty()).unwrap();
                    let rep = NSBitmapImageRep::imageRepWithData(&data).unwrap();
                    assert_eq!(rep.pixelsWide(), edge);
                    assert_eq!(rep.pixelsHigh(), edge);
                }
                assert!(icon.len() < 16 * 1024);
                assert!(preview.len() < bytes.len() / 4);
                eprintln!("Image fixture: original PNG {} bytes, 320px preview {} bytes, 32px icon {} bytes", bytes.len(), preview.len(), icon.len());
            })).join().unwrap();
        }

        #[test]
        fn installed_app_icon_is_native_and_cached() {
            std::thread::spawn(|| {
                autoreleasepool(|_| {
                    let mut history = History::default();
                    let pb = NSPasteboard::pasteboardWithUniqueName();
                    assert!(pb.setString_forType(
                        &NSString::from_str("com.apple.finder"),
                        &NSString::from_str("org.nspasteboard.source")
                    ));
                    let first = source(&pb, &mut history);
                    let second = source(&pb, &mut history);
                    assert_eq!(first.bundle_id, "com.apple.finder");
                    assert!(first
                        .icon
                        .as_ref()
                        .is_some_and(|icon| icon.starts_with("data:image/png;base64,")));
                    assert!(Arc::ptr_eq(&first, &second));
                    assert_eq!(history.sources.len(), 1);
                    pb.clearContents();
                })
            })
            .join()
            .unwrap();
        }
    }

    pub fn start(app: tauri::AppHandle) {
        std::thread::spawn(move || loop {
            let state = app.state::<ClipboardState>();
            let Ok(history) = state.history.lock() else {
                break;
            };
            let Ok(mut history) = state.wake.wait_while(history, |h| h.paused) else {
                break;
            };
            let changed = autoreleasepool(|_| {
                let count = NSPasteboard::generalPasteboard().changeCount();
                match history.change {
                    None => {
                        history.change = Some(count);
                        false
                    }
                    Some(previous) => previous != count,
                }
            });
            drop(history);
            if changed {
                autoreleasepool(|_| capture(&app));
            }
            std::thread::sleep(std::time::Duration::from_millis(600));
        });
    }
}

pub fn start(app: tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    native::start(app);
}

#[cfg(test)]
mod tests {
    use super::*;
    fn clip(text: &str) -> Clip {
        Clip {
            id: 0,
            text: Some(text.into()),
            preview: None,
            source: Arc::new(Source {
                name: "Test".into(),
                ..Source::default()
            }),
            copied_at: 0,
            png: vec![],
            fingerprint: 0,
        }
    }

    #[test]
    fn duplicates_move_to_front_without_evicting_history() {
        let mut h = History::default();
        for n in 0..100 {
            h.insert(clip(&n.to_string()));
        }
        h.insert(clip("20"));
        assert_eq!(h.items.len(), 100);
        assert_eq!(h.items[0].text.as_deref(), Some("20"));
        assert_eq!(
            h.items
                .iter()
                .filter(|c| c.text.as_deref() == Some("20"))
                .count(),
            1
        );
    }

    #[test]
    fn images_are_not_evicted_and_pages_never_include_original_bytes() {
        let mut h = History::default();
        for n in 0..6 {
            let mut c = clip("");
            c.text = None;
            c.png = vec![n; MAX_BYTES];
            c.preview = Some("thumbnail".into());
            h.insert(c);
        }
        assert_eq!(h.items.len(), 6);
        assert_eq!(h.items[0].png.len(), MAX_BYTES);
        let json = serde_json::to_value(h.page(0, 20, "")).unwrap();
        assert!(json["items"][0].get("png").is_none());
        assert_eq!(json["items"][0]["image"], "thumbnail");
        assert!(serde_json::to_vec(&json).unwrap().len() < 2048);
    }

    #[test]
    fn removes_only_the_requested_item_and_ignores_missing_ids() {
        let mut h = History::default();
        h.insert(clip("text"));
        let text_id = h.items[0].id;
        let mut image = clip("");
        image.text = None;
        image.png = vec![1, 2, 3];
        h.insert(image);
        let image_id = h.items[0].id;
        h.remove(text_id);
        h.remove(text_id);
        assert_eq!(h.items.len(), 1);
        assert_eq!(h.items[0].id, image_id);
        assert_eq!(h.items[0].png, vec![1, 2, 3]);
        h.remove(image_id);
        assert!(h.items.is_empty());
    }

    #[test]
    fn images_are_deduplicated_by_content() {
        let mut h = History::default();
        for bytes in [vec![1], vec![2], vec![1]] {
            let mut c = clip("");
            c.text = None;
            c.png = bytes;
            h.insert(c);
        }
        assert_eq!(h.items.len(), 2);
        assert_eq!(h.items[0].png, vec![1]);
    }

    #[test]
    fn pages_are_bounded_and_search_includes_text_beyond_the_preview() {
        let mut h = History::default();
        for n in 0..200 {
            h.insert(clip(&n.to_string()));
        }
        assert_eq!(h.page(0, usize::MAX, "").items.len(), MAX_PAGE);
        assert_eq!(h.page(0, 0, "").total, 200);
        assert!(h.page(0, 0, "").items.is_empty());
        let page = h.page(100, 12, "");
        assert_eq!(page.offset, 100);
        assert_eq!(page.items[0].text.as_deref(), Some("99"));
        assert_eq!(h.page(usize::MAX, 12, "").items.len(), 1);
        h.insert(clip(&format!("{}CIBLE", "é".repeat(1000))));
        let page = h.page(0, 12, "cible");
        assert_eq!(page.matched, 1);
        assert_eq!(page.items[0].text.as_ref().unwrap().chars().count(), 500);
        assert_eq!(h.page(0, 12, "test").matched, 201);
        assert_eq!(h.page(0, 12, "absent").items.len(), 0);
        assert_eq!(History::default().page(100, 12, "").offset, 0);
    }

    #[test]
    fn transport_cost_is_bounded_for_a_large_history() {
        let mut h = History::default();
        for n in 0..1000 {
            h.insert(clip(&format!("{n} {}", "x".repeat(8192))));
        }
        let old_bytes =
            serde_json::to_vec(&h.items.iter().map(|clip| &clip.text).collect::<Vec<_>>())
                .unwrap()
                .len();
        let page_bytes = serde_json::to_vec(&h.page(0, 20, "")).unwrap().len();
        assert!(page_bytes < 16 * 1024);
        assert!(page_bytes * 100 < old_bytes);
        eprintln!("1000 text entries (8 KiB each): previous full text payload >= {old_bytes} bytes, page of 20 complete previews {page_bytes} bytes");
    }
}
