# Plex Remote: phone remote control for Plex HTPC

Control **Plex HTPC** on a Windows home theater PC from your phone's browser. Plex Remote is a self-hosted web app (PWA):
browse your Plex movies and TV shows, play them on the TV, navigate the Plex HTPC interface, set the volume of a Denon or
Marantz receiver, and turn the TV off through Home Assistant.

![Platform: Windows](https://img.shields.io/badge/platform-Windows%2010%2F11-0078D4)
![.NET 11](https://img.shields.io/badge/.NET-11-512BD4)
![React 19](https://img.shields.io/badge/React-19-61DAFB)
[![License: PolyForm Noncommercial](https://img.shields.io/badge/license-PolyForm%20Noncommercial-E5A00D)](LICENSE)

There is no app store and no extra account: open a page on your home network and add it to the home screen. It is designed
for the iPhone first. The interface is in **English and French** and follows the phone's language.

<p align="center">
  <img src="docs/images/library.png" width="30%" alt="Movie library with posters and the Continue watching list">
  <img src="docs/images/show.png" width="30%" alt="TV show page with a Resume button, seasons and episodes">
  <img src="docs/images/remote.png" width="30%" alt="Plex HTPC remote with playback controls, directional pad and volume slider">
</p>
<p align="center">
  <img src="docs/images/remote-landscape.png" width="75%" alt="The same remote in landscape">
</p>

<sub>Screenshots of the real app with made-up titles and artwork.</sub>

[Features](#features) · [How it works](#how-it-works) · [Requirements](#requirements) · [Install](#install) ·
[Troubleshooting](#troubleshooting) · [Development](#development) · [Security](#security)

## Features

- **Library**: movies and shows, "Continue watching", search, seasons and episodes, technical badges (resolution, HDR, Dolby
  Vision, Atmos…).
- **Play on TV**: starts any item on Plex HTPC from where you left off.
- **Remote**: directional pad, OK, back, home, options and info, play and pause, seek. One screen that never scrolls, in
  portrait and landscape.
- **Volume**: slider that drives a **Denon / Marantz receiver** over Telnet. In passthrough (bitstream), neither Windows nor
  Plex HTPC can change the volume. Min and max limits are configurable.
- **Power off**: runs a Home Assistant script (TV and receiver).
- **Watch progress**: Plex HTPC does not report the position of items started remotely, so the app reports it to the server
  itself (resume points, "Up next").
- **Audio recovery**: if the receiver was asleep when playback started, Play reloads the item at the same position so the
  sound comes back.
- **Settings** screen protected by a PIN code: volume limits and, optionally, the configuration of
  [HTPC Companion](#htpc-companion-optional).

## How it works

Plex HTPC opens no port of its own. Commands go through the Plex Media Server, which relays them to the player.
Some keys (home, options, info) have no remote command, so the app simulates key presses with `SendInput`.
For those keys to reach Plex HTPC, Plex Remote must run **in the Windows session shown on the TV**. That is why it is a
windowless program started by a scheduled task when that account logs on, not a Windows service.

```
Phone (PWA) ──HTTP :5180──► PlexRemote.exe ──► Plex Media Server ──► Plex HTPC
                                 ├──► Denon receiver (Telnet :23)
                                 ├──► Home Assistant (REST)
                                 └──► HTPC Companion admin API (127.0.0.1, optional)
```

- Backend: .NET 11 minimal API (`backend/`).
- Frontend: React 19, Vite, TypeScript, Chakra UI 3, TanStack Query (`web/`).

## Requirements

- Windows 10/11 PC running **Plex HTPC** and **Plex Media Server**. The server's address must be reachable from the player;
  the default, `127.0.0.1`, works when both run on the same PC.
- Nothing else to install with a release zip. To build from source: [.NET 11 SDK](https://dotnet.microsoft.com/) and Node.js 22+.
- Optional:
  - a Denon or Marantz receiver with network control (Telnet);
  - Home Assistant with a script that turns the TV off.

## Install

On the PC connected to the TV, with Plex Media Server running:

1. Download `plex-remote-<version>.zip` from the [latest release](https://github.com/hashcode-adrien/plex-htpc-remote/releases/latest)
   and extract it.
2. Double-click **`Setup.cmd`**. If Windows shows a warning, choose "More info", then "Run anyway": the download is not signed.
3. Scan the QR code with your phone, add the page to the home screen, then open Settings (the gear icon) and choose the PIN code.

Setup finds the Windows account shown on the TV and the Plex token by itself, and asks only if it cannot. It then offers two
options: a Denon or Marantz receiver, and [HTPC Companion](#htpc-companion-optional).

To update, extract the new release and run `Setup.cmd` again: your settings are kept. `Setup.cmd -CheckOnly` shows what is
detected without installing anything. To uninstall, from an administrator PowerShell:
`powershell -ExecutionPolicy Bypass -File deploy\Install.ps1 -Uninstall`.

<details>
<summary>Install without questions, or from source</summary>

`Setup.cmd` calls `deploy\Install.ps1`, which can be run directly from an administrator PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\Install.ps1 -User <tv-account> -PlexToken <token>
```

- `-User`: Windows account whose session is shown on the TV;
- `-PlexToken`: [Plex token](https://support.plex.tv/articles/204059436-finding-an-authentication-token-x-plex-token/) of the server;
- `-DenonHost <receiver-ip>`: volume control on a Denon or Marantz receiver;
- `-HaToken <token>`: Home Assistant token for the power-off button.

From source, clone the repository and run `deploy\Publish.ps1` first. After that, `deploy\Deploy.ps1` alone rebuilds,
reinstalls and checks the app.

</details>

The installer:

- copies the app to `%ProgramFiles%\PlexRemote`;
- writes the secrets to `%ProgramData%\PlexRemote\secrets.json`, readable only by administrators, SYSTEM and the TV account;
- opens TCP port 5180 on private networks;
- registers the `PlexRemote` scheduled task that starts the app when the TV account logs on.

### Configuration

`backend/src/PlexRemote.Api/appsettings.json`:

| Key | Default | Use |
| --- | --- | --- |
| `Plex:BaseUrl` | `http://127.0.0.1:32400` | Plex Media Server |
| `Plex:PlayerProduct` / `Plex:PlayerId` | `Plex HTPC` / empty | Player to control (first match when the id is empty) |
| `Denon:Host` / `Denon:Port` | empty / `23` | Receiver; empty hides the volume slider |
| `HomeAssistant:BaseUrl` / `PowerOffScript` | `http://homeassistant.local:8123` / `script.eteindre_la_tv` | Power-off button, shown only when a token is set |
| `HtpcCompanion:BaseUrl` | `http://127.0.0.1:5098` | Optional, see below |

The secrets (`Plex:Token`, `HomeAssistant:Token`, `HtpcCompanion:AdminKey`) and the receiver address go to
`%ProgramData%\PlexRemote\secrets.json`, which overrides `appsettings.json`.

### HTPC Companion (optional)

[HTPC Companion](https://github.com/hashcode-adrien/htpc-companion) is a separate project: kiosk mode, unlocking the session from Home Assistant, and starting Plex HTPC on demand.
When it is installed before Plex Remote, the Settings screen also edits its configuration through its local admin API.
Without it, that part of the screen reports the service as unavailable; everything else works. Messages that come from HTPC
Companion itself may be in French.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Home, options and info buttons are missing | Plex Remote is not running in the session shown on the TV. Log on with the account given to `-User`. |
| Those buttons return an error | Plex HTPC is not in the foreground, or the session is locked. |
| No volume slider | No receiver address: run `Setup.cmd` again and type it. |
| No power-off button | No Home Assistant token: run `Install.ps1` again with `-HaToken`. |
| The page does not open on the phone | The firewall rule covers private networks only: check that Windows treats your network as private. |

The log is in `%ProgramData%\PlexRemote\logs\plex-remote.log` (administrator rights required).

## Development

```powershell
cd web; npm install; npm run dev                                       # http://localhost:5173, /api proxied to :5180
cd backend; dotnet run --project src/PlexRemote.Api --urls http://*:5181   # when the installed copy already uses 5180
```

Notes on Plex HTPC's internal behaviour and the project's conventions are in [AGENTS.md](AGENTS.md), in French.

## Security

The remote has no authentication: anyone on the home network can control playback. Only the Settings screen needs a PIN,
chosen the first time it is opened, so set it right after installing.
**Do not expose port 5180 to the Internet.** The Plex and Home Assistant tokens never leave the server.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). You may use, modify and share it for any **noncommercial** purpose. Commercial use
requires the author's permission: open an issue to ask.

Plex is a trademark of Plex, Inc. This project is not affiliated with or endorsed by Plex, Denon or Home Assistant.
