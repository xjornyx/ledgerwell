# Ledgerwell on iPhone and iPad

There are two ways to run Ledgerwell on iOS. Start with option 1: it needs no Mac and no Apple account.

## Option 1: install it from Safari (recommended)

The app is a Progressive Web App. Once it is hosted on an HTTPS address, iOS can install it like a normal app, with its own icon, a full screen and offline use.

1. **Host it.** Push this repository to GitHub, then go to the repository's **Settings → Pages** and set **Source** to **GitHub Actions**. The `Deploy web app to GitHub Pages` workflow builds and publishes it on every push to `main`. The address will be `https://<your-username>.github.io/<repo-name>/`.
   *GitHub Pages on a private repository needs a paid GitHub plan. You can instead make the repo public (your data is **not** in the repo; it stays on each device), or upload the `dist/` folder to any HTTPS host such as Netlify or Cloudflare Pages.*
2. **Install it.** On the iPhone, open that address in **Safari**, tap **Share** (the square with the arrow), then **Add to Home Screen**.
3. Open Ledgerwell from the home-screen icon. It works offline.

Things to know:

- **Your data lives on the device**, inside this app. It is not synced between your PC and your phone. Use **Settings → Data export & backup → Download backup** regularly and keep the file somewhere safe (Files, iCloud Drive). Import it on another device to move your books.
- The app asks iOS to keep its storage permanently, but if you delete the home-screen app, iOS deletes its data too. Export a backup first.
- Emails (invoices, reminders, receipts) open in the iPhone Mail app, already filled in, for you to send.

## Option 2: a native app (needs a Mac)

The `ios/` folder is a ready-made Xcode project (Capacitor 9, Swift Package Manager, no CocoaPods).

Requirements: a Mac with Xcode 26 or later and Node.js 24 or later.

```bash
npm install
npm run ios:open      # builds the web app, copies it into ios/ and opens Xcode
```

In Xcode, choose a simulator or your plugged-in iPhone and press **Run**.

- **Running on your own iPhone:** in **Signing & Capabilities**, choose your Apple ID as the Team. A free Apple ID works, but the app expires after 7 days.
- **TestFlight / App Store:** needs an Apple Developer Program membership (99 USD a year). Use **Product → Archive** and upload from the Organizer.
- After changing the web code, run `npm run ios:sync` to copy the new build into the iOS project.

The `iOS build` GitHub Actions workflow builds the project on a macOS runner on every push, so you can see that it compiles even without a Mac. It produces an unsigned Simulator build only.

The bundle identifier is `app.ledgerwell.books` (in `capacitor.config.json`). Change it to one you own before publishing.
