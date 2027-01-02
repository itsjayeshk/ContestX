import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { DeleteForm } from "./delete-form";

export const metadata = { title: "Delete your ContestX account" };

export default async function DeleteAccount() {
  const user = await getCurrentUser();
  return <article className="mx-auto max-w-xl space-y-5 px-6 py-16 leading-7">
    <h1 className="text-3xl font-bold">Delete your ContestX account</h1>
    <p>This permanently removes your profile, sessions, saved contests, reminder settings, scheduled alerts, push subscriptions and delivery history from our active database. Your private calendar link stops working.</p>
    <p>Clear the Android app’s storage separately to remove guest bookmarks and phone alerts. Events already imported into another calendar, delivered messages and copies in provider backups are outside this deletion.</p>
    {user ? <DeleteForm accountId={user.id} email={user.email} /> :
      <Link className="text-violet-soft underline" href="/login?next=/delete-account">Sign in to delete your account</Link>}
    <p>Can’t sign in? Request deletion from your registered email at <a className="underline" href="mailto:229jayeshk@gmail.com">229jayeshk@gmail.com</a>. Never send a password.</p>
  </article>;
}
