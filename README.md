# Plex Remote

A phone remote for **Plex HTPC** on Windows, installed as a web app (PWA) on the phone's home screen. Browse movies and shows,
start them on the TV, move around the Plex HTPC interface, control playback, set the AV receiver volume and turn the TV off.

The interface is in French.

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
- To build: [.NET 11 SDK](https://dotnet.microsoft.com/) and Node.js 22+.
- Optional:
  - a Denon or Marantz receiver with network control (Telnet);
  - Home Assistant with a script that turns the TV off.

## Install

From an administrator PowerShell on the HTPC:

```powershell
# Plex token (never committed): user secret, or -PlexToken
dotnet user-secrets set Plex:Token <token> --id plex-remote

deploy\Publish.ps1                                   # builds the PWA and the API into publish\
deploy\Install.ps1 -User <tv-account> -DenonHost <receiver-ip> [-HaToken <token>]
```

`Install.ps1` does the following:

- copies the app to `%ProgramFiles%\PlexRemote`;
- writes the secrets to `%ProgramData%\PlexRemote\secrets.json`, readable only by administrators, SYSTEM and the TV account;
- opens TCP port 5180 on private networks;
- registers the `PlexRemote` scheduled task that starts the app when the TV account logs on.

On later runs the account, receiver and tokens are kept, so `deploy\Deploy.ps1` alone rebuilds, reinstalls and checks the
app. To uninstall: `deploy\Install.ps1 -Uninstall`.

On the phone, open `http://<pc-name>:5180` and add it to the home screen.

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

HTPC Companion is a separate project: kiosk mode, unlocking the session from Home Assistant, and starting Plex HTPC on demand.
When it is installed before Plex Remote, the Settings screen also edits its configuration through its local admin API.
Without it, that part of the screen reports the service as unavailable; everything else works.

## Development

```powershell
cd web; npm install; npm run dev                                       # http://localhost:5173, /api proxied to :5180
cd backend; dotnet run --project src/PlexRemote.Api --urls http://*:5181   # when the installed copy already uses 5180
```

Notes on Plex HTPC's internal behaviour and the project's conventions are in [AGENTS.md](AGENTS.md), in French.

## Security

The remote has no authentication: anyone on the home network can control playback. Only the Settings screen needs a PIN.
**Do not expose port 5180 to the Internet.** The Plex and Home Assistant tokens never leave the server.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). You may use, modify and share it for any **noncommercial** purpose. Commercial use
requires the author's permission: open an issue to ask.

Plex is a trademark of Plex, Inc. This project is not affiliated with or endorsed by Plex, Denon or Home Assistant.
