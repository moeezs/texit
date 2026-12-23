import { FONT_SETUP } from "./fonts.ts";

const PACKAGES =
  "amsmath,amssymb,amsthm,mathtools,graphicx,xcolor,booktabs,multirow,enumitem,hyperref";

const withFonts = (document: string) =>
  document.replace(
    /^((?:[^%\n]|\\%)*\\begin\{document\})/m,
    (begin) => begin + FONT_SETUP,
  );

/** Adds only to existing lines, so line numbers in errors stay right. */
export function toDocument(source: string) {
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

export function isBlank(source: string) {
  const body =
    source.match(/\\begin\{document\}([\s\S]*?)(?:\\end\{document\}|$)/)?.[1] ??
    source;
  return !body.replace(/(?<!\\)%.*$/gm, "").trim();
}
