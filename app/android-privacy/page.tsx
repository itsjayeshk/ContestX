export const metadata = { title: "Android privacy policy" };

export default function AndroidPrivacy() {
  return <article className="mx-auto max-w-2xl space-y-5 px-6 py-16 leading-7">
    <h1 className="text-3xl font-bold">ContestX Android privacy policy</h1>
    <p>Effective December 25, 2026. Jayesh operates the ContestX Android app. No account is required.</p>
    <h2 className="text-xl font-semibold">What stays on your phone</h2>
    <p>ContestX stores the last schedule, bookmarks, notification selections and reminder timing on your device. Search runs locally. Clear app storage or uninstall to erase these records. You can turn off reminders in Android settings.</p>
    <h2 className="text-xl font-semibold">Network requests</h2>
    <p>The app contacts contestx.onrender.com to load public schedules. If a feed is unavailable or stale it can contact LeetCode, Codeforces, CodeChef, AtCoder, DMOJ, HackerRank or Kattis directly. These services receive ordinary network information including your IP address and an app identifier in the request. Their own privacy policies govern their server logs. Opening a contest launches your browser.</p>
    <p>The app does not send your bookmarks, search terms or alert settings to our server. It contains no advertising or analytics SDKs. We do not sell personal data. Notification permission is optional and used for local alerts only.</p>
    <h2 className="text-xl font-semibold">Contact</h2>
    <p>For privacy, retention or deletion questions, email <a className="text-violet-soft" href="mailto:229jayeshk@gmail.com">229jayeshk@gmail.com</a>. We use support messages to resolve your request and delete them when no longer needed, subject to legal obligations.</p>
  </article>;
}
