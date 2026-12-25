//! Zone des macros : 4096 octets, 32 pointeurs u16 LE puis des étapes de 4 octets
//! `[délai lo, délai hi, drapeaux, code]`.

use crate::transport::Res;
use serde::{Deserialize, Serialize};

pub const AREA: usize = 4096;
const INDEX: usize = 64;
const SLOTS: usize = INDEX / 2;
/// Emplacements qu'une touche peut réellement appeler.
pub const BINDABLE: usize = 16;

const PRESS: u8 = 0x40;
const LAST: u8 = 0x80;

/// `kind` : 2 clavier, 3 bouton souris, 4 molette verticale, 5 molette horizontale.
/// `delay` : pause en ms *après* l'étape.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Step {
    pub kind: u8,
    pub code: u8,
    pub press: bool,
    pub delay: u16,
}

pub fn decode(blob: &[u8]) -> Vec<Vec<Step>> {
    (0..SLOTS)
        .map(|slot| {
            let mut steps = vec![];
            let (lo, hi) = (blob[2 * slot], blob[2 * slot + 1]);
            // Le firmware traite aussi un octet bas nul comme « vide ».
            if lo == 0 || (lo, hi) == (0xff, 0xff) {
                return steps;
            }
            let mut at = u16::from_le_bytes([lo, hi]) as usize;
            while at + 4 <= AREA {
                let flags = blob[at + 2];
                if flags == 0 {
                    break;
                }
                steps.push(Step {
                    kind: flags & 0x3f,
                    code: blob[at + 3],
                    press: flags & PRESS != 0,
                    delay: u16::from_le_bytes([blob[at], blob[at + 1]]),
                });
                if flags & LAST != 0 {
                    break;
                }
                at += 4;
            }
            steps
        })
        .collect()
}

pub fn encode(slots: &[Vec<Step>]) -> Res<Vec<u8>> {
    if slots.len() > SLOTS {
        return Err("Trop de macros.".into());
    }
    let mut blob = vec![0u8; AREA];
    blob[..INDEX].fill(0xff);
    let mut at = INDEX;
    for (slot, steps) in slots.iter().enumerate().filter(|(_, s)| !s.is_empty()) {
        // Un pointeur dont l'octet bas vaut 0 serait lu comme « vide ».
        if at & 0xff == 0 {
            at += 4;
        }
        if at + 4 * steps.len() > AREA {
            return Err("Les macros dépassent la mémoire du pad (environ 1000 étapes).".into());
        }
        blob[2 * slot..2 * slot + 2].copy_from_slice(&(at as u16).to_le_bytes());
        for (i, s) in steps.iter().enumerate() {
            if !(2..=5).contains(&s.kind) {
                return Err(format!("Type d'étape inconnu : {}", s.kind));
            }
            let [lo, hi] = s.delay.to_le_bytes();
            let mut flags = s.kind;
            if s.press {
                flags |= PRESS;
            }
            if i + 1 == steps.len() {
                flags |= LAST;
            }
            blob[at..at + 4].copy_from_slice(&[lo, hi, flags, s.code]);
            at += 4;
        }
    }
    Ok(blob)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn step(code: u8, press: bool) -> Step {
        Step { kind: 2, code, press, delay: 300 }
    }

    #[test]
    fn known_bytes() {
        let blob = encode(&[vec![], vec![step(6, true), step(6, false)]]).unwrap();
        assert_eq!(&blob[..4], &[0xff, 0xff, 64, 0]);
        assert_eq!(&blob[64..72], &[44, 1, 0x42, 6, 44, 1, 0x82, 6]);
    }

    #[test]
    fn roundtrip_across_page_boundaries() {
        // 48 étapes amènent le curseur exactement à 256.
        let mut slots = vec![vec![]; SLOTS];
        for (i, s) in slots.iter_mut().enumerate().take(6) {
            *s = vec![step(i as u8 + 4, true); 48];
        }
        assert_eq!(decode(&encode(&slots).unwrap()), slots);
    }

    #[test]
    fn empty_and_zeroed_areas() {
        assert!(decode(&encode(&[]).unwrap()).iter().all(Vec::is_empty));
        assert!(decode(&[0; AREA]).iter().all(Vec::is_empty));
    }

    #[test]
    fn rejects_overflow() {
        assert!(encode(&[vec![step(4, true); 1009]]).is_err());
    }
}
