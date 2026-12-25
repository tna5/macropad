//! Diagnostic en lecture seule. `cargo run --example diag [fichier-sauvegarde.json]`
use macropad_lib::{macros, protocol::Pad, transport::{Hid, find}};

fn main() -> Result<(), String> {
    let mut api = hidapi::HidApi::new().map_err(|e| e.to_string())?;
    let path = find(&mut api)?.ok_or("Pad introuvable")?;
    let mut pad = Pad::new(Box::new(Hid::open(&api, &path)?));
    println!("{:?}", pad.info()?);
    let s = pad.snapshot()?;
    println!("lumière  {:?}\ntouches  {:?}\norigine  {:?}\ncouleurs {:?}", s.light, s.keymap, pad.factory_keymap()?, s.colors);
    println!("index macros {:?}", &s.macros[..64]);
    for (i, m) in macros::decode(&s.macros).iter().enumerate().filter(|(_, m)| !m.is_empty()) {
        println!("macro {i}: {m:?}");
    }
    for mode in 0..=5 {
        println!("défaut mode {mode}: {:?}", pad.mode_defaults(mode)?);
    }
    if let Some(out) = std::env::args().nth(1) {
        std::fs::write(&out, serde_json::to_vec_pretty(&s).unwrap()).map_err(|e| e.to_string())?;
        println!("sauvegarde : {out}");
    }
    Ok(())
}
