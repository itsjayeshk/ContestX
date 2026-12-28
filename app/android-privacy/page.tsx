export const metadata = { title: "Android privacy policy" };

export default function AndroidPrivacy() {
  return <article className="mx-auto max-w-2xl space-y-5 px-6 py-16 leading-7">
    <h1 className="text-3xl font-bold">ContestX Android privacy policy</h1>
    <p>Effective December 27, 2026. Jayesh Khandelwal operates ContestX. The Android app can browse public contest sources without an account. The ContestX website requires sign-in.</p>
    <h2 className="text-xl font-semibold">On your phone</h2>
    <p>ContestX stores a schedule cache, guest bookmarks, local alert choices and a session cookie when you sign in. Phone alerts are optional. Guest saves are separate from signed-in bookmarks. Clear app storage or uninstall to erase local data. Sharing and adding an event send contest details to the app you choose.</p>
    <h2 className="text-xl font-semibold">Optional account</h2>
    <p>ContestX processes your email, password for authentication, optional name and handles, timezone, bookmarks, reminder choices, calendar token, sessions, and notification delivery records. Passwords are stored as salted hashes. We use this information to run your account, synchronize bookmarks, show participation based on public platform activity, and deliver the notifications you choose. Account tools load the ContestX site in the app.</p>
    <p>Requests use HTTPS. Render hosts the service and Supabase hosts its database. Configured email and push providers receive the delivery details required to send enabled alerts. Hosting providers may retain technical logs, including IP addresses. The app contains no advertising SDKs. We do not sell personal information.</p>
    <h2 className="text-xl font-semibold">Public schedules</h2>
    <p>The app contacts contestx.onrender.com and can request schedules directly from LeetCode, Codeforces, CodeChef, AtCoder, DMOJ, HackerRank and Kattis. These sites receive network information such as IP address and user agent. Contest links open in your browser. External services have their own privacy policies.</p>
    <h2 className="text-xl font-semibold">Control and deletion</h2>
    <p>Account data is kept while you use the account. Sign out from the profile menu to end your session. Uninstalling does not delete your account. Choose Account → Delete account or <a className="underline" href="/delete-account">delete your ContestX account online</a>. Deletion removes account records from the active database. Backup copies may remain until provider rotation. Imported calendar entries and delivered messages must be removed separately.</p>
    <p>Contact <a className="underline" href="mailto:229jayeshk@gmail.com">229jayeshk@gmail.com</a> for privacy questions or deletion assistance.</p>
  </article>;
}
