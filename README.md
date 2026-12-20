# Daly IPTV: IPTV player for Android TV, phones, tablets and PC

Daly IPTV plays your IPTV provider's channels with a TV guide, catch-up and recording. Its main trick: **you can play the streams from one provider while using another provider's groups and channel order.** Use your well-organized old playlist as the layout and your reliable new provider for the video.

One codebase runs on:

| Device | How |
|---|---|
| onn 4K box, Google TV, Android TV, Fire TV, NVIDIA Shield | Android APK (same file) |
| Android phones and tablets | Android APK (same file) |
| Windows / Mac / Linux PC | Desktop app (`desktop/` folder) |
| Apple TV, iPhone, iPad | Supported by the code, but needs an Apple developer account to build (see the end) |

## Features

- **Template layout:** streams from provider A, groups and order from provider B. Channels are matched by guide ID and by name, so "US: ESPN FHD", "ESPN ᴴᴰ" and "ESPN" all line up. Unmatched channels go into "Other · …" groups, or can be hidden.
- **Backup stream:** if a channel won't play, Daly IPTV automatically tries the same channel from the layout provider.
- **Your own edits:** hide, rename and reorder groups; move channels between groups; favorites.
- **TV guide (EPG):** loaded automatically for Xtream logins and M3U `url-tvg` headers. You can add more guide links, including your old provider's. Handles .xml and .xml.gz files of hundreds of MB.
- **Catch-up / replay:** for channels where your provider keeps an archive (Xtream `tv_archive`, or M3U `catchup=` tags). Past shows marked ⟲ in the guide play from the start.
- **Recording (Android):** record now, or schedule from the guide. Saved on the device and played back inside the app.
- **Share your layout with family:** export your groups and order (no links, no logins). Family on the same provider import it and get your organization on their own subscription.
- **Backups:** export and restore all settings, for example to set up a TV box from your phone.

## 1. Builds happen on GitHub automatically

Every time you push to the `main` branch, GitHub Actions builds:

- **Daly-IPTV.apk**: one APK for the onn box, Google TV, Fire TV, Android phones and tablets
- **Daly-IPTV-Setup.exe** and **Daly-IPTV-Portable.exe**: the Windows app

Both are posted on the repo's **Releases** page. The first build takes about 20–30 minutes. Watch it under the **Actions** tab.

**One-time setup:** add your 4 signing-key secrets (from `Daly-IPTV-GitHub-secrets.txt`, which is kept outside this repo) under **Settings › Secrets and variables › Actions › New repository secret**:
`ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`, `ANDROID_KEYSTORE_BASE64`.
Every build is signed with that key, so updates install over the old version. Don't lose it.

To build without pushing a change: **Actions › Build apps › Run workflow**.

## 2. Install on the onn box (or any Google TV / Android TV)

The newest APK is always at:

```
https://github.com/YOUR-USERNAME/daly-iptv/releases/latest/download/Daly-IPTV.apk
```

Tip: make a short link to it (for example with bit.ly) so it's easy to type with a remote.

1. On the onn box, install **Downloader** (by AFTVnews) from the Play Store.
2. Settings › System › About: click **Android TV OS build** 7 times to turn on developer mode.
3. Settings › Apps › Security & restrictions › **Unknown sources**: turn on **Downloader**.
4. Open Downloader, enter the link above, and install.
5. Daly IPTV appears in your apps row. For updates, do the same again. It installs over the old version and keeps your settings.

On a phone or tablet, open the link in the browser and allow installing when asked.

## 3. Set it up with your two providers

1. **Settings › Playlists › + Add playlist**: add the new provider (good streams). Use the Xtream login if they gave one, since it brings the guide and catch-up automatically.
2. Add the old provider (good organization) the same way.
3. **Settings › Channel lineup**: under *Play streams from*, choose the new provider. Under *Use groups & channel order from*, choose the old one.
4. Check the "Matched X of Y channels" line. Anything not matched lands in "Other · …" groups at the bottom. You can hide those (the *Hide channels that aren't in the layout* switch) or move individual channels with **hold OK › Move to another group**.

If you later cancel the old provider, first use **Share & back up › Share my layout** and then **Use a layout from a file/link**. The layout keeps working without the old subscription.

**Lineup Studio users:** your `lineup.json` works directly as a layout. Use **Share & back up › Use a layout from a file** (or from a link), then under **Channel lineup** choose the layout. Your groups, order, channel names, guide IDs and match fixes all carry over, and hidden groups and channels are left out.

### Remote controls (same as TiviMate's defaults)

| Where | Key | Does |
|---|---|---|
| Home | OK on a channel | Plays it in the preview |
| Home | OK on the playing channel | Full screen |
| Lists | Hold **OK** (or ☰) | Channel options: favorite, move, record, catch-up |
| Live TV | ▲ / CH+ | Next channel |
| Live TV | ▼ / CH− | Previous channel number |
| Live TV | OK or ◀ | Channel list (◀ again for groups) |
| Live TV | ▶ | Last channel you watched |
| Live TV | Back | TV guide (on phones: back to the channel list) |
| Live TV | Hold OK / ☰ | Options |
| Guide | ◀ ▶ past the edge | Move back or forward in time |
| Guide | OK on a show on now | Watch it |
| Guide | OK on a past ⟲ show | Play it from catch-up |
| Guide | OK on a future show | Record |
| Catch-up / recordings | ◀ ▶ / ⏪ ⏩ | Skip 30 s |
| Catch-up / recordings | ▲ ▼ | Jump 5 min |

## 4. Share with family and friends

- **The app:** send them the Releases link from step 2. They always get the newest version.
- **Their channels:** Daly IPTV is a player only. Each person adds **their own** provider login. Don't share yours: providers limit simultaneous connections, and sharing usually breaks their terms.
- **Your organization:** Settings › Share & back up › **Share my layout** creates `daly-iptv-layout.json` with group and channel names only. Put it somewhere with a direct link (Dropbox, GitHub Gist "raw" link) and they choose **Use a layout from a link**. On a TV box that's easier than picking a file.
- **Setting up a TV box quickly:** set everything up on a phone, use **Back up settings**, put that file at a private link, and on the TV use **Restore settings from a link**. The backup contains logins, so delete the link afterwards.

## 5. PC version (Windows, Mac, Linux)

Web browsers block IPTV streams from other sites, so the PC version is a small desktop app that removes that restriction (it also sends a media-player user agent, which many providers require).

Download **Daly-IPTV-Setup.exe** (installs) or **Daly-IPTV-Portable.exe** (runs from any folder) from the Releases page. Windows may warn that the app is from an unknown publisher, because it isn't code-signed: click **More info › Run anyway**.

Use the arrow keys like a remote: Enter selects, Esc goes back, F11 toggles full screen, PgUp/PgDn change channels. Recording is Android-only. Catch-up, the guide, layouts and everything else work.

To run it from the code instead: `npm install` then `npm run desktop`.

## Account sync (one login on every device)

Sign in under **Settings › Account & sync** and your playlists, logins, layout, groups, favorites and movie/show progress stay the same on your phone, tablet, PC and TV box. Each person makes their own account. Recordings stay on the device that made them.

Sync uses a free Firebase project (Google). One-time setup:

1. Go to **console.firebase.google.com** › **Add project** (name it e.g. `daly-iptv`; Google Analytics can be off).
2. **Build › Authentication › Get started › Email/Password** › turn it on › Save.
3. **Build › Firestore Database › Create database** › pick a location near you › start in **production mode**.
4. In Firestore › **Rules**, replace everything with this and click **Publish**. It lets each person read and write only their own record:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
5. **Project settings** (gear icon) › **Your apps** › click **</>** (Web) › register the app (any nickname, no hosting). Copy these four values from the config it shows.
6. Add them to GitHub as repository secrets (**Settings › Secrets and variables › Actions**):

   | Secret | From the Firebase config |
   |---|---|
   | `FIREBASE_API_KEY` | `apiKey` |
   | `FIREBASE_AUTH_DOMAIN` | `authDomain` |
   | `FIREBASE_PROJECT_ID` | `projectId` |
   | `FIREBASE_APP_ID` | `appId` |

7. Run **Actions › Build apps** (or push a change). The new build shows sign-in under Settings.

These values identify your Firebase project; they aren't passwords. The rules in step 4 are what keep each account private. The free plan easily covers a family.

## Recording: what to know

- Recordings run **while Daly IPTV is open**. Watching other channels in the app is fine. If the app is closed at the scheduled time, the recording is marked as missed. On a TV box, leave Daly IPTV open (the screensaver is fine).
- Each recording uses **one of your provider's connections**. If your plan allows one connection, you can't watch another channel while recording.
- An HD hour takes roughly 1.5–3 GB. Free space is shown on the Recordings screen.
- Daly IPTV starts 1 min early and keeps going 3 min late by default (Settings › Recording).

## Troubleshooting

- **"HTTP 403/401" or nothing loads:** check the login. Some providers block unknown players: try another user agent in Settings › Advanced (for example `IPTVSmartersPlayer` or `TiviMate/4.7.0`).
- **Guide shows "No information" for some channels:** add your old provider's guide link in Settings › TV guide. Daly IPTV matches guide channels by ID first, then by name.
- **Catch-up plays the wrong time:** Xtream providers report their clock and Daly IPTV adjusts automatically. If shows are offset by whole hours, tell your provider their server time zone is wrong.
- **A channel keeps failing:** hold OK › check "backup stream available", and turn on *Use the layout provider's stream as a backup* in Settings › Channel lineup.

## Apple TV / iPhone later

The code already includes Apple TV support (react-native-tvos). You'll need the **Apple Developer Program ($99/yr)** and either a Mac with Xcode or Expo's cloud build service. Family installs through TestFlight. Note: Apple TV plays HLS (.m3u8) streams only, so Xtream providers should be set to HLS output, and recording isn't possible on Apple TV.

## For developers

- `App.tsx`: screen switching and back handling
- `src/core/`: platform-independent logic: M3U parser, channel matcher, lineup builder, streaming XMLTV parser, catch-up links, Xtream API
- `src/state/store.ts`: app state, loading and caching, guide mapping, recording scheduler
- `src/screens/`: Home, Guide, Player, Recordings, Settings
- `src/player/VideoSurface*.tsx`: ExoPlayer via expo-video on devices; hls.js / mpegts.js on PC
- `*.web.ts(x)` files are the PC versions of platform-specific pieces
- `npm test` runs the core logic tests. `npx tsc --noEmit` type-checks.
