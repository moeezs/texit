import { FONT_SETUP } from "./fonts.ts";

const PACKAGES =
  "amsmath,amssymb,amsthm,mathtools,graphicx,xcolor,booktabs,multirow,enumitem,hyperref";

const withFonts = (document: string) =>
  document.replace(
    /^((?:[^%\n]|\\%)*\\begin\{document\})/m,
    (begin) => begin + FONT_SETUP,
  );

/**
 * Makes source into a whole document, so notes without a preamble still
 * compile. Anything added goes on the first line, to keep the line numbers in
 * error messages right. Null if there's nothing to print.
 */
export function toDocument(source: string) {
  if (!source.trim()) return null;
  const has = (command: string) =>
    new RegExp(`^(?:[^%\\n]|\\\\%)*\\\\${command}`, "m").test(source);
  if (has("documentclass")) return withFonts(source);

  const preamble = `\\documentclass{article}\\usepackage{${PACKAGES}}`;
  return withFonts(
    has("begin\\{document\\}")
      ? preamble + source
      : `${preamble}\\begin{document}${source}\n\\end{document}\n`,
  );
}

/** Whether there's anything between \begin{document} and \end{document}. */
export function isBlank(source: string) {
  const body =
    source.match(/\\begin\{document\}([\s\S]*?)(?:\\end\{document\}|$)/)?.[1] ??
    source;
  return !body.replace(/(?<!\\)%.*$/gm, "").trim();
}
