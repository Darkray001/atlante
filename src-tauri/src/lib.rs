//! Atlante® — wrapper desktop macOS (Tauri v2, WKWebView nativo).
//!
//! Bundle compilato per `aarch64-apple-darwin` (Apple Silicon nativo, zero
//! Rosetta 2): finestra con titlebar Overlay dietro cui scorre il canvas
//! dell'app (#FAF9F6 / #141413) e menu nativo macOS (Atlante®, File,
//! Modifica, Vista, Finestra) collegato alle azioni reali del frontend via
//! eventi `atlante-menu`. Nel browser web le stesse azioni restano sulle
//! scorciatoie da tastiera e sui pulsanti: nessuna dipendenza dal wrapper.

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle();
            let menu = build_menu(handle)?;
            app.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == "quit" {
                app.exit(0);
            } else {
                // Inoltra al frontend: src/lib/tauri.ts mappa sugli handler reali.
                let _ = app.emit("atlante-menu", id.to_string());
            }
        })
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di Atlante");
}

fn build_menu<R: tauri::Runtime, M: Manager<R>>(manager: &M) -> tauri::Result<Menu<R>> {
    // Atlante® -------------------------------------------------------------
    let about = MenuItem::with_id(manager, "info", "Informazioni su Atlante®", true, None::<&str>)?;
    let quit = MenuItem::with_id(
        manager,
        "quit",
        "Esci da Atlante®",
        true,
        Some("CmdOrCtrl+Q"),
    )?;
    let app_menu = Submenu::with_items(
        manager,
        "Atlante®",
        true,
        &[&about, &PredefinedMenuItem::separator(manager)?, &quit],
    )?;

    // File -----------------------------------------------------------------
    let new_entity = MenuItem::with_id(manager, "nuova-scheda", "Nuova scheda", true, None::<&str>)?;
    let new_chapter = MenuItem::with_id(manager, "nuovo-capitolo", "Nuovo capitolo", true, None::<&str>)?;
    let export_zip = MenuItem::with_id(manager, "esporta-zip", "Esporta ZIP Markdown", true, None::<&str>)?;
    let backup_json = MenuItem::with_id(manager, "backup-json", "Backup JSON", true, None::<&str>)?;
    let file_menu = Submenu::with_items(
        manager,
        "File",
        true,
        &[
            &new_entity,
            &new_chapter,
            &PredefinedMenuItem::separator(manager)?,
            &export_zip,
            &backup_json,
        ],
    )?;

    // Modifica (azioni native di editing per ⌘Z/⌘X/⌘C/⌘V/⌘A in WKWebView) --
    let edit_menu = Submenu::with_items(
        manager,
        "Modifica",
        true,
        &[
            &PredefinedMenuItem::undo(manager, None::<&str>)?,
            &PredefinedMenuItem::redo(manager, None::<&str>)?,
            &PredefinedMenuItem::separator(manager)?,
            &PredefinedMenuItem::cut(manager, None::<&str>)?,
            &PredefinedMenuItem::copy(manager, None::<&str>)?,
            &PredefinedMenuItem::paste(manager, None::<&str>)?,
            &PredefinedMenuItem::select_all(manager, None::<&str>)?,
        ],
    )?;

    // Vista ----------------------------------------------------------------
    let focus = MenuItem::with_id(
        manager,
        "focus",
        "Modalità Focus",
        true,
        Some("CmdOrCtrl+Shift+F"),
    )?;
    let theme = MenuItem::with_id(manager, "tema", "Cambia tema", true, None::<&str>)?;
    let left_panel = MenuItem::with_id(manager, "sinistra", "Pannello sinistro", true, None::<&str>)?;
    let right_panel = MenuItem::with_id(manager, "destra", "Pannello destro", true, None::<&str>)?;
    let view_menu = Submenu::with_items(
        manager,
        "Vista",
        true,
        &[
            &focus,
            &theme,
            &PredefinedMenuItem::separator(manager)?,
            &left_panel,
            &right_panel,
        ],
    )?;

    // Finestra --------------------------------------------------------------
    let window_menu = Submenu::with_items(
        manager,
        "Finestra",
        true,
        &[
            &PredefinedMenuItem::minimize(manager, None::<&str>)?,
            &PredefinedMenuItem::maximize(manager, None::<&str>)?,
            &PredefinedMenuItem::separator(manager)?,
            &PredefinedMenuItem::close_window(manager, None::<&str>)?,
        ],
    )?;

    Menu::with_items(manager, &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu])
}
