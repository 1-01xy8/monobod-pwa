# MonoBod

One movement. One day. A small, local-first workout PWA for iPhone and Android.

**Open and install:** https://1-01xy8.github.io/monobod-pwa/

## Install on iPhone

1. Open the link in Safari while online.
2. Tap Share → Add to Home Screen. Enable Open as Web App if offered, then tap Add.
3. Open MonoBod from its Home Screen icon and complete setup.
4. In Settings, wait for **Ready for offline use** before testing airplane mode.

Android Chrome: open the same link, then choose Install app / Add to Home screen from the menu.

To test offline use, close the app, switch to airplane mode, and reopen it from the icon. Record an effort, close and reopen, and check that progress remains. Physical-device installation and behaviour are being evaluated; desktop Chromium and WebKit tests do not establish device compatibility.

## What it does

- Default, Dumbbell, Gym and Joint focus programs, plus personal program configuration.
- Category rotation and independent exercise rotation within each category.
- Manual workout starts, cumulative repetition entry, correction, supplementary pairings and completion.
- Missed unstarted days hold the sequence; a prior started workout advances once on a later local day. A finished first workout may explicitly start the next workout early, at most twice per local day.
- Automatic targets use only the last three positive unassisted finished totals per program/group/exercise. No dated workout history is stored.
- Add to program includes the current ready-made/personal program and saved personal programs.
- Settings keeps Light mode, a compact update check and offline-readiness status. Settings, Program and Movements each have one heading row, with the title on the left and Back on the right. The selected program name appears beneath Program.
- The Home Screen icon uses the two-person artwork without lettering.

The app has no registration, backend, cloud database, voice, microphone, calendar or alarm integration. Application state stays in this browser on this device. Each device is independent. Removing the installed app or clearing its browser data can remove all local configuration and workout progress. There is no cloud synchronization. Ordinary Settings import/export controls are intentionally absent; a storage-error recovery screen can download/restore a valid recovery file. Native iOS databases cannot be imported.

If the device clock moves behind the last recorded action, recording waits until the clock catches up, preserving rotation positions. Old workouts are discarded and cannot be redisplayed after clock reversal.

## Offline use and updates

After initial caching, the complete app runs offline. Updates are downloaded when online and take effect after every old MonoBod window closes. Stored configuration and current state remain separate from the app cache. Settings offers an update check.

This website is publicly accessible. There are no analytics or application data uploads. GitHub hosts the static files and receives ordinary website requests; see [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Development and deployment

This repository contains only the web application and publication tooling, with a new Git history. It contains no native project, native database, private repository history or personal configuration.

No runtime dependencies or build installation are needed. With Node 22+:

```sh
node scripts/build.mjs
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open http://localhost:4173/ on that computer. The output directory must be empty. Choose another output path for a subsequent build, for example `node scripts/build.mjs /tmp/monobod-build-next`.

The build whitelists static assets and fingerprints their contents into the service-worker version. GitHub Actions builds and publishes the app to Pages on pushes to main or a manual dispatch. Relative assets, manifest scope and start URL support the repository subpath.

Current release verification: 29 source/domain/packaging checks and desktop Chromium/WebKit tests for active/personal/inactive Add to program, simplified navigation/Settings, install-icon metadata, manual workouts, rotation, persistence, offline reopening, mobile layouts and update state preservation. Public HTTPS smoke verification is recorded separately from physical-device testing.
