"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Share2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

const SHARE_TITLE = "ContestX";
const SHARE_TEXT = "Track upcoming coding contests and never miss a round.";

export function getShareUrl(): string {
  return new URL("/", window.location.origin).toString();
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (typeof error === "object" && error !== null && "name" in error && (error as { name?: unknown }).name === "AbortError")
  );
}

export function ShareButton() {
  const [busy, setBusy] = useState(false);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const busyRef = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const hintId = useId();

  useEffect(() => {
    if (fallbackUrl && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [fallbackUrl]);

  const handleShare = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);

    const shareUrl = getShareUrl();

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({
            title: SHARE_TITLE,
            text: SHARE_TEXT,
            url: shareUrl,
          });
          setFallbackUrl(null);
          return;
        } catch (error) {
          if (isAbortError(error)) {
            return;
          }
          // Non-AbortError: fall through to clipboard fallback
        }
      }

      if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        try {
          await navigator.clipboard.writeText(shareUrl);
          setFallbackUrl(null);
          toast.success("Link copied to clipboard");
          return;
        } catch {
          // Clipboard write rejected: show manual selectable URL fallback
        }
      }

      setFallbackUrl(shareUrl);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 sm:items-end">
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleShare}
        disabled={busy}
        className="h-auto gap-1.5 px-2 py-1 text-[13px] font-normal text-fog hover:bg-white/[0.05] hover:text-ink"
      >
        <Share2 className="size-3.5" aria-hidden="true" />
        <span>Share ContestX</span>
      </Button>

      {fallbackUrl && (
        <div className="flex w-full max-w-xs flex-col gap-1.5 rounded-[var(--radius-control)] border border-line-strong bg-graphite/90 p-2.5 text-left">
          <p id={hintId} className="text-[12px] text-fog">
            Couldn&apos;t copy automatically. Select and copy the URL manually.
          </p>
          <div className="flex items-center gap-1.5">
            <Input
              ref={inputRef}
              readOnly
              value={fallbackUrl}
              aria-label="Share ContestX URL"
              aria-describedby={hintId}
              onFocus={(e) => e.currentTarget.select()}
              className="num h-8 text-[12px]"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Dismiss share URL"
              onClick={() => {
                setFallbackUrl(null);
                triggerRef.current?.focus();
              }}
              className="size-8 shrink-0 text-fog hover:text-ink"
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
