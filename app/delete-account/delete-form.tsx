"use client";
import { useState } from "react";
import { forgetAvailability } from "@/hooks/use-availability";
import { api } from "@/lib/api-client";

export function DeleteForm({accountId, email}: {accountId:string; email:string}) {
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  return <form className="space-y-4" onSubmit={async e => {
    e.preventDefault();
    if(busy) return;
    const password = new FormData(e.currentTarget).get("password");
    setBusy(true);
    setError("");
    try {
      await api("/api/account", {method:"DELETE",json:{password,confirm:"DELETE"}});
      forgetAvailability(accountId);
      location.replace("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again");
      setBusy(false);
    }
  }}>
    <label className="block">Current password for {email}
      <input className="mt-2 block w-full rounded border p-3" name="password" type="password" autoComplete="current-password" required maxLength={200}/>
    </label>
    <label className="block"><input type="checkbox" required /> I understand this cannot be undone.</label>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} className="rounded-lg bg-red-800 px-4 py-3 font-semibold text-white">{busy ? "Deleting…" : "Permanently delete account"}</button>
  </form>;
}
