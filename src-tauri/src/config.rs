use crate::{actions::Action, protocol::Snapshot, transport::Res};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{collections::BTreeMap, path::Path};

pub const CONFIG: &str = "config.json";
pub const ORIGINAL: &str = "sauvegarde-origine.json";
pub const SAVED: &str = "sauvegarde.json";

/// Ce que le pad ne sait pas stocker lui-même.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    pub actions: BTreeMap<u8, Action>,
    pub macro_names: BTreeMap<u8, String>,
}

#[derive(Serialize, Deserialize)]
pub struct Backup {
    pub pad: Snapshot,
    pub config: Config,
}

/// Écriture atomique : un arrêt brutal ne laisse jamais un fichier tronqué.
pub fn write<T: Serialize>(path: &Path, value: &T) -> Res<()> {
    let tmp = path.with_extension("tmp");
    let json = serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, json)
        .and_then(|_| std::fs::rename(&tmp, path))
        .map_err(|e| format!("Impossible d'enregistrer {} : {e}", path.display()))
}

pub fn read<T: DeserializeOwned>(path: &Path) -> Res<T> {
    let bytes = std::fs::read(path).map_err(|e| format!("{} : {e}", path.display()))?;
    serde_json::from_slice(&bytes).map_err(|e| format!("{} est illisible : {e}", path.display()))
}
