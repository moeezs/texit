const MAX_SIDE = 1600;

/** Turns the first pages of a PDF into images, because the AI can't read PDFs. */
export async function pdfToImages(file: File, maxPages: number) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();

  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise;
    const images: File[] = [];
    for (let n = 1; n <= Math.min(pdf.numPages, maxPages); n++) {
      const page = await pdf.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: MAX_SIDE / Math.max(size.width, size.height),
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.85)
      );
      if (!blob) throw new Error("Couldn't draw the page");
      const name = `${file.name.replace(/\.pdf$/i, "")} p${n}.jpg`;
      images.push(new File([blob], name, { type: "image/jpeg" }));
    }
    return { images, pageCount: pdf.numPages };
  } finally {
    await task.destroy();
  }
}
