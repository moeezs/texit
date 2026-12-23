import { useCallback, useEffect, useRef, useState } from "react";
import { compileLatex } from "./compiler";
import type { TexProblem } from "./errors";
import { isBlank } from "./document";

const TYPING_PAUSE_MS = 400;

export interface PdfState {
  /** The last version that compiled. */
  pdf: Uint8Array<ArrayBuffer> | null;
  /** What's wrong with the newest version. */
  problem: TexProblem | null;
  /** LaTeX itself couldn't be loaded. */
  offline: boolean;
  busy: boolean;
}

/** Keeps a PDF of the source up to date, while `enabled`. */
export function usePdf(source: string, enabled: boolean) {
  const [state, setState] = useState<PdfState>({
    pdf: null,
    problem: null,
    offline: false,
    busy: false,
  });
  const latest = useRef(source);
  const compiled = useRef<{ source: string; pdf: PdfState["pdf"] } | null>(null);
  const running = useRef<Promise<void> | null>(null);

  useEffect(() => {
    latest.current = source;
  }, [source]);

  /** Compiles the newest source, and gives its PDF, or null if it has errors. */
  const compile = useCallback(async () => {
    running.current ??= (async () => {
      // The source may change while an older version is compiling.
      while (compiled.current?.source !== latest.current) {
        const current = latest.current;
        if (isBlank(current)) {
          compiled.current = { source: current, pdf: null };
          setState({ pdf: null, problem: null, offline: false, busy: false });
          continue;
        }
        setState((prev) => ({ ...prev, busy: true, offline: false }));
        try {
          const outcome = await compileLatex(current);
          const pdf = "pdf" in outcome ? outcome.pdf : null;
          compiled.current = { source: current, pdf };
          setState((prev) => ({
            pdf: pdf ?? prev.pdf,
            problem: "problem" in outcome ? outcome.problem : null,
            offline: false,
            busy: false,
          }));
        } catch {
          setState((prev) => ({ ...prev, offline: true, busy: false }));
          break;
        }
      }
    })().finally(() => {
      running.current = null;
    });
    await running.current;
    return compiled.current?.source === latest.current
      ? compiled.current.pdf
      : null;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(
      () => void compile(),
      compiled.current ? TYPING_PAUSE_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [source, enabled, compile]);

  return { ...state, compile };
}
