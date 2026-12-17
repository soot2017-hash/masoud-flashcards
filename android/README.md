# Android wrapper (APK)

A minimal WebView wrapper around the IELTS Coach PWA. It adds no servers, no
analytics and no extra permissions beyond `INTERNET`.

## How the APK is built

`apk.yml` runs on every push to `main` that touches `android/`, and on every pull
request: Temurin 17, Gradle 8.9, `gradle -p android assembleDebug`, then the debug
APK is uploaded as the workflow artifact `ielts-coach-debug-apk`. Download it from
the repository's Actions tab on the phone and install it (allow "install unknown
apps" for the browser or file manager).

## What works inside the wrapper

- The full PWA from `site_url` in `res/values/strings.xml`, including the service
  worker and offline mode (WebView supports service workers on HTTPS).
- Back button returns to the previous in-app screen.
- Import (file input) opens the Android file picker.
- Regular HTTP(S) downloads go to the system Downloads folder via DownloadManager.
- JSON export uses a blob URL, which the DownloadManager cannot fetch; an injected
  shim catches blob downloads and hands them to a `BlobSaver` JavascriptInterface,
  which saves into the app's external Download folder and opens the share sheet.

## Notes

- The wrapper needs the GitHub Pages site to be live (merge Phase 1 and set
  Settings > Pages > Source = GitHub Actions). Before that it shows a connection error.
- Debug-signed APK: installable on any device, not for Play distribution.
- A proper launcher icon is planned for phase 6.
