# Strike Zone

A fast, colorful **bowling and mini-golf** game for Android phones, tablets and TVs. 3D lanes and golf courses rendered
with three.js inside a lightweight WebView wrapper, plus a same-Wi-Fi party mode for 2 to 5 phones.

Built from the v29 sources (versionName 29, versionCode 31).

## Screenshots

| Title | Game modes |
|---|---|
| ![Title](docs/screenshots/title.jpg) | ![Modes](docs/screenshots/modes.jpg) |

![Bowling on the Space lane](docs/screenshots/bowling-space-lane.jpg)

Captured from the real game assets rendered in headless Chrome at 1280x720 (software WebGL), with the Space lane theme.

## Features
- **Bowling**: classic 10-frame scoring, strikes and spares, curve and spin, many lane themes (space, candy, castle, dino island, wild west, ...).
- **Mini Golf Bowling**: roll your ball around 18 holes with windmills, loops and jumps; tap-to-aim target marker, aim nudges, wide/close camera and a power bar.
- **Pin Dodge**, **Pin Slicer**, **Gem Hunt**, **100 Pins**, **Obstacles** side modes.
- **Party mode**: 2 to 5 phones on the same Wi-Fi or hotspot take turns (native LAN bridge, `SzNet`).
- Ball picker, high scores, TV / D-pad friendly, portrait and landscape.

## Tech stack
Plain HTML / JavaScript game (`src/`, assembled into `assets/index.html`) using [three.js](https://threejs.org) (MIT),
inside a minimal Java Android WebView app with a native Wi-Fi party bridge (`android/src`). Built with raw SDK tools
(aapt2, d8, zipalign, apksigner). minSdk 21, targetSdk 33.

## Build
Prerequisites: Android SDK (platform android-34, build-tools 34.0.0), JDK 11+, Python 3.

```bash
export ANDROID_HOME=/path/to/android-sdk
export JAVA_HOME=/path/to/jdk
# Sign with YOUR OWN keystore. Nothing secret lives in this repo.
export KEYSTORE=/path/to/my-release.keystore KEY_ALIAS=my-alias KS_PASS='my-keystore-password'
./build.sh 31 29 StrikeZone.apk
adb install -r StrikeZone.apk
```

Create a keystore with `keytool -genkeypair -v -keystore my-release.keystore -alias my-alias -keyalg RSA -keysize 2048 -validity 10000`.
To try it in a desktop browser, serve `assets/` with any static web server (`python3 -m http.server --directory assets`).

## Notes
- This repo intentionally ships **no** third-party artwork, personal photos or voice recordings. Images such as the face/photo
  pictures and the "icy" lane/background art are simple generated placeholders; drop in your own images with the same file names.
  Voice lines are optional (`assets/voice.js`, `assets/psvoice.js` are empty stubs).
- The Android package id is unchanged from the original project so existing installs can update.

## Credits and license
MIT (see `LICENSE`). Sound and font credits are in `assets/SOUND_CREDITS.txt`.
