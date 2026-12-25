//! Canal brut de 64 octets vers l'interface de configuration du pad.

use hidapi::{HidApi, HidDevice};
use std::time::{Duration, Instant};

pub type Res<T> = Result<T, String>;

pub const REPORT: usize = 64;
pub type Frame = [u8; REPORT];

/// HCY-K006 : le seul modèle dont la disposition est connue de cette app.
pub const VID: u16 = 0x0816;
pub const PID: u16 = 0x246f;
const USAGE_PAGE: u16 = 0xff00;
const USAGE: u16 = 0x02;

pub trait Transport: Send {
    fn write(&mut self, frame: &Frame) -> Res<()>;
    /// `None` si rien n'est arrivé avant la fin du délai.
    fn read(&mut self, timeout: Duration) -> Res<Option<Frame>>;
}

pub struct Hid(HidDevice);

/// Cherche l'interface par usage, et non par numéro : les interfaces clavier
/// partagent le même VID:PID et ne doivent jamais être ouvertes.
pub fn find(api: &mut HidApi) -> Res<Option<std::ffi::CString>> {
    api.refresh_devices().map_err(|e| e.to_string())?;
    Ok(api
        .device_list()
        .find(|d| {
            d.vendor_id() == VID
                && d.product_id() == PID
                && d.usage_page() == USAGE_PAGE
                && d.usage() == USAGE
        })
        .map(|d| d.path().to_owned()))
}

impl Hid {
    pub fn open(api: &HidApi, path: &std::ffi::CStr) -> Res<Self> {
        api.open_path(path)
            .map(Hid)
            .map_err(|e| format!("Impossible d'ouvrir le pad : {e}"))
    }
}

impl Transport for Hid {
    fn write(&mut self, frame: &Frame) -> Res<()> {
        // hidapi attend l'identifiant de rapport (0) devant les données.
        let mut buf = [0u8; REPORT + 1];
        buf[1..].copy_from_slice(frame);
        self.0
            .write(&buf)
            .map(|_| ())
            .map_err(|e| format!("Écriture USB impossible : {e}"))
    }

    fn read(&mut self, timeout: Duration) -> Res<Option<Frame>> {
        let mut buf = [0u8; REPORT];
        let n = self
            .0
            .read_timeout(&mut buf, timeout.as_millis() as i32)
            .map_err(|e| format!("Lecture USB impossible : {e}"))?;
        Ok((n > 0).then_some(buf))
    }
}

/// Trame spontanée envoyée quand la lumière change depuis le pad lui-même.
pub fn is_light_event(f: &Frame) -> bool {
    f[0] == 0xaa && f[1] == 0xfa
}

/// Le firmware 106 répond à la lecture de la table des touches (8) avec le code 7.
fn reply_code(sub: u8) -> u8 {
    if sub == 8 { 7 } else { sub }
}

/// Envoie une trame et attend *sa* réponse (`AA <commande>`), en ignorant le reste.
pub fn exchange(t: &mut dyn Transport, frame: &Frame, timeout: Duration) -> Res<Frame> {
    while t.read(Duration::ZERO)?.is_some() {}
    t.write(frame)?;
    let end = Instant::now() + timeout;
    loop {
        let left = end.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err("Le pad ne répond pas. Débranche-le puis rebranche-le.".into());
        }
        if let Some(r) = t.read(left)?
            && r[0] == 0xaa
            && r[1] == reply_code(frame[1])
        {
            return Ok(r);
        }
    }
}
