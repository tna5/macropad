# Macropad

[![Build macOS](https://github.com/tna5/macropad/actions/workflows/build.yml/badge.svg)](https://github.com/tna5/macropad/actions/workflows/build.yml)

App macOS (Tauri) pour configurer le pad SDINNOVATION / SDCX **HCY-K006** (USB `0816:246f`) : 6 touches, une molette, éclairage RGB.

## Installer
Chaque build de la [CI](https://github.com/tna5/macropad/actions/workflows/build.yml) fournit un `.dmg` universel (Apple Silicon et Intel) dans sa section « Artifacts ». Il faut être connecté à GitHub pour le télécharger.

L'app n'est pas notariée par Apple : macOS la bloque au premier lancement. Pour l'autoriser : Réglages Système > Confidentialité et sécurité > « Ouvrir quand même ».

## Ce qui est stocké où
- **Dans le pad** : raccourcis, touches média et souris, macros, couleurs. Marche sans l'app et sur tout ordinateur.
- **Sur le Mac** : les actions Mac (ouvrir une app, un lien, lancer une commande dans une nouvelle fenêtre Terminal ou en arrière-plan) et les noms des macros. L'app doit tourner ; fermer la fenêtre la laisse dans la barre de menus.

Une action Mac écrit dans la touche un raccourci réservé (`⌃⌥⌘F13` à `F18`, `⌃⌥⇧⌘F13` à `F15` pour la molette) que l'app écoute.

Données : `~/Library/Application Support/io.github.tna5.macropad/`. L'état du pad est copié dans `sauvegarde-origine.json` à la première connexion, avant toute écriture.

## Développer
```sh
bun install
bun run tauri dev
bun run tauri build        # src-tauri/target/release/bundle/macos/Macropad.app
cd src-tauri
cargo test --lib
cargo run --example diag           # lecture seule, app fermée
cargo run --example write_check    # écrit puis restaure sauvegardes/etat-origine.json
```

## Protocole
Voir `src-tauri/src/protocol.rs` et [sdcx-keypad](https://github.com/parsaj-dev/sdcx-keypad) (`THIRD_PARTY.md`). La mise à jour du firmware et le reset usine sont volontairement absents.

Observé sur le firmware 106 :
- la lecture de la table des touches (commande 8) répond avec le code 7 ;
- en arc-en-ciel, la teinte envoyée est ignorée.

Le configurateur officiel reste en ligne sur https://www.sdcx-tech.com (avec `www`, dans Chrome ou Edge). Ne pas l'utiliser en même temps que l'app.
