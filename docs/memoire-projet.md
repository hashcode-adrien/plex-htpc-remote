# Mémoire du projet (partagée par tous les agents)

Cette mémoire vit dans le dépôt, pas dans l'outil d'un agent : elle prime sur toute mémoire propre à Claude, Codex ou Copilot.
Faits techniques : `AGENTS.md`. Environnement : `docs/infra.local.md` (non versionné, modèle `docs/infra.example.md`). Ici : contexte, décisions, consignes de l'utilisateur.

## Contexte

- Créé le 2026-12-06. Télécommande web (PWA, iPhone) pour Plex HTPC sur le PC du salon : parcourir, lancer,
  naviguer, piloter la lecture, régler le volume (ampli Denon), éteindre la télé (Home Assistant).
- API .NET 11 (port 5180) + PWA React / Chakra UI 3. PWA en React web (pas React Native).
- Dépôt GitHub public : `https://github.com/hashcode-adrien/plex-htpc-remote` (premier commit le 2026-12-22).
- Lié à HTPC Companion (projet séparé, facultatif) : kiosque, déverrouillage, Plex HTPC lancé à la demande.

## Consignes de l'utilisateur

- **Déployer soi-même chaque correctif** (`deploy\Deploy.ps1`), ne jamais demander à l'utilisateur de lancer un script. Élévation
  sans invite : voir `docs/infra.local.md` ; écrire la sortie dans un fichier pour la relire. Même méthode pour lire
  `C:\ProgramData\PlexRemote\logs` et le profil du compte de la télé.
  L'utilisateur teste depuis son téléphone : lui faire lancer `Install.ps1` à chaque correctif est une friction inutile.
- **Scripts `.ps1` contenant des accents : UTF-8 avec BOM** (PowerShell 5.1, SSH Termius : sans BOM les accents deviennent « Ã© »).
  L'outil Write crée de l'UTF-8 sans BOM : ajouter le BOM après écriture (`[IO.File]::WriteAllText(p, texte, New-Object Text.UTF8Encoding($true))`).
- **Pas de commit ni de push sans demande explicite.**
- **Ne jamais modifier la configuration réseau / Wi-Fi** du PC HTPC (seul le plan d'alimentation Wi-Fi « performances max » est autorisé).
- Réponses courtes, code en C# / PowerShell par défaut.
- Secrets (jetons Plex, Home Assistant) : jamais dans le dépôt ni dans un fichier de mémoire.
- **Dépôt public** : données de la maison (IP, comptes, nom de la machine, chemins de profils, réglages de sécurité) seulement
  dans `docs/infra.local.md` (ignoré par git), jamais dans un fichier versionné.

## Décisions

- 2026-12-06 : pas de System Bridge pour les touches ; l'application envoie elle-même les touches (`SendInput`) dans la session du compte de la télé.
- 2026-12-06 : pas de service Windows (session 0 sans bureau) ; tâche planifiée à l'ouverture de session du compte de la télé.
- 2026-12-06 : l'application déclare elle-même la progression au serveur Plex (Plex HTPC ne le fait pas pour `playMedia`).
- 2026-12-06/07 : étiquettes techniques (saison, résolution, codec, son, Dolby), bouton Éteindre (script HA `eteindre_la_tv`),
  cartes « Reprendre » pleine largeur.
- 2026-12-11 : curseur de volume fluide (aucun retour en arrière), valeur affichée pendant le glissement ; écran Réglages avec bornes
  min / max du volume, par défaut 20 et 60 (l'utilisateur a écrit « 20 et 60 % » : interprété comme la valeur affichée par
  l'ampli, même échelle que le curseur), enregistrées sur le serveur et appliquées côté serveur.
- 2026-12-17 : **toute la configuration se fait dans l'écran Réglages de Plex Remote** (port 5180) : volume, mot de passe du
  déverrouillage, configuration de HTPC Companion. Protégé par un **code PIN** (choix de l'utilisateur ; la télécommande reste
  libre d'accès). HTPC Companion n'utilise plus PulseUnlock : son propre fournisseur d'identification (C#, .NET Framework 4.8),
  réécrit sans code PulseUnlock (GPL-3.0, HTPC Companion est sous PolyForm Noncommercial 1.0.0 depuis le 2026-12-25, comme Plex Remote).
- 2026-12-17 : préparation d'un dépôt GitHub public. Licence **PolyForm Noncommercial 1.0.0** (choix de l'utilisateur : réutilisation
  libre pour des projets non commerciaux, usage commercial seulement avec son accord). README en anglais (interface et docs
  internes restent en français). Valeurs de la maison sorties des fichiers versionnés vers `docs/infra.local.md`. Adresse de
  l'ampli : `Install.ps1 -DenonHost` (plus dans `appsettings.json`) ; compte de la télé : `-User`, repris de la tâche existante.

- 2026-12-24 : publication dans `hashcode-adrien/plex-htpc-remote` (historique recréé : ne jamais y
  pousser les branches de l'ancien dépôt privé, voir `docs/infra.local.md`). Interface aussi en anglais, selon la langue du téléphone.
- 2026-12-25 : installation simplifiée (demande de l'utilisateur) : archive prête à l'emploi et `Setup.cmd` ; reste à déplacer les réglages
  Denon et Home Assistant dans l'écran Réglages.

## Pièges rencontrés

- Une exception non gérée dans un `BackgroundService` arrête tout l'hôte (plantage constaté après un corps XML vide du lecteur).
- `/:/timeline` vers un `duration` aberrant fait marquer l'épisode « vu » par le serveur ; `/:/scrobble` en plus = viewCount 2.
- Plex ignore les positions de reprise très courtes.
- 2026-12-08, **pas de son** : film en pause le matin, ampli Denon en veille → sortie HDMI disparue, mpv « Could not open/initialize
  audio device -> no sound » et piste audio désactivée jusqu'au prochain chargement ; rallumer l'ampli ne la rétablit pas (Plex HTPC
  resélectionne bien le DENON). Correctif : `Plex/AudioWatch.cs` compare les sorties audio actives de Windows (registre MMDevices)
  depuis le chargement du média ; « Lecture » après un changement = stop + playMedia à la même position. Diagnostic : journal Plex HTPC
  (`ao/wasapi`, `audio=eof`). Le blocage d'endpoint par HTPC Companion (`plex.ini`) ne couvre que le lancement de Plex HTPC.
