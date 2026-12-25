//! Actions exécutées par le Mac quand une touche envoie son raccourci réservé.

use crate::transport::Res;
use serde::{Deserialize, Serialize};
use std::process::{Command, Stdio};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "lowercase")]
pub enum Action {
    /// Chemin d'une application.
    App(String),
    /// URL, fichier ou dossier.
    Open(String),
    Shell(String),
}

impl Action {
    pub fn validate(&self) -> Res<()> {
        let (Action::App(v) | Action::Open(v) | Action::Shell(v)) = self;
        if v.trim().is_empty() {
            return Err("L'action est vide.".into());
        }
        Ok(())
    }

    /// Bloque jusqu'à la fin de la commande : à appeler hors du thread principal.
    pub fn run(&self) -> Res<()> {
        self.validate()?;
        let home = std::env::var("HOME").unwrap_or_default();
        let mut cmd = match self {
            Action::App(path) => {
                let mut c = Command::new("/usr/bin/open");
                c.args(["-a", path]);
                c
            }
            Action::Open(target) => {
                let target = target.trim();
                let target = match target.strip_prefix("~/") {
                    Some(rest) => format!("{home}/{rest}"),
                    None => target.to_string(),
                };
                if target.starts_with('-') {
                    return Err("Adresse ou chemin invalide.".into());
                }
                let mut c = Command::new("/usr/bin/open");
                c.arg(target);
                c
            }
            Action::Shell(line) => {
                let mut c = Command::new("/bin/zsh");
                c.args(["-lc", line]).current_dir(&home);
                c
            }
        };
        let out = cmd
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .output()
            .map_err(|e| format!("Action impossible : {e}"))?;
        if out.status.success() {
            return Ok(());
        }
        let err: String = String::from_utf8_lossy(&out.stderr).trim().chars().take(300).collect();
        Err(format!("L'action a échoué ({}). {err}", out.status))
    }
}

#[derive(Serialize)]
pub struct App {
    name: String,
    path: String,
}

pub fn list_apps() -> Vec<App> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut apps: Vec<App> = [
        "/Applications".into(),
        "/Applications/Utilities".into(),
        "/System/Applications".into(),
        "/System/Applications/Utilities".into(),
        format!("{home}/Applications"),
    ]
    .iter()
    .filter_map(|d: &String| std::fs::read_dir(d).ok())
    .flatten()
    .flatten()
    .filter_map(|e| {
        let path = e.path();
        (path.extension()? == "app").then_some(())?;
        Some(App {
            name: path.file_stem()?.to_str()?.to_string(),
            path: path.to_str()?.to_string(),
        })
    })
    .collect();
    apps.sort_by_key(|a| a.name.to_lowercase());
    apps
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_reports_success_and_failure() {
        assert!(Action::Shell("true".into()).run().is_ok());
        let e = Action::Shell("echo raté >&2; exit 3".into()).run().unwrap_err();
        assert!(e.contains("raté"), "{e}");
        assert!(Action::Open("-a Calculator".into()).run().is_err());
        assert!(Action::App(" ".into()).run().is_err());
    }
}
