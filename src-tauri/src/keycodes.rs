//! Une touche = 4 octets `[type, v1, v2, v3]`. Les noms lisibles vivent dans
//! `src/keycodes.ts` ; ici on ne garde que la validation et les raccourcis
//! réservés aux actions Mac.

use crate::{macros::BINDABLE, transport::Res};
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};

pub type Wire = [u8; 4];

pub const KEYS: [u8; 9] = [0, 1, 2, 3, 4, 5, 16, 17, 18];
/// Seules les six touches ont une LED.
pub const LEDS: [u8; 6] = [0, 1, 2, 3, 4, 5];

pub fn validate(w: &Wire) -> Res<()> {
    let ok = match w[0] {
        16 | 19 | 31 | 32 | 48 => true,
        96 => (w[1] as usize) < BINDABLE,
        _ => false,
    };
    ok.then_some(())
        .ok_or_else(|| format!("Affectation refusée : {w:?}"))
}

const CTRL_ALT_CMD: u8 = 0x01 | 0x04 | 0x08;
const SHIFT: u8 = 0x02;
const HID_F13: u8 = 104;

/// Raccourci réservé d'une touche : (modificateur Maj ?, rang à partir de F13).
fn slot(index: u8) -> Option<(bool, u8)> {
    match index {
        0..=5 => Some((false, index)),
        16..=18 => Some((true, index - 16)),
        _ => None,
    }
}

pub fn action_wire(index: u8) -> Option<Wire> {
    slot(index).map(|(shift, n)| {
        [32, CTRL_ALT_CMD | if shift { SHIFT } else { 0 }, HID_F13 + n, 0]
    })
}

pub fn action_shortcut(index: u8) -> Option<Shortcut> {
    slot(index).map(|(shift, n)| {
        let mut mods = Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER;
        if shift {
            mods |= Modifiers::SHIFT;
        }
        let code = [Code::F13, Code::F14, Code::F15, Code::F16, Code::F17, Code::F18][n as usize];
        Shortcut::new(Some(mods), code)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn action_shortcuts_are_unique() {
        let mut wires: Vec<_> = KEYS.iter().map(|k| action_wire(*k).unwrap()).collect();
        assert_eq!(wires[0], [32, 0x0d, 104, 0]);
        assert_eq!(wires[6], [32, 0x0f, 104, 0]);
        wires.sort();
        wires.dedup();
        assert_eq!(wires.len(), KEYS.len());
    }

    #[test]
    fn validation() {
        assert!(validate(&[96, 15, 1, 0]).is_ok());
        assert!(validate(&[96, 16, 1, 0]).is_err());
        assert!(validate(&[128, 0, 0, 0]).is_err());
    }
}
