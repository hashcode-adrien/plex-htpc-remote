# Plex HTPC Remote: control Plex HTPC on Windows from your phone

Hi all,

I made a phone remote for Plex HTPC on Windows. It's a self-hosted web app: you install it on the HTPC, open a page on your phone and add it to the home screen.

![Plex HTPC remote with playback controls, directional pad and volume slider](https://raw.githubusercontent.com/hashcode-adrien/plex-htpc-remote/main/docs/images/remote-landscape.png)

**What it does**

- Browse and search your movies and shows, and play or resume them on the TV
- D-pad, OK, back, home, options and info keys
- Play/pause, seek and skip, in portrait or landscape
- Volume control for Denon/Marantz receivers over the network, which helps with passthrough audio, where Windows volume does nothing
- TV power-off through a Home Assistant script (optional)
- Reports progress to your server, so resume points and "Up next" stay correct

**Good to know**

- Windows only, with Plex HTPC and Plex Media Server, ideally on the same PC
- Simple setup: download the zip from the latest release and double-click `Setup.cmd`. It finds the TV account and your Plex token, then shows a QR code for your phone
- The download isn't signed, so Windows may show a warning
- The remote has no login, so keep it on your home network and don't expose it to the Internet
- English and French, designed for iPhone first
- Free for noncommercial use, with the source on GitHub

Screenshots and install steps: https://github.com/hashcode-adrien/plex-htpc-remote

Feedback and bug reports are welcome, especially from people with other receivers or Android phones.
