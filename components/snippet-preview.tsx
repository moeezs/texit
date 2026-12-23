"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import LatexRenderer from "@/components/latex-renderer";
import { previewOf } from "@/lib/assistant/preview";
import type { Edit } from "@/lib/assistant/reply";
import { loadPdfjs } from "@/lib/pdfjs";
import { compileLatex } from "@/lib/tex/compiler";

const PIXELS_PER_POINT = 96 / 72;
const SHARPNESS = 2;
const MAX_PAGES = 5;
const MARGIN = 4;

/** Cuts off the empty paper around what's printed. Null if there's nothing. */
function trim(page: HTMLCanvasElement) {
  const { width, height } = page;
  const { data } = page.getContext("2d")!.getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right < 0) return null;
  const canvas = document.createElement("canvas");
  canvas.width = right - left + 1 + 2 * MARGIN;
  canvas.height = bottom - top + 1 + 2 * MARGIN;
  canvas.getContext("2d")!.drawImage(page, MARGIN - left, MARGIN - top);
  canvas.style.width = `${canvas.width / SHARPNESS}px`;
  canvas.className = "block h-auto max-w-full mix-blend-multiply";
  return canvas;
}

async function drawPages(data: Uint8Array<ArrayBuffer>) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: data.slice() });
  try {
    const pdf = await task.promise;
    const pages: HTMLCanvasElement[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES); i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({
        scale: PIXELS_PER_POINT * SHARPNESS,
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const trimmed = trim(canvas);
      if (trimmed) pages.push(trimmed);
    }
    return pages;
  } finally {
    void task.destroy();
  }
}

export default function SnippetPreview({
  code,
  source,
  edit,
  canCompile,
}: {
  code: string;
  source: string;
  edit: Edit | null;
  canCompile: boolean;
}) {
  // Kept as it was at first, so that typing doesn't typeset the chat again.
  const [frozen, setFrozen] = useState<ReturnType<typeof previewOf> | null>(
    null,
  );
  const [status, setStatus] = useState<"waiting" | "drawn" | "failed">(
    "waiting",
  );
  const boxRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const preview = frozen ?? previewOf(source, code, edit);
  const useTex = canCompile && !preview.isFormula && status !== "failed";

  if (useTex && !frozen) setFrozen(preview);
  const tex = useTex ? frozen?.tex : undefined;

  useEffect(() => {
    if (!tex || !boxRef.current) return;
    let cancelled = false;
    const draw = async () => {
      const outcome = await compileLatex(tex);
      const pages = "pdf" in outcome ? await drawPages(outcome.pdf) : [];
      if (cancelled) return;
      pagesRef.current?.replaceChildren(...pages);
      setStatus(pages.length ? "drawn" : "failed");
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      draw().catch(() => !cancelled && setStatus("failed"));
    });
    observer.observe(boxRef.current);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [tex]);

  if (!useTex) return <LatexRenderer content={preview.plain} />;
  return (
    <div ref={boxRef}>
      {status === "waiting" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Typesetting…
        </p>
      ) : null}
      <div
        ref={pagesRef}
        role="img"
        aria-label="How this will look in your document"
        className="flex flex-col gap-3"
      />
    </div>
  );
}
