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

- Schedule refresh runs on launch, on demand, and while the app is active. Guest saves and phone alarms stay on the device. Account â†’ Sign in or Create account opens the same first-party pages as the website in a separate WebView without the Android bridge. Return with the App button. Use the dashboard profile menu to sign out. Account â†’ Delete account requires password confirmation.
- A successful account refresh uses the current session to synchronize server-backed bookmarks. Guest saves are never automatically uploaded. Offline or after sign-out the phone shows guest saves again. Direct-only rounds need to appear on the server before they can be saved to an account.
- Overlapping saved rounds show a warning. Share opens the Android chooser. Add to calendar opens an editable calendar event without requesting calendar access.
- Account screens need a connection. Web push depends on browser support and is separate from local Android alarms. Use account settings for email, in-app notifications, platforms and multiple reminder offsets.
- Tap a bell to schedule a reminder, then choose a common lead time in Alerts. Android may delay inexact alarms. Open the app to pick up rescheduled rounds. Uninstalling erases local data.
- The app links to /android-privacy and /delete-account on the production website. Deploy the web change before publishing.
- Before release test on a real phone, including notification permission denial, offline launch, a reboot, battery saving, cancellation, and opening contest links.

## Using your own server

Deploy the web project over HTTPS first. Change Account.SITE and its exact host check in Account.java, the allowed host in Main.java and the privacy link in assets/app.js to your own deployment. Update the support contact, Play package and signing key before distributing a fork. Keep the local contestx.invalid origin separate from the online account origin. Never add Device to the online WebView. The server handles passwords and sets an HttpOnly session cookie. The native client attaches that cookie only to fixed, same-site API calls with redirects disabled.

## Offline account bookmarks

After a successful online account refresh, cached contests can be bookmarked offline. The app stores the account ID, contest ID and URL, bookmark state and revision for cached contests, plus pending desired states. An operation ID and its submitted value are saved before a request is sent so a lost response can be retried safely. Guest bookmarks remain in their existing separate store.

The native store binds this data to a fingerprint of the current session cookie. The cookie itself never enters the edit queue or JavaScript. Changing or removing the cookie clears the bound data. A server 401 clears it too. An expired session cannot be detected while offline, so pending edits are held until the server verifies the session again. Signing out or switching accounts discards the previous queue. The server also checks the expected account ID on every Android write.

The server retains a revision after a bookmark is removed. Web writes advance that revision. Android writes compare their base revision while holding a database row lock. If the web changed the same bookmark, the server wins and Android refreshes the displayed value. Unrelated bookmarks do not conflict. A repeated operation ID returns its previous result unless another edit has since advanced the revision. Network failures retry with exponential backoff, up to five minutes. Missing contests are removed from the queue.

Deploy migration 0003 and the web API before distributing the updated Android app. Older web clients continue using the same bookmark endpoint.

### Emulator walkthrough

Use an isolated staging server with HTTPS and a test database. Apply migrations, seed sample-independent contests, and configure a local debug build to use the staging host as described in the Android guide. Use a trusted certificate on the emulator. Do not use a production account for this exercise.

1. Start an Android 26 or newer emulator and record its API level with `adb shell getprop ro.build.version.sdk`. Build and install the debug APK with `adb install -r android/build/ContestX.apk`.
2. Sign in through Account, return to the app, and refresh while online. Verify a server-backed contest is available.
3. Disable Wi-Fi and mobile data with `adb shell svc wifi disable` and `adb shell svc data disable`. Save and remove a cached contest. Check the Saved tab and pending count after each action.
4. Save it again, force-stop the app with `adb shell am force-stop com.itsjayeshk.contestx`, and reopen it. Confirm the pending state survives.
5. Restore connectivity. Verify the bookmark appears on the web. Repeat reconnecting and confirm it is not applied twice.
6. Repeat with a web edit to the same contest while Android is offline. Reconnect and verify the web value wins. Also test a deleted contest and a request interrupted after submission.
7. Repeat with a second account and with an expired session. Verify no pending edits appear or are submitted to the other account. Guest saves should remain separate.

Run the Android state and runtime tests with `npm run test:android`. These include simulated restart, account switching and session expiry through the bundled UI and a mock native bridge. A device or emulator is still needed for the walkthrough above. Run the database tests against the isolated migrated test database with `npm run test:integration -- tests/integration/bookmark-revision.test.ts`.
