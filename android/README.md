# ContestX for Android

Android 8 or later and an updated Android System WebView are required. The bundled interface uses the Render site's public schedule, with direct public provider requests when records are stale or unavailable. Seven platforms are supported. Coverage is limited by the lists each provider publishes. HackerRank uses the first 20 public results, Kattis excludes events over 31 days, and the four additional providers ignore events more than a year away.

## Build on Windows

Install JDK 17 and Android SDK platform 36 with build-tools 36.0.0. Set JAVA_HOME and ANDROID_HOME. Run from android in PowerShell.

```powershell
./build.ps1
node --test schedule.test.mjs
```

The script builds a debug-signed test APK. For a release bundle, use Google's bundletool 1.18.2 and a private signing directory outside version control.

```powershell
./bundle.ps1 -Bundletool C:/tools/bundletool.jar -Keys C:/private/ContestX
```

On the first run this creates a new upload key and a password encrypted with Windows DPAPI. Use the same directory and Windows account on every release. Back up the key and its password in a separate secure vault before publishing. Increment versionCode before each subsequent upload. Never commit signing material.

## Behavior

- Schedule refresh runs on launch, on demand, and while the app is active. Guest saves and phone alarms stay on the device. Account → Sign in or Create account opens the same first-party pages as the website in a separate WebView without the Android bridge. Return with the App button. Use the dashboard profile menu to sign out. Account → Delete account requires password confirmation.
- A successful account refresh uses the current session to synchronize server-backed bookmarks. Guest saves are never automatically uploaded. Offline or after sign-out the phone shows guest saves again. Direct-only rounds need to appear on the server before they can be saved to an account.
- Overlapping saved rounds show a warning. Share opens the Android chooser. Add to calendar opens an editable calendar event without requesting calendar access.
- Account screens need a connection. Web push depends on browser support and is separate from local Android alarms. Use account settings for email, in-app notifications, platforms and multiple reminder offsets.
- Tap a bell to schedule a reminder, then choose a common lead time in Alerts. Android may delay inexact alarms. Open the app to pick up rescheduled rounds. Uninstalling erases local data.
- The app links to /android-privacy and /delete-account on the production website. Deploy the web change before publishing.
- Before release test on a real phone, including notification permission denial, offline launch, a reboot, battery saving, cancellation, and opening contest links.

## Using your own server

Deploy the web project over HTTPS first. Change Account.SITE and its exact host check in Account.java, the allowed host in Main.java and the privacy link in assets/app.js to your own deployment. Update the support contact, Play package and signing key before distributing a fork. Keep the local contestx.invalid origin separate from the online account origin. Never add Device to the online WebView. The server handles passwords and sets an HttpOnly session cookie. The native client attaches that cookie only to fixed, same-site API calls with redirects disabled.
