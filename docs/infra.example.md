# Environnement (modèle)

Copier en `docs/infra.local.md` (ignoré par git) et remplir avec les valeurs de la maison. Les agents lisent ce fichier local
quand il existe ; il ne doit contenir aucun secret (jetons, mots de passe).

## Machine

- PC HTPC : nom `<pc>`, IP `<ip>`, Windows 11. Plex Media Server et Plex HTPC y tournent.
- Comptes : compte de développement / administration `<admin>` et compte de la session affichée à l'écran `<tv-user>`
  (profil `C:\Users\<profil>`). Plex HTPC, PMS et Plex Remote tournent dans la session `<tv-user>`.
- Chaîne vidéo / audio : PC → HDMI → ampli Denon → TV. En passthrough (sortie exclusive), Windows et Plex HTPC n'ont aucune
  action sur le volume, d'où le pilotage direct de l'ampli.

## Ampli Denon

- `<ip-denon>`, Telnet port 23 (`MV?`, `MV40`, `MU?`, `MUON/OFF`). Peu de sessions Telnet acceptées : une connexion par échange.

## Home Assistant

- `http://homeassistant.local:8123`. Script appelé par le bouton Éteindre : `script.eteindre_la_tv` (`HomeAssistant:PowerOffScript`).
- Jeton : variable d'environnement utilisateur `HA_TOKEN` ; `Install.ps1` la copie dans `%ProgramData%\PlexRemote\secrets.json`.

## Chemins utiles

- Application installée : `C:\Program Files\PlexRemote` ; données et journal : `C:\ProgramData\PlexRemote` (lisibles en élevé seulement).
- Journaux Plex HTPC / PMS : `C:\Users\<profil>\AppData\Local\{Plex HTPC,Plex Media Server}\…\Logs`.
- HTPC Companion (facultatif) : `C:\ProgramData\HtpcCompanion`.
