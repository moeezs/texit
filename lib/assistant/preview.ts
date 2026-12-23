import { missingPackages } from "../tex/packages.ts";
import {
  definitions,
  readArg,
  readOption,
  stripComments,
} from "../latex/source.ts";
import { isInMaths, locate, withDelimiters, type Edit } from "./reply.ts";

const ARGS_OF: Record<string, number> = {
  tabular: 1,
  "tabular*": 2,
  tabularx: 2,
  longtable: 1,
  minipage: 1,
  multicols: 1,
};
const MAX_DEPTH = 5;

/** The environments still open at the end of `text`, which commands may open. */
function openEnvironments(text: string, commands: Map<string, string>) {
  const open: { name: string; begin: string }[] = [];
  const read = (src: string, depth: number) => {
    for (const match of src.matchAll(
      /\\(begin|end)\s*\{([^}]+)\}|\\([a-zA-Z]+)/g,
    )) {
      const [, kind, name, command] = match;
      if (command) {
        const body = commands.get(command);
        if (body && depth < MAX_DEPTH) read(body, depth + 1);
      } else if (kind === "begin") {
        const start = match.index;
        const cursor = { src, pos: start + match[0].length };
        readOption(cursor);
        for (let i = 0; i < (ARGS_OF[name] ?? 0); i++) readArg(cursor);
        open.push({ name, begin: src.slice(start, cursor.pos) });
      } else {
        const last = open.findLastIndex((env) => env.name === name);
        if (last >= 0) open.length = last;
      }
    }
  };
  read(text, 0);
  return open.filter(({ name }) => name !== "document");
}

function startsWithItem(code: string, commands: Map<string, string>) {
  let rest = code;
  for (let i = 0; i < MAX_DEPTH; i++) {
    rest = rest.replace(/^(?:\s|\\vspace\*?\{[^}]*\}|\\small\b)+/, "");
    if (/^\\item(?![a-zA-Z])/.test(rest)) return true;
    const body = commands.get(rest.match(/^\\([a-zA-Z]+)/)?.[1] ?? "");
    if (body === undefined) return false;
    rest = body;
  }
  return false;
}

// Narrow, so that the text is still readable in the chat.
const LAYOUT = String.raw`\pagestyle{empty}\thispagestyle{empty}\parindent=0pt \textwidth=340pt \hsize=\textwidth \columnwidth=\textwidth \linewidth=\textwidth \oddsidemargin=0pt \evensidemargin=0pt \sloppy `;

const ONE_FORMULA =
  /^(?:\$\$(?:(?!\$\$)[\s\S])*\$\$|\\\[(?:(?!\\\[)[\s\S])*\\\]|\\begin\{((?:equation|align|gather|multline)\*?)\}(?:(?!\\begin\{\1\})[\s\S])*\\end\{\1\})$/;

/** A document that shows only this snippet, as it would look in the user's. */
export function previewOf(source: string, code: string, edit: Edit | null) {
  if (code.includes("\\documentclass")) {
    return { tex: code, plain: code, isFormula: false };
  }
  const begin = source.indexOf("\\begin{document}");
  const preamble = begin < 0 ? "" : source.slice(0, begin);
  const at = locate(source, code)?.from ?? edit?.from ?? source.length;
  const inMaths = isInMaths(source, at);
  const text = inMaths ? `$$\n${code}\n$$` : withDelimiters(code, source);

  const commands = definitions(stripComments(preamble));
  const open = inMaths
    ? []
    : openEnvironments(
        stripComments(source.slice(Math.max(0, begin), at)),
        commands,
      );
  const inList = /^(?:itemize|enumerate|description)$/.test(
    open.at(-1)?.name ?? "",
  );
  const isItem = startsWithItem(stripComments(text), commands);
  const body = [
    ...open.map((env) => env.begin),
    inList && !isItem ? "\\item[]" : "",
    !inList && isItem ? `\\begin{itemize}\n${text}\n\\end{itemize}` : text,
    ...open.toReversed().map((env) => `\\end{${env.name}}`),
  ].join("\n");
  const packages = preamble.includes("\\documentclass")
    ? missingPackages(source, code)
        .map((name) => `\\usepackage{${name}}\n`)
        .join("")
    : "";
  const wrap = (layout: string) =>
    `${preamble}${packages}\\begin{document}${layout}\n${body}\n\\end{document}\n`;
  return {
    tex: wrap(/\\documentclass[^{]*\{beamer\}/.test(preamble) ? "" : LAYOUT),
    plain: wrap(""),
    isFormula: ONE_FORMULA.test(text.trim()),
  };
}
