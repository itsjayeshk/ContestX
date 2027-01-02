"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { api } from "@/lib/api-client";

export function GitHubLink({ initiallyLinked }: { initiallyLinked: boolean }) {
  const [linked, setLinked] = useState(initiallyLinked);
  const [proof, setProof] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(action: "start" | "verify") {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ proof?: string; linked?: boolean }>("/api/account/github", {
        method: "POST", json: action === "start" ? { action } : { action, url },
      });
      setLinked(!!result.linked);
      setProof(result.proof ?? "");
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Try again later.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="github" className="panel mt-6 min-w-0 space-y-3 p-5 text-sm text-fog" aria-labelledby="github-title">
      <h2 className="heading text-lg text-ink" id="github-title">GitHub contributors</h2>
      {linked ? (
        <p role="status">GitHub linked. You can delete the verification Gist. Comment <code>/contestx-check</code> on your pull request to refresh its status.</p>
      ) : (
        <>
          <p>Link once before your first merge. We store your numeric GitHub ID. Your PR check publicly shows whether you linked an account. Your ContestX email stays private.</p>
          {proof && (
            <form className="max-w-xl space-y-3" onSubmit={(e) => { e.preventDefault(); void submit("verify"); }}>
              <p>Create a <a className="underline text-violet-soft" href="https://gist.github.com/" target="_blank" rel="noreferrer">public GitHub Gist</a> named <code>contestx.txt</code>. Paste only this code. It expires in 10 minutes. Only publish a code you generated yourself.</p>
              <code className="block select-all break-all rounded bg-black/30 p-3 text-ink">{proof}</code>
              <Label htmlFor="gist-url">Gist URL</Label>
              <Input id="gist-url" type="url" placeholder="https://gist.github.com/…" value={url} onChange={(e) => setUrl(e.target.value)} required />
              <Button disabled={busy} type="submit">Verify account</Button>
            </form>
          )}
          <Button type="button" disabled={busy} variant="secondary" onClick={() => void submit("start")}>
            {proof ? "Generate a new code" : "Link GitHub account"}
          </Button>
          {error && <p role="alert" className="text-danger">{error}</p>}
        </>
      )}
    </section>
  );
}
