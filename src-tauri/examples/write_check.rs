//! Vérifie chaque type d'écriture sur le vrai pad, puis remet l'état initial.
use macropad_lib::{macros::{self, Step}, protocol::{Light, Pad}, transport::{Hid, Res, find}};
use std::time::Instant;

fn main() -> Res<()> {
    let mut api = hidapi::HidApi::new().map_err(|e| e.to_string())?;
    let path = find(&mut api)?.ok_or("Pad introuvable")?;
    let mut pad = Pad::new(Box::new(Hid::open(&api, &path)?));
    let before: macropad_lib::protocol::Snapshot = serde_json::from_slice(&std::fs::read("../sauvegardes/etat-origine.json").map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let step = |what: &str, r: Res<()>| println!("{what:24} {}", r.map_or_else(|e| format!("ÉCHEC : {e}"), |_| "ok".into()));

    for mode in 0..=5 {
        let l = Light { mode, brightness: 3, speed: 1, direction: 0, single: mode != 5, hue: 85, sat: 255 };
        let r = pad.set_light_raw(&l.to_raw());
        step(&format!("lumière mode {mode}"), r);
        println!("    voulu {:?}\n    relu  {:?}", l.to_raw(), pad.light_raw()?);
    }
    let r = pad.set_colors(&(0..6).map(|k| (k, [k * 40, 255 - k * 40, 128])).collect());
    step("couleurs", r);
    let r = pad.set_key(0, &[32, 0x0d, 104, 0]);
    step("touche 0", r);
    let r = pad.set_key(17, &[96, 0, 1, 0]);
    step("molette 17", r);
    let mut slots = macros::decode(&before.macros);
    slots[0] = vec![Step { kind: 2, code: 4, press: true, delay: 20 }, Step { kind: 2, code: 4, press: false, delay: 0 }];
    let t = Instant::now();
    let r = pad.set_macro_area(&macros::encode(&slots)?);
    step("macros", r);
    println!("    en {:?}", t.elapsed());

    let r = pad.restore(&before);
    step("restauration", r);
    println!("état initial retrouvé : {}", pad.snapshot()? == before);
    Ok(())
}
