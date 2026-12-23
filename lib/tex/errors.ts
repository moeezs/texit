import { packageFor } from "./packages.ts";

export interface TexProblem {
  message: string;
  line?: number;
  addPackage?: string;
}

const UNCLOSED =
  /Missing \} inserted|Runaway argument|File ended while scanning|Paragraph ended before/;

const EXPLANATIONS: [RegExp, string | ((match: RegExpMatchArray) => string)][] =
  [
    [
      /File [`']([^'`]+)\.(sty|cls)' not found/,
      ([, name, type]) =>
        `There's no ${type === "cls" ? "document class" : "package"} called "${name}". Check the spelling.`,
    ],
    [
      /File [`']([^'`]+)' not found/,
      ([, file]) =>
        `This document uses the file "${file}", and TeXit can't add files to a document yet.`,
    ],
    [
      /Missing \$ inserted/,
      "Something here only works in maths. Put it between $ signs, or write \\_ if you meant an underscore.",
    ],
    [
      /\\begin\{(.+?)\}.* ended by \\end\{document\}/,
      ([, name]) => `\\begin{${name}} is never closed. Add \\end{${name}}.`,
    ],
    [
      /\\begin\{(.+?)\}.* ended by \\end\{(.+?)\}/,
      ([, opened, closed]) =>
        `\\begin{${opened}} is closed by \\end{${closed}}. They need to match.`,
    ],
    [UNCLOSED, "A { is never closed. Add the missing }."],
    [/Too many \}'s|Extra \}/, "There's a } without a { before it."],
    [
      /(?:Extra|Misplaced) alignment tab/,
      "There's an & too many here. Add a column to the table, or write \\& for an ordinary &.",
    ],
    [
      /no legal \\end found/,
      "The document has no \\end{document}, or something before it is never closed.",
    ],
    [/Lonely \\item/, "\\item has to be inside a list, such as itemize."],
    [
      /There's no line here to end/,
      "\\\\ needs some text before it on the line.",
    ],
    [
      /\(exit code 3\)|requires either XeTeX or LuaTeX/,
      "This document needs XeLaTeX or LuaLaTeX, usually for the fontspec package. TeXit only has pdfLaTeX.",
    ],
  ];

/** TeX cuts its copy of the source off right after the unknown command. */
function findUnknownCommand(log: string) {
  const [before, after = ""] = log.split(/^l\.\d+/m);
  const inMacro = [
    ...before.matchAll(/^(?:<argument>|\\\S+ .*->).*?(\\[A-Za-z@]+) *$/gm),
  ].at(-1);
  const inSource = after.split("\n")[0].match(/(\\(?:[A-Za-z@]+|.)) *$/);
  return (inMacro ?? inSource)?.[1];
}

function explainUnknown(shown: string, name: string): TexProblem {
  const addPackage = packageFor(name);
  return addPackage
    ? { message: `${shown} needs the ${addPackage} package.`, addPackage }
    : {
        message: `LaTeX doesn't know ${shown}. Check the spelling, or load the package it comes from.`,
      };
}

function explain(error: string, log: string): TexProblem {
  if (error.startsWith("Undefined control sequence")) {
    const command = findUnknownCommand(log.slice(log.indexOf(error)));
    return command
      ? explainUnknown(command, command.slice(1))
      : { message: "There's a command here that LaTeX doesn't know." };
  }
  const environment = error.match(/Environment (\S+) undefined/)?.[1];
  if (environment) {
    return explainUnknown(`the ${environment} environment`, environment);
  }
  for (const [pattern, explanation] of EXPLANATIONS) {
    const match = error.match(pattern);
    if (match) {
      return {
        message:
          typeof explanation === "string" ? explanation : explanation(match),
      };
    }
  }
  return {
    message:
      error.replace(
        /^(?:! )?(?:(?:LaTeX|Package \S+|Class \S+) Error: )?/,
        "",
      ) || "LaTeX couldn't make this document.",
  };
}

/** "Up 30% this year}" hides its } from LaTeX, and the error names a later line. */
function findBarePercent(source: string): TexProblem | null {
  const lines = source.split("\n");
  const index = lines.findIndex((line) => {
    const [, before, after] = line.match(/^((?:[^%\\]|\\.)*\d\s*)%(.*)$/) ?? [];
    return (
      before !== undefined &&
      (before.match(/(?<!\\)\{/g)?.length ?? 0) >
        (before.match(/(?<!\\)\}/g)?.length ?? 0) &&
      after.includes("}")
    );
  });
  return index < 0
    ? null
    : {
        line: index + 1,
        message:
          "The % here hides the rest of the line, including a }. Write \\% for a percent sign.",
      };
}

export function explainFailure(
  error: string,
  log: string,
  source: string,
): TexProblem {
  if (UNCLOSED.test(`${error}\n${log}`)) {
    const percent = findBarePercent(source);
    if (percent) return percent;
  }
  const located = `${error}\n${log}`.match(
    /^\/?document\.tex:(\d+): (?! *==>)(.*)$/m,
  );
  if (!located) {
    return explain(error.replace(/^\/\S+?\.\w+:(?:\d+:)? */, "").trim(), log);
  }
  const line = Math.min(Number(located[1]), source.split("\n").length);
  return { line, ...explain(located[2].trim(), log) };
}
