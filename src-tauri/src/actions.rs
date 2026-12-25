//! Actions exécutées par le Mac quand une touche envoie son raccourci réservé.

use crate::transport::Res;
use serde::{Deserialize, Serialize};
use std::{
    fs::OpenOptions,
    io::Write,
    os::unix::fs::OpenOptionsExt,
    path::PathBuf,
    process::{Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "lowercase")]
pub enum Action {
    /// Chemin d'une application.
    App(String),
    /// URL, fichier ou dossier.
    Open(String),
    /// Commande en arrière-plan, sans fenêtre.
    Shell(String),
    /// Commande dans une nouvelle fenêtre Terminal, qui reste ouverte ensuite.
    Terminal(String),
}

/// Script qui s'efface, lance `line` avec la configuration zsh de l'utilisateur, puis rend la main.
/// Le `trap` évite que Ctrl-C ferme la session en même temps que la commande.
fn terminal_script(line: &str) -> String {
    format!(
        "#!/bin/zsh -il\nrm -f -- \"$0\"\ntrap ':' INT\ncd ~\nclear\n{}\ntrap - INT\nexec \"${{SHELL:-/bin/zsh}}\" -il\n",
        line.trim()
    )
}

/// Passer par un fichier `.command` évite l'autorisation « Automatisation » qu'exigerait AppleScript.
fn write_terminal_script(line: &str) -> Res<PathBuf> {
    let id = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let path = std::env::temp_dir().join(format!("macropad-{id}.command"));
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o700)
        .open(&path)
        .and_then(|mut f| f.write_all(terminal_script(line).as_bytes()))
        .map_err(|e| format!("Action impossible : {e}"))?;
    Ok(path)
}

impl Action {
    pub fn validate(&self) -> Res<()> {
        let (Action::App(v) | Action::Open(v) | Action::Shell(v) | Action::Terminal(v)) = self;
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
            Action::Terminal(line) => {
                let mut c = Command::new("/usr/bin/open");
                c.args(["-a", "Terminal"]).arg(write_terminal_script(line)?);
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

    #[test]
    fn terminal_script_runs_then_gives_a_shell_and_removes_itself() {
        let path = write_terminal_script(" echo \"l'été\" && false\necho suite ").unwrap();
        let out = Command::new(&path).env("SHELL", "/bin/echo").env("TERM", "dumb").env("ZDOTDIR", "/var/empty").env_remove("TERM_PROGRAM").stdin(Stdio::null()).output().unwrap();
        let text = String::from_utf8_lossy(&out.stdout).to_string();
        assert!(text.contains("l'été\nsuite\n-il"), "{text}");
        assert!(!path.exists());
    }

    /// Ouvre une vraie fenêtre : `cargo test --lib -- --ignored`.
    #[test]
    #[ignore]
    fn terminal_window_runs_the_command() {
        let mark = std::env::temp_dir().join("macropad-test-terminal");
        let _ = std::fs::remove_file(&mark);
        Action::Terminal(format!("echo 'Test Macropad : tu peux fermer cette fenêtre.'; tty > '{}'", mark.display())).run().unwrap();
        for _ in 0..100 {
            std::thread::sleep(std::time::Duration::from_millis(100));
            if std::fs::read_to_string(&mark).is_ok_and(|t| t.starts_with("/dev/tty")) {
                return;
            }
        }
        panic!("Terminal n'a pas exécuté la commande");
    }
}
