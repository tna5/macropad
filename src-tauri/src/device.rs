//! Un seul thread possède le pad : il exécute les demandes une par une et
//! surveille le branchement entre deux.

use crate::{
    config,
    protocol::Pad,
    transport::{Hid, Res, find},
};
use hidapi::HidApi;
use std::{
    path::PathBuf,
    sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter};

const POLL: Duration = Duration::from_millis(1500);
const ABSENT: &str = "Pad non détecté. Branche-le avec un câble USB de données.";

type Job = Box<dyn FnOnce(&mut Worker) + Send>;

pub struct Device(Sender<Job>);

struct Worker {
    app: AppHandle,
    dir: PathBuf,
    api: HidApi,
    pad: Option<Pad>,
    error: String,
}

impl Device {
    pub fn start(app: AppHandle, dir: PathBuf) -> Self {
        let (tx, rx) = channel::<Job>();
        std::thread::spawn(move || match HidApi::new() {
            Ok(api) => Worker { app, dir, api, pad: None, error: ABSENT.into() }.run(rx),
            Err(e) => eprintln!("HID indisponible : {e}"),
        });
        Device(tx)
    }

    /// Exécute `f` sur le pad et attend le résultat.
    pub fn with<T: Send + 'static>(
        &self,
        f: impl FnOnce(&mut Pad) -> Res<T> + Send + 'static,
    ) -> Res<T> {
        let (tx, rx) = channel();
        let gone = "Le service USB s'est arrêté. Relance l'app.";
        self.0
            .send(Box::new(move |w| {
                if w.pad.is_none() {
                    w.tick();
                }
                let r = match w.pad.as_mut() {
                    Some(p) => f(p),
                    None => Err(w.error.clone()),
                };
                let _ = tx.send(r);
            }))
            .map_err(|_| gone)?;
        rx.recv().map_err(|_| gone.to_string())?
    }
}

impl Worker {
    fn run(mut self, rx: Receiver<Job>) {
        self.tick();
        let mut last = Instant::now();
        loop {
            match rx.recv_timeout(POLL.saturating_sub(last.elapsed())) {
                Ok(job) => job(&mut self),
                Err(RecvTimeoutError::Timeout) => {
                    self.tick();
                    last = Instant::now();
                }
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
    }

    fn tick(&mut self) {
        let path = find(&mut self.api).ok().flatten();
        let lost = match (self.pad.as_mut(), &path) {
            (Some(_), None) => true,
            (Some(pad), Some(_)) => match pad.poll_light_event() {
                Ok(true) => {
                    let _ = self.app.emit("pad-light", ());
                    false
                }
                Ok(false) => false,
                Err(_) => true,
            },
            _ => false,
        };
        if lost {
            self.pad = None;
            self.error = ABSENT.into();
            let _ = self.app.emit("pad-connection", ());
        }
        if self.pad.is_some() {
            return;
        }
        let error = match path {
            None => ABSENT.to_string(),
            Some(p) => match self.connect(&p) {
                Ok(pad) => {
                    self.pad = Some(pad);
                    String::new()
                }
                Err(e) => e,
            },
        };
        if error != self.error {
            self.error = error;
            let _ = self.app.emit("pad-connection", ());
        }
    }

    /// Aucune écriture n'est possible tant que l'état d'origine n'est pas sauvegardé.
    fn connect(&mut self, path: &std::ffi::CStr) -> Res<Pad> {
        let mut pad = Pad::new(Box::new(Hid::open(&self.api, path)?));
        let file = self.dir.join(config::ORIGINAL);
        if !file.exists() {
            let backup = config::Backup { pad: pad.snapshot()?, config: Default::default() };
            config::write(&file, &backup)?;
        }
        Ok(pad)
    }
}
