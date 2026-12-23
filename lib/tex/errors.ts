import { packageFor } from "./packages.ts";

export interface TexProblem {
  message: string;
  /** Line of the source, counted from 1. */
  line?: number;
  /** A package that would fix it. */
  addPackage?: string;
}

/** Turns a failed compile into something a person can act on. */
export function explainFailure(
  error: string,
  log: string,
  source: string,
): TexProblem {
  const located = `${error}\n${log}`.match(
    /^\/?(?:[\w./-]*\/)?document\.tex:(\d+): (?! *==>)(.*)$/m,
  );
  const lineCount = source.split("\n").length;
  const number = located ? Math.min(Number(located[1]), lineCount) : undefined;
  // Mistakes can also show up inside a package, with that file's name.
  const raw = (
    located?.[2] ?? error.replace(/^\/\S+?\.\w+:(?:\d+:)? */, "")
  ).trim();
  const at = number ? { line: number } : {};
  let match: RegExpMatchArray | null;

  if (/\(exit code 3\)/.test(raw) || /requires either XeTeX or LuaTeX/.test(raw)) {
    return {
      message:
        "This document needs XeLaTeX or LuaLaTeX, usually for the fontspec package. TeXit only has pdfLaTeX.",
    };
  }
  if (/^Undefined control sequence/.test(raw)) {
    // TeX breaks its copy of the line right after the command.
    const start = log.indexOf(located?.[0] ?? raw);
    const context = log.slice(Math.max(0, start)).split(/^l\.\d+/m);
    const shown = context[1]?.split("\n")[0] ?? "";
    // Inside someone's own command, the culprit is on the line above.
    const inner = [
      ...context[0].matchAll(/^(?:<argument>|\\\S+ .*->).*?(\\[A-Za-z@]+) *$/gm),
    ].at(-1)?.[1];
    const command = inner ?? shown.match(/(\\(?:[A-Za-z@]+|.)) *$/)?.[1];
    if (!command) return { ...at, message: "There's a command LaTeX doesn't know." };
    const name = packageFor(command.slice(1));
    return {
      ...at,
      message: name
        ? `${command} needs the ${name} package.`
        : `LaTeX doesn't know the command ${command}. Check the spelling, or load the package it comes from.`,
      ...(name && { addPackage: name }),
    };
  }
  if ((match = raw.match(/Environment (\S+) undefined/))) {
    const name = packageFor(match[1]);
    return {
      ...at,
      message: name
        ? `The ${match[1]} environment needs the ${name} package.`
        : `LaTeX doesn't know the environment "${match[1]}". Check the spelling, or load the package it comes from.`,
      ...(name && { addPackage: name }),
    };
  }
  if ((match = `${raw}\n${log}`.match(/File [`']([^'`]+)' not found/))) {
    const file = match[1];
    if (/\.(?:sty|cls)$/.test(file)) {
      return {
        ...at,
        message: `There's no ${file.endsWith(".cls") ? "document class" : "package"} called "${file.slice(0, -4)}". Check the spelling.`,
      };
    }
    return {
      ...at,
      message: `This document uses the file "${file}", and TeXit can't add files to a document yet.`,
    };
  }
  if (/Missing \$ inserted/.test(raw)) {
    return {
      ...at,
      message:
        "Something here only works in maths. Put it between $ signs, or write \\_ if you meant an underscore.",
    };
  }
  if ((match = raw.match(/\\begin\{(.+?)\}.* ended by \\end\{(.+?)\}/))) {
    return {
      ...at,
      message:
        match[2] === "document"
          ? `\\begin{${match[1]}} is never closed. Add \\end{${match[1]}}.`
          : `\\begin{${match[1]}} is closed by \\end{${match[2]}}. They need to match.`,
    };
  }
  if (/Missing \} inserted|Runaway argument|File ended while scanning|Paragraph ended before/.test(raw)) {
    return { ...at, message: "A { is never closed. Add the missing }." };
  }
  if (/Too many \}'s|Extra \}/.test(raw)) {
    return { ...at, message: "There's a } without a { before it." };
  }
  if (/Extra alignment tab|Misplaced alignment tab/.test(raw)) {
    return {
      ...at,
      message:
        "There's an & too many here. Add a column to the table, or write \\& for an ordinary &.",
    };
  }
  if (/no legal \\end found/.test(raw + log)) {
    return {
      line: lineCount,
      message: "The document has no \\end{document}, or something before it is never closed.",
    };
  }
  if (/Lonely \\item/.test(raw)) {
    return { ...at, message: "\\item has to be inside a list, such as itemize." };
  }
  if (/There's no line here to end/.test(raw)) {
    return { ...at, message: "\\\\ needs some text before it on the line." };
  }

  const plain = raw
    .replace(/^(?:LaTeX|Package \S+|Class \S+) Error: /, "")
    .replace(/^! /, "");
  return { ...at, message: plain || "LaTeX couldn't make this document." };
}
