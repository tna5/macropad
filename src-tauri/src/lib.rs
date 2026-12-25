pub mod actions;
pub mod config;
pub mod device;
pub mod keycodes;
pub mod macros;
pub mod protocol;
pub mod transport;

use actions::Action;
use config::{Backup, Config};
use device::Device;
use keycodes::{Wire, action_shortcut, action_wire};
use macros::Step;
use protocol::{Info, Light, Rgb};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::{Mutex, MutexGuard},
};
use tauri::{
    ActivationPolicy, AppHandle, Emitter, Manager, RunEvent, State, WindowEvent,
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use transport::Res;

struct Store {
    dir: PathBuf,
    config: Mutex<Config>,
}

impl Store {
    fn config(&self) -> MutexGuard<'_, Config> {
        self.config.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn update(&self, f: impl FnOnce(&mut Config)) -> Res<()> {
        let mut c = self.config();
        let mut next = c.clone();
        f(&mut next);
        config::write(&self.dir.join(config::CONFIG), &next)?;
        *c = next;
        Ok(())
    }
}

#[derive(Serialize)]
struct PadState {
    info: Info,
    light: Light,
    keymap: BTreeMap<u8, Wire>,
    factory: BTreeMap<u8, Wire>,
    colors: BTreeMap<u8, Rgb>,
    macros: Vec<Vec<Step>>,
}

#[derive(Serialize)]
struct Host {
    actions: BTreeMap<u8, Action>,
    action_wires: BTreeMap<u8, Wire>,
    macro_names: BTreeMap<u8, String>,
    has_saved: bool,
}

#[tauri::command(async)]
fn pad_state(device: State<Device>) -> Res<PadState> {
    device.with(|p| {
        let mut macros = macros::decode(&p.macro_area()?);
        macros.truncate(macros::BINDABLE);
        Ok(PadState {
            info: p.info()?,
            light: Light::from_raw(&p.light_raw()?),
            keymap: p.keymap()?,
            factory: p.factory_keymap()?,
            colors: p.colors()?,
            macros,
        })
    })
}

#[tauri::command(async)]
fn host_state(store: State<Store>) -> Host {
    let c = store.config();
    Host {
        actions: c.actions.clone(),
        action_wires: keycodes::KEYS.iter().filter_map(|k| Some((*k, action_wire(*k)?))).collect(),
        macro_names: c.macro_names.clone(),
        has_saved: store.dir.join(config::SAVED).exists(),
    }
}

#[tauri::command(async)]
fn get_light(device: State<Device>) -> Res<Light> {
    device.with(|p| Ok(Light::from_raw(&p.light_raw()?)))
}

#[tauri::command(async)]
fn set_light(device: State<Device>, light: Light) -> Res<()> {
    device.with(move |p| p.set_light_raw(&light.to_raw()))
}

/// Change d'effet avec les réglages que le firmware préfère pour lui.
#[tauri::command(async)]
fn set_mode(device: State<Device>, mode: u8) -> Res<Light> {
    if mode > 5 {
        return Err("Effet inconnu.".into());
    }
    device.with(move |p| {
        let l = p.mode_defaults(mode)?;
        p.set_light_raw(&l.to_raw())?;
        Ok(l)
    })
}

#[tauri::command(async)]
fn set_colors(device: State<Device>, colors: BTreeMap<u8, Rgb>) -> Res<()> {
    device.with(move |p| p.set_colors(&colors))
}

#[tauri::command(async)]
fn set_key(app: AppHandle, device: State<Device>, store: State<Store>, index: u8, wire: Wire) -> Res<()> {
    keycodes::validate(&wire)?;
    device.with(move |p| p.set_key(index, &wire))?;
    store.update(|c| {
        c.actions.remove(&index);
    })?;
    sync_shortcuts(&app)
}

#[tauri::command(async)]
fn set_action(app: AppHandle, device: State<Device>, store: State<Store>, index: u8, action: Action) -> Res<()> {
    action.validate()?;
    let wire = action_wire(index).ok_or("Touche inconnue.")?;
    device.with(move |p| p.set_key(index, &wire))?;
    store.update(|c| {
        c.actions.insert(index, action);
    })?;
    sync_shortcuts(&app)
}

#[tauri::command(async)]
fn test_action(action: Action) -> Res<()> {
    action.run()
}

#[tauri::command(async)]
fn set_macro(device: State<Device>, store: State<Store>, slot: u8, name: String, steps: Vec<Step>) -> Res<()> {
    if slot as usize >= macros::BINDABLE {
        return Err("Emplacement de macro inconnu.".into());
    }
    device.with(move |p| {
        let area = p.macro_area()?;
        let mut slots = macros::decode(&area);
        if slots[slot as usize] == steps {
            return Ok(());
        }
        slots[slot as usize] = steps;
        p.set_macro_area(&macros::encode(&slots)?)
    })?;
    store.update(|c| {
        if name.trim().is_empty() {
            c.macro_names.remove(&slot);
        } else {
            c.macro_names.insert(slot, name.trim().to_string());
        }
    })
}

#[tauri::command(async)]
fn list_apps() -> Vec<actions::App> {
    actions::list_apps()
}

#[tauri::command(async)]
fn save_backup(device: State<Device>, store: State<Store>) -> Res<()> {
    let backup = Backup { pad: device.with(|p| p.snapshot())?, config: store.config().clone() };
    config::write(&store.dir.join(config::SAVED), &backup)
}

#[tauri::command(async)]
fn restore_backup(app: AppHandle, device: State<Device>, store: State<Store>, original: bool) -> Res<()> {
    let name = if original { config::ORIGINAL } else { config::SAVED };
    let backup: Backup = config::read(&store.dir.join(name))?;
    device.with(move |p| p.restore(&backup.pad))?;
    store.update(|c| *c = backup.config)?;
    sync_shortcuts(&app)
}

/// Aligne les raccourcis globaux écoutés sur les actions configurées.
fn sync_shortcuts(app: &AppHandle) -> Res<()> {
    let wanted: Vec<u8> = app.state::<Store>().config().actions.keys().copied().collect();
    let gs = app.global_shortcut();
    for k in keycodes::KEYS {
        let Some(sc) = action_shortcut(k) else { continue };
        let result = match (wanted.contains(&k), gs.is_registered(sc)) {
            (true, false) => gs.register(sc),
            (false, true) => gs.unregister(sc),
            _ => Ok(()),
        };
        result.map_err(|e| format!("Raccourci réservé indisponible : {e}"))?;
    }
    Ok(())
}

fn on_shortcut(app: &AppHandle, pressed: &tauri_plugin_global_shortcut::Shortcut) {
    let hit = keycodes::KEYS.into_iter().find(|k| action_shortcut(*k).as_ref() == Some(pressed));
    let action = hit.and_then(|k| app.state::<Store>().config().actions.get(&k).cloned());
    if let Some(action) = action {
        let app = app.clone();
        std::thread::spawn(move || {
            if let Err(e) = action.run() {
                let _ = app.emit("action-error", e);
            }
        });
    }
}

fn show(app: &AppHandle) {
    let _ = app.set_activation_policy(ActivationPolicy::Regular);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, sc, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        on_shortcut(app, sc);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            pad_state, host_state, get_light, set_light, set_mode, set_colors, set_key, set_action,
            test_action, set_macro, list_apps, save_backup, restore_backup
        ])
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let file = dir.join(config::CONFIG);
            let config = if file.exists() {
                config::read(&file).unwrap_or_else(|e| {
                    // On garde le fichier abîmé au lieu de l'écraser.
                    eprintln!("{e}");
                    let _ = std::fs::rename(&file, file.with_extension("abime.json"));
                    Config::default()
                })
            } else {
                Config::default()
            };
            app.manage(Store { dir: dir.clone(), config: Mutex::new(config) });
            app.manage(Device::start(app.handle().clone(), dir));
            if let Err(e) = sync_shortcuts(app.handle()) {
                eprintln!("{e}");
            }

            let open = MenuItem::with_id(app, "open", "Ouvrir Macropad", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quitter", true, None::<&str>)?;
            TrayIconBuilder::new()
                .icon_templated(tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?)
                .tooltip("Macropad")
                .menu(&Menu::with_items(app, &[&open, &quit])?)
                .on_menu_event(|app, e| match e.id().as_ref() {
                    "open" => show(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            if std::env::args().any(|a| a == "--hidden") {
                app.set_activation_policy(ActivationPolicy::Accessory);
            } else {
                show(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Fermer la fenêtre garde l'app active : les actions Mac en dépendent.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
                let _ = window.app_handle().set_activation_policy(ActivationPolicy::Accessory);
            }
        })
        .build(tauri::generate_context!())
        .expect("démarrage de Tauri impossible")
        .run(|app, event| {
            if let RunEvent::Reopen { .. } = event {
                show(app);
            }
        });
}
