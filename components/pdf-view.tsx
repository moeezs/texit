"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { loadPdfjs } from "@/lib/pdfjs";

/** Screen pixels per PDF point, at 100%. */
const PIXELS_PER_POINT = 96 / 72;
// Safari can't draw larger canvases.
const MAX_CANVAS_PIXELS = 16_000_000;

interface PageSize {
  width: number;
  height: number;
}

interface LoadedPdf {
  document: PDFDocumentProxy;
  sizes: PageSize[];
}

/** The links on a page, as elements to lay over it. */
async function drawLinks(
  pdf: PDFDocumentProxy,
  page: PDFPageProxy,
  scale: number,
  goToPage: (index: number) => void,
) {
  const viewport = page.getViewport({ scale });
  const links = document.createDocumentFragment();
  for (const note of await page.getAnnotations()) {
    if (note.subtype !== "Link" || !(note.url || note.dest)) continue;
    const [left, bottom, right, top] = note.rect;
    const [x1, y1] = viewport.convertToViewportPoint(left, bottom);
    const [x2, y2] = viewport.convertToViewportPoint(right, top);
    const link = document.createElement("a");
    Object.assign(link.style, {
      position: "absolute",
      left: `${Math.min(x1, x2)}px`,
      top: `${Math.min(y1, y2)}px`,
      width: `${Math.abs(x2 - x1)}px`,
      height: `${Math.abs(y2 - y1)}px`,
    });
    // PDF.js only fills in `url` for safe kinds of link.
    if (note.url) {
      link.href = note.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.title = note.url;
      link.ariaLabel = note.url;
    } else {
      link.href = "#";
      link.ariaLabel = "Go to this part of the document";
      link.onclick = async (event) => {
        event.preventDefault();
        const target =
          typeof note.dest === "string"
            ? await pdf.getDestination(note.dest)
            : note.dest;
        if (target?.[0]) goToPage(await pdf.getPageIndex(target[0]));
      };
    }
    links.append(link);
  }
  return links;
}

function Page({
  pdf,
  number,
  size,
  zoom,
  goToPage,
  onDraw,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  size: PageSize;
  zoom: number;
  goToPage: (index: number) => void;
  onDraw?: (page: HTMLCanvasElement) => void;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(number <= 2);

  useEffect(() => {
    if (near || !sheetRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setNear(true),
      { rootMargin: "1200px" },
    );
    observer.observe(sheetRef.current);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    let stop = () => {};

    const draw = async () => {
      const [{ TextLayer }, page] = await Promise.all([
        loadPdfjs(),
        pdf.getPage(number),
      ]);
      if (cancelled) return;
      const scale = zoom * PIXELS_PER_POINT;
      const viewport = page.getViewport({ scale });
      const sharpness = Math.min(
        Math.max(window.devicePixelRatio, 1.5),
        Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width * sharpness);
      canvas.height = Math.round(viewport.height * sharpness);
      canvas.className = "absolute inset-0 size-full";
      canvas.ariaHidden = "true";
      const task = page.render({
        canvas,
        viewport: page.getViewport({ scale: scale * sharpness }),
      });
      stop = () => task.cancel();
      await task.promise;
      if (cancelled) return;

      const text = document.createElement("div");
      text.className = "pdf-text";
      text.style.setProperty("--total-scale-factor", String(scale));
      const layer = new TextLayer({
        textContentSource: page.streamTextContent(),
        container: text,
        viewport,
      });
      stop = () => layer.cancel();
      const [links] = await Promise.all([
        drawLinks(pdf, page, scale, goToPage),
        layer.render(),
      ]);
      // The old version stays until now, so that the page never flashes.
      if (cancelled) return;
      sheetRef.current?.replaceChildren(canvas, text, links);
      onDraw?.(canvas);
    };

    // It rejects when a newer version takes over.
    draw().catch((error) => {
      if (!cancelled) console.error("Couldn't draw the page", error);
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [near, pdf, number, zoom, goToPage, onDraw]);

  return (
    <div
      ref={sheetRef}
      role="group"
      aria-label={`Page ${number}`}
      className="pdf-page relative shrink-0 overflow-hidden bg-white shadow-lifted"
      style={{
        width: size.width * PIXELS_PER_POINT * zoom,
        height: size.height * PIXELS_PER_POINT * zoom,
      }}
    />
  );
}

/** Shows a PDF as sheets of paper. */
export default function PdfView({
  data,
  zoom,
  onPageWidth,
  onFirstPage,
}: {
  data: Uint8Array<ArrayBuffer>;
  zoom: number;
  /** Told how wide the first page is at 100%, in pixels. */
  onPageWidth: (width: number) => void;
  /** Given the first page each time it's drawn. */
  onFirstPage: (page: HTMLCanvasElement) => void;
}) {
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [goToPage] = useState(() => (index: number) => {
    listRef.current?.children[index]?.scrollIntoView({ behavior: "smooth" });
  });

  useEffect(() => {
    let cancelled = false;
    let close = () => {};

    const load = async () => {
      const pdfjs = await loadPdfjs();
      if (cancelled) return;
      // PDF.js takes the bytes for itself, so give it a copy.
      const task = pdfjs.getDocument({ data: data.slice() });
      close = () => void task.destroy();
      const document = await task.promise;
      const sizes = await Promise.all(
        Array.from({ length: document.numPages }, async (_, i) => {
          const page = await document.getPage(i + 1);
          const { width, height } = page.getViewport({ scale: 1 });
          return { width, height };
        }),
      );
      if (cancelled) return;
      onPageWidth(sizes[0].width * PIXELS_PER_POINT);
      setPdf({ document, sizes });
    };

    load().catch((error) => {
      if (!cancelled) console.error("Couldn't open the PDF", error);
    });
    return () => {
      cancelled = true;
      close();
    };
  }, [data, onPageWidth]);

  return (
    <div ref={listRef} className="flex flex-col items-center gap-8">
      {pdf?.sizes.map((size, i) => (
        <Page
          key={i}
          pdf={pdf.document}
          number={i + 1}
          size={size}
          zoom={zoom}
          goToPage={goToPage}
          onDraw={i === 0 ? onFirstPage : undefined}
        />
      ))}
    </div>
  );
}
