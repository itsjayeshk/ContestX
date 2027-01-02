"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Clipboard, Download, Share2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useContests } from "@/components/providers/contests-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { posterDetails, posterText, renderPoster } from "@/lib/contest-poster";
import type { PosterContest } from "@/lib/contest-poster";

export function PosterButton({ contest, compact }: { contest: PosterContest; compact?: boolean }) {
  const { timezone } = useContests();
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const textRef = useRef<HTMLTextAreaElement>(null);
  const { name, platform, startTime, durationSeconds, cancelled, isSample } = contest;
  const details = useMemo(() => posterDetails(
    { name, platform, startTime, durationSeconds, cancelled, isSample }, timezone,
  ), [name, platform, startTime, durationSeconds, cancelled, isSample, timezone]);
  const text = posterText(details);

  useEffect(() => {
    if (!open) return;
    setImage(null);
    setFailed(false);
    setCopyStatus("");
    try {
      setImage(renderPoster(document.createElement("canvas"), details));
    } catch {
      setFailed(true);
    }
  }, [details, open]);

  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("Text copied.");
    } catch {
      textRef.current?.focus();
      textRef.current?.select();
      setCopyStatus("Automatic copy unavailable. Select and copy the text below.");
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(value) => {
      if (!value) { setImage(null); setFailed(false); setCopyStatus(""); }
      setOpen(value);
    }}>
      <Dialog.Trigger className={buttonVariants({ variant: "ghost", size: compact ? "icon" : "sm" })}
        aria-label={`Share poster for ${contest.name}`} title="Share poster">
        <Share2 aria-hidden />
        {!compact && <span>Share poster</span>}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/70" />
        <Dialog.Content className="panel fixed left-1/2 top-1/2 z-[61] max-h-[90dvh] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-4 shadow-xl sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="heading text-lg text-ink">Share contest poster</Dialog.Title>
            <Dialog.Close aria-label="Close poster" className={buttonVariants({ variant: "ghost", size: "icon" })}>
              <X aria-hidden />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mb-3 text-sm text-fog">Preview and download the PNG, or copy the same contest details as text.</Dialog.Description>
          {image && <img src={image} alt={text} className="mx-auto max-h-[48dvh] max-w-full rounded object-contain" />}
          {failed && <p role="status" className="my-3 text-sm text-amber">Image export is unavailable. You can still share the text below.</p>}
          {!image && !failed && <p role="status" className="text-sm text-fog">Creating preview…</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {image && <a download="contestx-poster.png" href={image} className={buttonVariants({ variant: "primary", size: "sm" })}><Download /> Download PNG</a>}
            <button type="button" onClick={copyText} className={buttonVariants({ variant: "secondary", size: "sm" })}><Clipboard /> Copy text</button>
          </div>
          <label className="mt-3 block text-xs text-fog">
            Shareable text
            <textarea ref={textRef} readOnly value={text} rows={5} className="mt-1 w-full resize-y rounded border border-line bg-transparent p-2 text-sm text-ink" />
          </label>
          <p role="status" className="mt-2 text-xs text-fog">{copyStatus}</p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
