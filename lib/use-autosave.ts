import { useCallback, useEffect, useRef, useState } from "react";

export type SaveStatus = "saved" | "saving" | "error";

const SAVE_DELAY_MS = 1000;
const RETRY_DELAY_MS = 5000;
// Browsers refuse larger bodies on requests that outlive the page.
const MAX_KEEPALIVE_BYTES = 60_000;

/** Saves the document as it changes, retrying until the server has it. */
export function useAutosave(projectId: string, content: string) {
  const [savedContent, setSavedContent] = useState(content);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const latest = useRef({ projectId, content, savedContent });
  const inFlight = useRef<Promise<void> | null>(null);

  useEffect(() => {
    latest.current = { projectId, content, savedContent };
  });

  /** Tells the hook what the server already has. */
  const markSaved = useCallback((value: string) => {
    latest.current.savedContent = value;
    setSavedContent(value);
    setFailed(false);
  }, []);

  const saveNow = useCallback(async () => {
    // One at a time, so an older version can't land after a newer one.
    while (inFlight.current) await inFlight.current;

    const { projectId, content, savedContent } = latest.current;
    if (!projectId || content === savedContent) return;

    const save = async () => {
      setSaving(true);
      const body = JSON.stringify({ latexContent: content });
      const response = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: new Blob([body]).size < MAX_KEEPALIVE_BYTES,
      }).catch(() => null);
      setSaving(false);
      if (response?.ok) markSaved(content);
      else setFailed(true);
    };
    inFlight.current = save().finally(() => {
      inFlight.current = null;
    });
    await inFlight.current;
  }, [markSaved]);

  const dirty = content !== savedContent;

  useEffect(() => {
    if (!dirty || saving) return;
    const timeout = setTimeout(
      saveNow,
      failed ? RETRY_DELAY_MS : SAVE_DELAY_MS
    );
    return () => clearTimeout(timeout);
  }, [content, dirty, saving, failed, saveNow]);

  // Closing the tab, or switching away from it.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      void saveNow();
      event.preventDefault();
    };
    const saveWhenHidden = () => {
      if (document.visibilityState === "hidden") void saveNow();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", saveWhenHidden);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", saveWhenHidden);
    };
  }, [dirty, saveNow]);

  // Going to another page of the app.
  useEffect(() => () => void saveNow(), [saveNow]);

  const saveStatus: SaveStatus = !dirty ? "saved" : failed ? "error" : "saving";
  return { saveStatus, saveNow, markSaved };
}
