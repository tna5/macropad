//! Commandes de configuration (groupe 0x06). Référence : docs/PROTOCOL.md de
//! parsaj-dev/sdcx-keypad. Le chemin de mise à jour du firmware (0x55, 0x5A) et
//! le reset (15) sont volontairement absents : une erreur y détruirait le pad.

use crate::{
    keycodes::{KEYS, LEDS, Wire},
    macros,
    transport::{Frame, REPORT, Res, Transport, exchange, is_light_event},
};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, time::Duration};

const GROUP: u8 = 0x06;
const TIMEOUT: Duration = Duration::from_secs(1);

const GET_INFO: u8 = 5;
const GET_FACTORY: u8 = 7;
const GET_KEYMAP: u8 = 8;
const GET_LIGHT: u8 = 10;
const SET_LIGHT: u8 = 11;
const GET_MACROS: u8 = 12;
const SET_MACROS: u8 = 13;
const SET_KEY: u8 = 16;
const GET_COLORS: u8 = 19;
const SET_COLOR: u8 = 20;
const MODE_DEFAULTS: u8 = 22;

const ALLOWED: [u8; 11] = [
    GET_INFO, GET_FACTORY, GET_KEYMAP, GET_LIGHT, SET_LIGHT, GET_MACROS, SET_MACROS, SET_KEY,
    GET_COLORS, SET_COLOR, MODE_DEFAULTS,
];

const READ_CHUNK: usize = 56;
const MACRO_WRITE_CHUNK: usize = 59;
const TABLE_KEYS: usize = 19;

pub type LightRaw = [u8; 11];
pub type Rgb = [u8; 3];

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Info {
    pub firmware: u16,
    pub profile: u8,
    pub profiles: u8,
    pub layer: u8,
    pub layers: u8,
    pub serial: String,
}

/// Réglage lumineux vu par l'interface. `hue`/`sat` sont les octets du pad.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Light {
    pub mode: u8,
    pub brightness: u8,
    pub speed: u8,
    pub direction: u8,
    /// `false` = arc-en-ciel.
    pub single: bool,
    pub hue: u8,
    pub sat: u8,
}

impl Light {
    pub fn from_raw(r: &LightRaw) -> Self {
        Light {
            mode: r[2],
            brightness: r[3].min(4),
            speed: r[4].min(4),
            direction: r[5],
            single: r[6] != 0,
            hue: r[8],
            sat: r[9],
        }
    }

    pub fn to_raw(&self) -> LightRaw {
        if self.mode == 0 {
            // Éteindre avec le drapeau couleur actif n'est pas fiable.
            return [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        }
        let b = self.brightness.min(4);
        // L'app d'origine couple la valeur HSV à la luminosité.
        let value = (255 * b as u16 / 4) as u8;
        [
            1, 0, self.mode.min(5), b, self.speed.min(4), self.direction.min(1),
            self.single as u8, 0, self.hue, self.sat, value,
        ]
    }
}

/// Copie complète de ce que l'app peut modifier.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Snapshot {
    pub light: LightRaw,
    pub keymap: BTreeMap<u8, Wire>,
    pub colors: BTreeMap<u8, Rgb>,
    pub macros: Vec<u8>,
}

pub struct Pad {
    t: Box<dyn Transport>,
}

impl Pad {
    pub fn new(t: Box<dyn Transport>) -> Self {
        Pad { t }
    }

    pub fn request(&mut self, sub: u8, args: &[u8]) -> Res<Frame> {
        if !ALLOWED.contains(&sub) {
            return Err(format!("Commande interdite : {sub}"));
        }
        let mut f = [0u8; REPORT];
        f[0] = GROUP;
        f[1] = sub;
        f.get_mut(2..2 + args.len())
            .ok_or("Trame trop longue.")?
            .copy_from_slice(args);
        exchange(self.t.as_mut(), &f, TIMEOUT)
    }

    /// Vide la file ; `true` si la lumière a été changée depuis le pad.
    pub fn poll_light_event(&mut self) -> Res<bool> {
        let mut seen = false;
        while let Some(f) = self.t.read(Duration::ZERO)? {
            seen |= is_light_event(&f);
        }
        Ok(seen)
    }

    fn read_table(&mut self, sub: u8, len: u8, tail: &[u8], total: usize) -> Res<Vec<u8>> {
        let mut out = Vec::with_capacity(total + READ_CHUNK);
        while out.len() < total {
            let [lo, hi] = (out.len() as u16).to_le_bytes();
            let mut args = vec![len, lo, hi];
            args.extend_from_slice(tail);
            out.extend_from_slice(&self.request(sub, &args)?[8..]);
        }
        out.truncate(total);
        Ok(out)
    }

    pub fn info(&mut self) -> Res<Info> {
        let r = self.request(GET_INFO, &[])?;
        let p = &r[5..43];
        let serial = if r[2] >= 40 { &r[21..43] } else { &[] };
        Ok(Info {
            firmware: u16::from_le_bytes([p[4], p[5]]),
            profiles: p[10],
            profile: p[11],
            layers: p[12],
            layer: p[13],
            serial: serial.iter().filter(|b| b.is_ascii_graphic()).map(|b| *b as char).collect(),
        })
    }

    pub fn light_raw(&mut self) -> Res<LightRaw> {
        let r = self.request(GET_LIGHT, &[])?;
        Ok(r[5..16].try_into().unwrap())
    }

    pub fn mode_defaults(&mut self, mode: u8) -> Res<Light> {
        let r = self.request(MODE_DEFAULTS, &[0, 0, 0, 1, 0, mode])?;
        let mut l = Light::from_raw(&r[5..16].try_into().unwrap());
        l.mode = mode;
        Ok(l)
    }

    pub fn set_light_raw(&mut self, raw: &LightRaw) -> Res<()> {
        let mut args = vec![raw.len() as u8, 0, 0];
        args.extend_from_slice(raw);
        self.request(SET_LIGHT, &args)?;
        let back = self.light_raw()?;
        // Éteint, seul le mode compte ; en arc-en-ciel, le firmware ignore la teinte.
        let same = if raw[2] == 0 {
            back[2] == 0
        } else {
            back[2..7] == raw[2..7] && (raw[6] == 0 || back[8..] == raw[8..])
        };
        verify(same, "la lumière")
    }

    fn table_to_keys(data: &[u8]) -> BTreeMap<u8, Wire> {
        KEYS.iter()
            .map(|&k| {
                let at = 4 * k as usize;
                (k, data[at..at + 4].try_into().unwrap())
            })
            .collect()
    }

    pub fn keymap(&mut self) -> Res<BTreeMap<u8, Wire>> {
        let d = self.read_table(GET_KEYMAP, 58, &[0, 0], TABLE_KEYS * 4)?;
        Ok(Self::table_to_keys(&d))
    }

    pub fn factory_keymap(&mut self) -> Res<BTreeMap<u8, Wire>> {
        let d = self.read_table(GET_FACTORY, 56, &[], TABLE_KEYS * 4)?;
        Ok(Self::table_to_keys(&d))
    }

    pub fn set_key(&mut self, index: u8, wire: &Wire) -> Res<()> {
        if !KEYS.contains(&index) {
            return Err(format!("Touche inconnue : {index}"));
        }
        let [lo, hi] = (index as u16 * 4).to_le_bytes();
        let mut args = vec![7, lo, hi, 0, 0, 0];
        args.extend_from_slice(wire);
        self.request(SET_KEY, &args)?;
        verify(self.keymap()?[&index] == *wire, "la touche")
    }

    pub fn colors(&mut self) -> Res<BTreeMap<u8, Rgb>> {
        let d = self.read_table(GET_COLORS, 58, &[], TABLE_KEYS * 3)?;
        Ok(LEDS
            .iter()
            .map(|&k| {
                let at = 3 * k as usize;
                (k, d[at..at + 3].try_into().unwrap())
            })
            .collect())
    }

    pub fn set_colors(&mut self, colors: &BTreeMap<u8, Rgb>) -> Res<()> {
        for (k, [r, g, b]) in colors {
            if !LEDS.contains(k) {
                return Err(format!("Pas de LED sur la touche {k}"));
            }
            let [lo, hi] = (*k as u16 * 3).to_le_bytes();
            self.request(SET_COLOR, &[3, lo, hi, 0, 0, 0, *r, *g, *b])?;
        }
        let back = self.colors()?;
        verify(colors.iter().all(|(k, c)| back[k] == *c), "les couleurs")
    }

    pub fn macro_area(&mut self) -> Res<Vec<u8>> {
        let mut out = Vec::with_capacity(macros::AREA);
        while out.len() < macros::AREA {
            let n = READ_CHUNK.min(macros::AREA - out.len());
            let [lo, hi] = (out.len() as u16).to_le_bytes();
            let r = self.request(GET_MACROS, &[n as u8, lo, hi])?;
            out.extend_from_slice(&r[8..8 + n]);
        }
        Ok(out)
    }

    pub fn set_macro_area(&mut self, blob: &[u8]) -> Res<()> {
        if blob.len() != macros::AREA {
            return Err("Zone de macros invalide.".into());
        }
        for (i, chunk) in blob.chunks(MACRO_WRITE_CHUNK).enumerate() {
            let [lo, hi] = ((i * MACRO_WRITE_CHUNK) as u16).to_le_bytes();
            let mut args = vec![chunk.len() as u8, lo, hi];
            args.extend_from_slice(chunk);
            self.request(SET_MACROS, &args)?;
        }
        verify(self.macro_area()? == blob, "les macros")
    }

    pub fn snapshot(&mut self) -> Res<Snapshot> {
        Ok(Snapshot {
            light: self.light_raw()?,
            keymap: self.keymap()?,
            colors: self.colors()?,
            macros: self.macro_area()?,
        })
    }

    pub fn restore(&mut self, s: &Snapshot) -> Res<()> {
        if self.macro_area()? != s.macros {
            self.set_macro_area(&s.macros)?;
        }
        for (k, w) in &s.keymap {
            self.set_key(*k, w)?;
        }
        self.set_colors(&s.colors)?;
        if s.light[2] != 0 && s.light[6] == 0 {
            // La teinte mémorisée ne s'écrit qu'en couleur unique.
            let mut tinted = s.light;
            tinted[6] = 1;
            self.set_light_raw(&tinted)?;
        }
        self.set_light_raw(&s.light)
    }
}

fn verify(ok: bool, what: &str) -> Res<()> {
    ok.then_some(())
        .ok_or_else(|| format!("Le pad n'a pas enregistré {what} correctement."))
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::{collections::VecDeque, sync::{Arc, Mutex}};

    /// Faux pad : mémorise les tables et glisse un événement `AA FA` avant chaque réponse.
    #[derive(Default)]
    pub struct Fake {
        out: VecDeque<Frame>,
        pub sent: Arc<Mutex<Vec<Frame>>>,
        keys: Vec<u8>,
        colors: Vec<u8>,
        macros: Vec<u8>,
        light: LightRaw,
        mute: bool,
        drop_writes: bool,
    }

    fn fake() -> Fake {
        Fake { keys: vec![0; 640], colors: vec![0; 640], macros: vec![0; 4200], ..Default::default() }
    }

    impl Transport for Fake {
        fn write(&mut self, f: &Frame) -> Res<()> {
            self.sent.lock().unwrap().push(*f);
            if self.mute {
                return Ok(());
            }
            let mut r = [0u8; 64];
            r[0] = 0xaa;
            r[1] = if f[1] == GET_KEYMAP { GET_FACTORY } else { f[1] };
            let off = u16::from_le_bytes([f[3], f[4]]) as usize;
            let w = !self.drop_writes;
            match f[1] {
                GET_KEYMAP | GET_FACTORY => r[8..].copy_from_slice(&self.keys[off..off + 56]),
                GET_COLORS => r[8..].copy_from_slice(&self.colors[off..off + 56]),
                GET_MACROS => r[8..].copy_from_slice(&self.macros[off..off + 56]),
                GET_LIGHT => r[5..16].copy_from_slice(&self.light),
                SET_LIGHT if w => self.light = f[5..16].try_into().unwrap(),
                SET_KEY if w => self.keys[off..off + 4].copy_from_slice(&f[8..12]),
                SET_COLOR if w => self.colors[off..off + 3].copy_from_slice(&f[8..11]),
                SET_MACROS if w => {
                    let n = f[2] as usize;
                    self.macros[off..off + n].copy_from_slice(&f[5..5 + n]);
                }
                _ => {}
            }
            let mut ev = [0u8; 64];
            ev[..2].copy_from_slice(&[0xaa, 0xfa]);
            self.out.extend([ev, r]);
            Ok(())
        }
        fn read(&mut self, _: Duration) -> Res<Option<Frame>> {
            Ok(self.out.pop_front())
        }
    }

    #[test]
    fn off_matches_the_spec() {
        let f = fake();
        let sent = f.sent.clone();
        let l = Light { mode: 0, brightness: 4, speed: 2, direction: 1, single: true, hue: 9, sat: 9 };
        Pad::new(Box::new(f)).set_light_raw(&l.to_raw()).unwrap();
        let mut want = [0u8; 64];
        want[..6].copy_from_slice(&[0x06, 0x0b, 0x0b, 0, 0, 1]);
        assert_eq!(sent.lock().unwrap()[0], want);
    }

    #[test]
    fn key_and_color_frames() {
        let f = fake();
        let sent = f.sent.clone();
        let mut p = Pad::new(Box::new(f));
        p.set_key(17, &[48, 233, 0, 0]).unwrap();
        p.set_colors(&[(5, [1, 2, 3])].into()).unwrap();
        let s = sent.lock().unwrap();
        assert_eq!(s[0][..12], [6, 16, 7, 68, 0, 0, 0, 0, 48, 233, 0, 0]);
        let c = s.iter().find(|f| f[1] == SET_COLOR).unwrap();
        assert_eq!(c[..11], [6, 20, 3, 15, 0, 0, 0, 0, 1, 2, 3]);
    }

    #[test]
    fn snapshot_restores_everything() {
        let mut p = Pad::new(Box::new(fake()));
        p.set_macro_area(&macros::encode(&[vec![macros::Step { kind: 2, code: 4, press: true, delay: 1 }]]).unwrap()).unwrap();
        p.set_key(3, &[32, 1, 6, 0]).unwrap();
        let before = p.snapshot().unwrap();
        p.set_key(3, &[19, 0, 0, 0]).unwrap();
        p.set_colors(&[(0, [255, 0, 0])].into()).unwrap();
        p.set_macro_area(&macros::encode(&[]).unwrap()).unwrap();
        p.restore(&before).unwrap();
        assert_eq!(p.snapshot().unwrap(), before);
    }

    #[test]
    fn forbidden_commands_never_reach_the_wire() {
        let f = fake();
        let sent = f.sent.clone();
        let mut p = Pad::new(Box::new(f));
        for sub in [0x55, 0x5a, 15, 64, 251, 252] {
            assert!(p.request(sub, &[]).is_err());
        }
        assert!(p.set_key(9, &[32, 0, 4, 0]).is_err());
        assert!(sent.lock().unwrap().is_empty());
    }

    #[test]
    fn silent_or_lossy_pad_is_an_error() {
        let mut p = Pad::new(Box::new(Fake { mute: true, ..fake() }));
        assert!(p.info().is_err());
        let mut p = Pad::new(Box::new(Fake { drop_writes: true, ..fake() }));
        assert!(p.set_key(0, &[32, 0, 4, 0]).is_err());
    }
}
