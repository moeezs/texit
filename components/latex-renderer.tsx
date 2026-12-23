import { useMemo } from "react";
import { renderLatex } from "@/lib/latex/render";

/** Typesets LaTeX source with KaTeX and our own layout. No TeX install. */
export default function LatexRenderer({ content }: { content: string }) {
  const html = useMemo(() => renderLatex(content), [content]);

  if (!content.trim()) {
    return (
      <p className="latex-preview text-muted-foreground">
        This page is blank. Type some LaTeX to fill it.
      </p>
    );
  }

  return (
    <div className="latex-preview" dangerouslySetInnerHTML={{ __html: html }} />
  );
}
