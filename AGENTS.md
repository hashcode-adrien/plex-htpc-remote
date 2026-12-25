# Plex Remote

Télécommande web (PWA, téléphone) pour **Plex HTPC** sur le PC du salon (HTPC) : parcourir films et séries, lancer un média sur la TV,
naviguer dans l'interface (croix directionnelle, OK, retour), piloter la lecture (pause, avance, position).
Mémoire partagée des agents (Claude, Codex, Copilot…) : ce fichier et `docs/` priment sur toute mémoire propre à un agent.
À lire en premier : `docs/memoire-projet.md` (consignes de l'utilisateur, décisions, pièges), `docs/infra.local.md` (machine, Denon, Home Assistant ; non versionné, modèle `docs/infra.example.md`).
Toute nouvelle consigne ou décision durable s'écrit dans ces fichiers (jamais dans la mémoire d'un agent), sans secret.
**Dépôt public** : aucune donnée de la maison (IP, noms de comptes ou de machine, chemins de profils, réglages de sécurité)
dans les fichiers versionnés ; elles vont dans `docs/infra.local.md` (ignoré par git).

## Arborescence

```
backend/                       # .NET 11, Directory.Build.props (warnings = erreurs, analyse latest-recommended), CPM
  src/PlexRemote.Api/          # API minimale + fichiers de la PWA (wwwroot, généré par le build web, ignoré par git)
    Plex/PlexClient.cs         # accès au serveur Plex et commandes Companion
    Plex/PlexModels.cs         # JSON du serveur Plex (champs utiles seulement)
    Texts.cs                   # messages de l'API en français ou en anglais (Accept-Language)
    Contracts.cs               # objets renvoyés à la PWA (ItemDto…)
    Keyboard/KeyboardSender.cs # touches clavier à Plex HTPC (SendInput, session de l'écran)
    FileLogger.cs              # journal fichier (version installée, sans console)
    Program.cs                 # routes /api/*
Setup.cmd, Setup.ps1           # installation guidée (double-clic) : détection, questions, HTPC Companion, QR code ; appelle deploy/Install.ps1
deploy/                        # Publish.ps1 (build), Install.ps1 (admin : installation et tâche planifiée), QrCode.ps1
web/                           # React 19, Vite, TypeScript strict, Chakra UI 3, TanStack Query, React Router, Phosphor
```

## Fonctionnement de Plex HTPC (vérifié le 2026-12-06, Plex HTPC 1.71.1, PMS sur le même PC)

- Plex HTPC **n'ouvre aucun port** : pas de serveur Companion local sur le port 32433 (contrairement à l'ancien Plex Media Player).
  Il s'annonce au serveur Plex (`GET /clients` : produit « Plex HTPC for Windows », capacités
  `timeline,playback,navigation,playqueues,provider-playback`).
- Commandes : `GET http://127.0.0.1:32400/player/...` sur le **serveur**, avec `X-Plex-Target-Client-Identifier` = identifiant
  du lecteur (`/clients`) ; le serveur relaie. `commandID` incrémental.
- **Commandes sans réponse (« Plex HTPC n'a pas répondu », avant : « Erreur inattendue »)** — diagnostiqué le 2026-12-06 :
  le serveur Plex renumérote les commandes qu'il transmet à Plex HTPC (`/player/proxy/poll`) ; Plex HTPC garde le plus
  grand numéro vu (`_commandID = max(…)`, web-client `sendCommandResponse`) et répond avec lui (`POST /player/proxy/response?commandID=N`).
  Si le compteur du serveur est repassé sous celui du lecteur (ex. N=359 retenu, serveur redémarré), le serveur rejette la
  réponse (journal PMS : « There is no response for the given command ID 359 », HTTP 400) et la commande expire
  (20 s). Plex HTPC exécute pourtant la commande : l'application attend 3 s puis la tient pour transmise, sans erreur
  (avant le 2026-12-08 : message « Plex HTPC n'a pas répondu » quelques secondes après chaque action). Ça concerne **toutes** les commandes relayées (flèches, seekTo…), pas
  seulement un type. Rien à corriger dans l'application : le compteur du serveur rattrape celui du lecteur au bout d'autant de
  commandes, ou après un redémarrage de Plex HTPC (remet son compteur à 0). Le `commandID` envoyé par l'application
  n'a aucune influence (testé : 100, 400, 5000, 293653449 → même réponse 359).
- **État de lecture** : `GET /player/timeline/poll?wait=0&commandID=…` relayé (en-têtes `X-Plex-Device-Name`, `-Platform`,
  `-Product` **obligatoires**, sinon 400 sans corps) renvoie du XML : `<Timeline type="video" state="playing|paused|buffering|stopped"
  time duration ratingKey key …>` ; c'est la source de `GET /api/player`, la fiche vient de `/library/metadata/{ratingKey}`.
  `GET /status/sessions` ne convient PAS : Plex HTPC ne déclare au serveur (`/:/timeline`) que les médias lancés depuis sa
  propre interface ; un média lancé par `playMedia` (la télécommande) n'y apparaît jamais (corrigé le 2026-12-06, « rien en
  cours » alors qu'un film passait). `/status/sessions` reste un secours si le poll est refusé.
- Lancer un média : `POST /playQueues?type=video&uri=server://{serveur}/com.plexapp.plugins.library/library/metadata/{id}&continuous=1`
  puis `player/playback/playMedia` (`key`, `offset`, `machineIdentifier` du serveur, `address`/`port`/`protocol` de `Plex:BaseUrl`,
  `token`, `containerKey=/playQueues/{id}?own=1&window=200`). `Plex:BaseUrl` doit donc être joignable **depuis le lecteur**
  (127.0.0.1 convient : HTPC et serveur sur le même PC).
- **Commandes Companion acceptées par Plex HTPC** (web-client, `PlexCompanion._handleCommand`) : navigation `select`, `back`,
  `moveUp|Down|Left|Right` seulement (touches simulées) ; `home`, `contextMenu`, `toggleOSD` : aucun gestionnaire, rien ne
  se passe. Lecture : `playMedia`, `play`, `pause`, `stop`, `skipNext|Previous`, `stepBack|Forward`, `seekTo`, `setStreams`,
  `setParameters`, `skipTo`, `skipAd`, `refreshPlayQueue`.
- Accueil, Options, Infos (et Retour) : raccourcis clavier de Plex HTPC (`inputmaps/keyboard.json` : B retour, H accueil,
  M menu, I infos, A/L audio/sous-titres) envoyés par l'application elle-même (`Keyboard/KeyboardSender.cs`, `SendInput`).
  Windows ne livre une touche simulée qu'au bureau de la session du processus : l'application doit tourner **dans la
  session affichée à l'écran** (compte de la télé). `KeyboardSender.Available` = session du processus == session console
  (`WTSGetActiveConsoleSessionId`) ; sinon boutons masqués (`GET /api/player/capabilities`) et Retour par Companion.
  Refus explicites (409) : Plex HTPC pas au premier plan (le mode kiosque de HTPC Companion l'y garde), session verrouillée.
  System Bridge n'est plus utilisé (choix du 2026-12-06).
- **Volume = celui de l'ampli Denon**, pas celui de Plex HTPC ni de Windows : en passthrough (sortie exclusive, bitstream)
  ces deux-là n'ont aucune action sur le son. `Denon/DenonClient.cs` : Telnet port 23 (`Denon:Host` vide dans `appsettings.json` :
  `Install.ps1 -DenonHost` l'écrit dans `secrets.json`, sinon repris de `Output.Host` dans la config de HTPC Companion ; vide : pas de volume) ; `MV?` → `MV39` (`MV395` = 39,5), `MVMAX 98` ; `MV40` règle ;
  `MU?` / `MUON` / `MUOFF` pour la sourdine ; une connexion par échange, lecture jusqu'à la réponse attendue (sinon silence de
  350 ms) : ≈ 100 ms par réglage. L'ampli ne répond rien à `MV40` si le niveau est déjà 40 : `MV40\rMV?\r` (sinon 3 s d'attente).
  Routes `GET/POST /api/volume`, `POST /api/volume/mute` ; curseur vertical toujours affiché dans `RemotePage` (relevé toutes les 4 s).
  Échelle absolue 0–98 (80 = 0 dB), plafonnée au maximum de l'ampli. Curseur (2026-12-11) : valeur voulue affichée jusqu'à
  confirmation par l'ampli (sinon un relevé ancien ramenait le curseur en arrière), un seul envoi à la fois avec la dernière
  valeur voulue, bulle de valeur pendant le glissement.
- **Réglages** (`/settings`, roue dentée sous le curseur de volume) : bornes du curseur (défaut 20–60, échelle de l'ampli),
  partagées par tous les téléphones : `GET /api/settings` (libre), `PUT /api/admin/settings`, `SettingsStore.cs` →
  `%ProgramData%\PlexRemote\settings.json`. `POST /api/volume` applique aussi ces bornes côté serveur.
  **Écran unique de configuration** (2026-12-17) : protégé par un code PIN (`Admin/AdminAuth.cs`, `admin.json` : PIN haché
  PBKDF2, sessions = cookie HttpOnly `pr_admin` 30 jours dont seul le hachage est gardé, attente croissante après 5 échecs).
  `/api/admin/status|pin|login|logout` libres ; tout le reste de `/api/admin` exige la session. Il contient aussi le mot de
  passe du déverrouillage et toute la configuration de **HTPC Companion** : relais (`HtpcCompanion/HtpcCompanionClient.cs`)
  vers l'API d'administration de son service HtpcUnlock (SYSTEM, `http://127.0.0.1:5098/admin/*`, boucle locale seulement,
  clé `AdminApiKey` distincte de celle de Home Assistant, copiée par `Install.ps1` dans `secrets.json` → `HtpcCompanion:AdminKey` :
  installer HTPC Companion **avant** Plex Remote). HTPC Companion écrit `config.json` puis applique les parties modifiées
  (`Install.ps1 -Only …`, copie installée dans `%ProgramFiles%\HtpcCompanion\setup`) ; l'écran suit `GET /admin/htpc/apply`.
  Formulaire généré depuis le JSON (`components/ConfigEditor.tsx`, libellés français par chemin) : ajouter ou retirer une
  application du kiosque n'est pas encore possible.
- **Éteindre la télé** : `POST /api/tv/power-off` → Home Assistant `POST /api/services/script/eteindre_la_tv` (script « Éteindre la TV » :
  Bravia + ampli Denon). `HomeAssistant/HomeAssistantClient.cs` ; `HomeAssistant:BaseUrl` / `PowerOffScript` dans `appsettings.json`,
  `HomeAssistant:Token` dans `secrets.json` (écrit par `Install.ps1` depuis `-HaToken`, sinon variable utilisateur `HA_TOKEN`, sinon valeur
  déjà installée). `GET /api/tv/capabilities` : bouton affiché si jeton présent ; deux appuis (armer 3 s, confirmer) dans `SecondaryKeys`.
- JSON Plex : `OnDeck.Metadata` (avec `includeOnDeck=1`) est un **objet**, pas une liste. `/library/onDeck` fonctionne
  (« Reprendre »). `/hubs/search` : hubs `movie`, `show`, `episode` retenus.
- **Progression déclarée par l'application** (`Plex/ProgressReporter.cs`, service d'arrière-plan, toutes les 5 s) : Plex HTPC ne
  déclare pas au serveur un média lancé par `playMedia`, donc position de reprise et « À suivre » restaient figés sur le premier
  épisode lancé (constaté le 2026-12-06). Le service relaie la timeline Companion vers `GET /:/timeline` (ratingKey, key, state,
  time, duration) ; le serveur marque lui-même « vu » à 90 % : **ne pas appeler `/:/scrobble`** (double comptage, viewCount 2 constaté).
  PMS ignore les positions très courtes (quelques dizaines de secondes). Une exception non gérée dans un `BackgroundService`
  arrête tout l'hôte : le corps du `catch` est volontairement large. PWA : `App.tsx` invalide `item`/`children`/`continue` au
  changement de média (et 7 s après).
- Images : `/photo/:/transcode` relayé par `GET /api/image?path=/library/...` (chemins `/library/` seulement). Le jeton Plex
  ne quitte jamais l'API.

## Configuration

- Jeton Plex : version installée `%ProgramData%\PlexRemote\secrets.json` (`{"Plex":{"Token":…}}`, écrit par `Install.ps1`,
  ACL administrateurs + SYSTEM + compte de la télé) ; développement `dotnet user-secrets set Plex:Token <jeton> --id plex-remote` ; ou
  variable `Plex__Token`. Jeton du compte serveur : registre `HKCU\Software\Plex, Inc.\Plex Media Server\PlexOnlineToken`.
  Jamais dans le dépôt.
- `appsettings.json` : `Urls` `http://*:5180` (IPv4 et IPv6 : Chrome résout `localhost` en `::1`), `Plex:BaseUrl`,
  `Plex:PlayerProduct` (« Plex HTPC »), `Plex:PlayerId` (vide : premier lecteur dont le produit correspond).
- Aucune authentification : API ouverte au réseau local de la maison. Ne pas exposer sur Internet.

## Règles

- Interface en français et en anglais, selon la langue du téléphone (français, sinon anglais ; pas de réglage) : tout texte affiché
  passe par `t("français", "anglais")` (`web/src/i18n.ts`), tout message d'erreur de l'API par `Texts.T(…)` ; journal en français.
  Images du README (`docs/images/`) : application réelle avec titres et affiches inventés, jamais la bibliothèque de la maison.
- Thème sombre unique (accent ambre Plex `brand.500` `#E5A00D`), mobile d'abord (iPhone, `viewport-fit=cover`,
  marges `env(safe-area-inset-*)`), icônes Phosphor uniquement. Couleurs par jetons du thème (`theme.ts`), jamais en dur dans les écrans.
- Télécommande (`RemotePage`) : **un seul écran, jamais de défilement**, portrait comme paysage. Zone fixe entre le haut
  (`safe-area-inset-top`) et la barre d'onglets (`tabBarHeight`, 44 px sans libellés en paysage peu haut) ; croix
  directionnelle en unités de conteneur (`min(100cqw, 100cqh, 340px)`) qui prend l'espace restant ; paysage : lecture et
  touches à gauche, croix à droite ; `dense` (paysage ou hauteur ≤ 720 px) resserre la carte et les touches. Points de
  rupture dans `viewport.ts`.
- Retour sur la page (iPhone sorti de veille) : Safari rejette les requêtes en cours (« Load failed ») avant le retour du
  Wi-Fi. `send` (`api.ts`) retente les GET (3 essais), jamais les commandes (rejouées sur la TV) ; TanStack Query retente
  avec attente croissante ; une erreur ne s'affiche que s'il n'y a aucune donnée (`isError && !data`). Message réseau :
  `NETWORK_ERROR`, jamais le texte brut du navigateur.
- Relevés périodiques (`/player`, `/volume`) : `request(…, polling=true)` : un seul essai, abandonné au bout de 4 s
  (`AbortSignal.timeout`) ; sans cela, une requête suspendue par iOS (Wi-Fi endormi) ne finit jamais, l'actualisation
  automatique n'en relance pas d'autre et l'écran paraît figé alors que les erreurs sont masquées quand des données sont
  affichées. `isRefetchError` → « Connexion perdue, nouvelle tentative… » sur la télécommande. Le journal de l'application
  note chaque changement d'état ou de média (« Lecture : playing, média 2332 ») : première chose à lire si l'écran ne suit pas
  un enchaînement automatique (épisode suivant, saut d'intro). Vérifié en simulation (Edge + CDP, réponses scénarisées) : l'écran suit
  un saut de position et un changement d'épisode en moins de 2 s ; le serveur aussi (API sur le bon épisode après l'enchaînement).
- État d'écran dans l'URL (`?tri=`, `?nonvus=1`, `?saison=`, `?q=`).
- Les routes de navigation et de lecture sont des listes blanches (`navigation`, `playback` dans `Program.cs`).

## Commandes

```
cd web; npm install; npm run build         # build → backend/src/PlexRemote.Api/wwwroot
cd web; npm run dev                        # http://localhost:5173, /api → localhost:5180
cd backend; dotnet build; dotnet run --project src/PlexRemote.Api   # http://<pc>:5180
```

## Déploiement (PC HTPC)

Une seule application sans fenêtre (`PlexRemote.exe`, WinExe en Release) : serveur HTTP, PWA, API, touches clavier.
**Pas de service Windows** : un service tourne en session 0, sans bureau, et ne peut pas envoyer de touches. Lancée par la
tâche planifiée `PlexRemote` à l'ouverture de session du compte de la télé (`Install.ps1 -User`, repris ensuite de la tâche ; Interactive, non élevée, relancée en cas d'échec).
Racine de contenu = dossier de l'exécutable (la tâche démarre dans System32).

```
deploy\Publish.ps1                         # sans admin : PWA + dotnet publish → publish\
deploy\Install.ps1                         # admin : arrêt, copie → %ProgramFiles%\PlexRemote, secrets.json, pare-feu, tâche, démarrage
deploy\Install.ps1 -Uninstall              # admin
```

**Après chaque correctif : `deploy\Deploy.ps1`** (publication + `Install.ps1` relancé en administrateur, vérification que
l'application répond). Élévation sans intervention de l'utilisateur : voir `docs/infra.local.md`. Journal de l'installation :
`deploy\last-install.log`. Le journal et les données de l'application (`C:\ProgramData\PlexRemote`) ne sont lisibles qu'en
élevé : même méthode (script `.ps1` lancé par `Start-Process pwsh -Verb RunAs -Wait`, sortie dans un fichier). Les journaux
de Plex HTPC et du serveur Plex sont dans le profil du compte de la télé : `C:\Users\<profil>\AppData\Local\{Plex HTPC,Plex Media Server}\…\Logs`.

Journal : `%ProgramData%\PlexRemote\logs\plex-remote.log`. L'instance installée occupe le port 5180 : en développement,
`dotnet run --urls http://*:5181` et adapter le proxy de Vite. Scripts `.ps1` en UTF-8 avec BOM (PowerShell 5.1).

## Versions publiées (GitHub)

`.github/workflows/release.yml` : un tag `v<version>` (identique à `<Version>` de `PlexRemote.Api.csproj`) construit
`deploy\Publish.ps1 -Package` et publie `plex-remote-<version>.zip` (runtime .NET inclus, `Setup.cmd`, `deploy\` + `publish\`).
`Setup.ps1` : doit rester compatible PowerShell 5.1 ; `-CheckOnly` = détection sans rien installer (à lancer en élevé pour tester).
Jeton Plex lu dans le registre des comptes connectés (HKEY_USERS) et essayé sur le serveur avant usage, jamais affiché.
Piège : les variables PowerShell ignorent la casse (`$port` écrasait `$Port` dans `Install.ps1` : pare-feu ouvert sur 5098 au lieu
de 5180 quand HTPC Companion était installé, corrigé le 2026-12-25).

## À faire

- Lancer Plex HTPC à distance s'il est fermé (scripts HA `voir_un_film` / HTPC Companion).
- Pistes audio / sous-titres (`player/playback/setStreams`).
