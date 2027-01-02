// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { ShareButton, getShareUrl } from "@/components/layout/share-button";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function setNavigatorProp(key: "share" | "clipboard", value: unknown) {
  Object.defineProperty(window.navigator, key, {
    value,
    configurable: true,
    writable: true,
  });
}

describe("ShareButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, "", "/settings?token=secret#private");
    setNavigatorProp("share", undefined);
    setNavigatorProp("clipboard", undefined);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders with accessible name 'Share ContestX'", () => {
    render(React.createElement(ShareButton));
    expect(screen.getByRole("button", { name: "Share ContestX" })).toBeTruthy();
  });

  it("generates a privacy-safe homepage URL without path, query, or hash", () => {
    expect(getShareUrl()).toBe(`${window.location.origin}/`);
  });

  it("calls native navigator.share with title, text, and homepage URL", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    setNavigatorProp("share", shareMock);
    const writeTextMock = vi.fn();
    setNavigatorProp("clipboard", { writeText: writeTextMock });

    render(React.createElement(ShareButton));
    fireEvent.click(screen.getByRole("button", { name: "Share ContestX" }));

    await waitFor(() => {
      expect(shareMock).toHaveBeenCalledTimes(1);
    });
    expect(shareMock).toHaveBeenCalledWith({
      title: "ContestX",
      text: "Track upcoming coding contests and never miss a round.",
      url: `${window.location.origin}/`,
    });
    expect(writeTextMock).not.toHaveBeenCalled();
  });

  it("silently ignores AbortError without toast or clipboard fallback", async () => {
    const abortError = new DOMException("User cancelled", "AbortError");
    const shareMock = vi.fn().mockRejectedValue(abortError);
    const writeTextMock = vi.fn();
    setNavigatorProp("share", shareMock);
    setNavigatorProp("clipboard", { writeText: writeTextMock });

    render(React.createElement(ShareButton));
    fireEvent.click(screen.getByRole("button", { name: "Share ContestX" }));

    await waitFor(() => {
      expect(shareMock).toHaveBeenCalledTimes(1);
    });
    expect(writeTextMock).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox", { name: "Share ContestX URL" })).toBeNull();
  });

  it("falls back to clipboard when native sharing is unsupported", async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    setNavigatorProp("clipboard", { writeText: writeTextMock });

    render(React.createElement(ShareButton));
    fireEvent.click(screen.getByRole("button", { name: "Share ContestX" }));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(`${window.location.origin}/`);
    });
    expect(toast.success).toHaveBeenCalledWith("Link copied to clipboard");
  });

  it("falls back to clipboard when native sharing fails with a non-AbortError", async () => {
    const shareMock = vi.fn().mockRejectedValue(new Error("Share failed"));
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    setNavigatorProp("share", shareMock);
    setNavigatorProp("clipboard", { writeText: writeTextMock });

    render(React.createElement(ShareButton));
    fireEvent.click(screen.getByRole("button", { name: "Share ContestX" }));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(`${window.location.origin}/`);
    });
    expect(toast.success).toHaveBeenCalledWith("Link copied to clipboard");
  });

  it("shows a selectable URL input when Clipboard API is unavailable", async () => {
    render(React.createElement(ShareButton));
    fireEvent.click(screen.getByRole("button", { name: "Share ContestX" }));

    const input = (await screen.findByRole("textbox", { name: "Share ContestX URL" })) as HTMLInputElement;
    expect(input.value).toBe(`${window.location.origin}/`);
    expect(input.readOnly).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(toast.success).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss share URL" }));
    expect(screen.queryByRole("textbox", { name: "Share ContestX URL" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Share ContestX" }));
  });

  it("shows a selectable URL input when clipboard.writeText rejects", async () => {
    const writeTextMock = vi.fn().mockRejectedValue(new Error("Permission denied"));
    setNavigatorProp("clipboard", { writeText: writeTextMock });

    render(React.createElement(ShareButton));
    fireEvent.click(screen.getByRole("button", { name: "Share ContestX" }));

    const input = (await screen.findByRole("textbox", { name: "Share ContestX URL" })) as HTMLInputElement;
    expect(input.value).toBe(`${window.location.origin}/`);
    expect(toast.success).not.toHaveBeenCalled();
  });
});
