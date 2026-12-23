/** Helpers that read LaTeX source without knowing what it means. */

/** A place in some source. Reading moves it forward. */
export interface Cursor {
  src: string;
  pos: number;
}

export interface Macro {
  args: number;
  /** Set when the first argument is optional. */
  fallback?: string;
  body: string;
}

export class LatexError extends Error {}

// Matched in order, so a % inside verbatim, \verb, a URL or \% is left alone.
const COMMENTS =
  /\\begin\{(verbatim\*?|Verbatim|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}|\\verb\*?([^a-zA-Z\s*])[^\n]*?\2|\\(?:url|href)\s*\{[^{}]*\}|\\[\s\S]|%[^\n]*(?:\n(?![ \t]*\n)[ \t]*)?/g;

export const stripComments = (src: string) =>
  src.replace(COMMENTS, (match, env) =>
    match[0] === "%" || env === "comment" ? "" : match,
  );

/** Matches a sticky pattern at the cursor and moves past it. */
export function take(cursor: Cursor, pattern: RegExp) {
  pattern.lastIndex = cursor.pos;
  const match = pattern.exec(cursor.src);
  if (match) cursor.pos += match[0].length;
  return match;
}

/** Spaces and at most one line break: a blank line ends a paragraph. */
export const skipSpace = (cursor: Cursor) =>
  take(cursor, /[ \t]*(?:\n(?![ \t]*\n)[ \t]*)?/y);

/** The index of the bracket closing the one at `open`, or -1. */
function closing(src: string, open: number) {
  const close = src[open] === "{" ? "}" : "]";
  let depth = 0;
  for (let i = open + 1; i < src.length; i++) {
    if (src[i] === "\\") i++;
    else if (depth === 0 && src[i] === close) return i;
    else if (src[i] === "{") depth++;
    else if (src[i] === "}") depth--;
  }
  return -1;
}

/** A required argument: {a group}, \command or a single character. */
export function readArg(cursor: Cursor): string {
  skipSpace(cursor);
  if (cursor.src[cursor.pos] === "{") {
    const end = closing(cursor.src, cursor.pos);
    const arg = cursor.src.slice(cursor.pos + 1, end < 0 ? undefined : end);
    cursor.pos = end < 0 ? cursor.src.length : end + 1;
    return arg;
  }
  return take(cursor, /\\[a-zA-Z]+|\\?[^\s}]/y)?.[0] ?? "";
}

/** An [optional] argument, or undefined when there isn't one. */
export function readOption(cursor: Cursor): string | undefined {
  const start = cursor.pos;
  skipSpace(cursor);
  const end =
    cursor.src[cursor.pos] === "[" ? closing(cursor.src, cursor.pos) : -1;
  if (end < 0) {
    cursor.pos = start;
    return undefined;
  }
  const option = cursor.src.slice(cursor.pos + 1, end);
  cursor.pos = end + 1;
  return option;
}

/**
 * Splits at a separator, but not inside braces, inside nested environments or
 * at an escaped character such as \&.
 */
export function splitTopLevel(src: string, separator: string): string[] {
  const parts: string[] = [];
  const isCommand = /^\\[a-zA-Z]+$/.test(separator);
  let depth = 0;
  let start = 0;
  let i = 0;
  while (i < src.length) {
    if (
      depth === 0 &&
      src.startsWith(separator, i) &&
      !(isCommand && /[a-zA-Z]/.test(src[i + separator.length] ?? ""))
    ) {
      parts.push(src.slice(start, i));
      i += separator.length;
      start = i;
    } else if (src[i] === "\\") {
      if (src.startsWith("\\begin{", i)) depth++;
      else if (src.startsWith("\\end{", i)) depth = Math.max(0, depth - 1);
      i += 2;
    } else {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth = Math.max(0, depth - 1);
      i++;
    }
  }
  parts.push(src.slice(start));
  return parts;
}

/** Where an environment's matching \end starts, allowing for nesting. */
export function findEnd(src: string, from: number, name: string) {
  const escaped = name.replace("*", "\\*");
  const pattern = new RegExp(`\\\\(begin|end)\\{${escaped}\\}`, "g");
  pattern.lastIndex = from;
  let depth = 1;
  for (let m = pattern.exec(src); m; m = pattern.exec(src)) {
    depth += m[1] === "begin" ? 1 : -1;
    if (depth === 0) return m.index;
  }
  return -1;
}

/** Where the inline maths starting at `from` ends, or -1. */
export function findDollar(src: string, from: number) {
  const blank = src.slice(from).search(/\n[ \t]*\n/);
  const limit = blank < 0 ? src.length : from + blank;
  let depth = 0;
  let first = -1;
  for (let i = from; i < limit; i++) {
    if (src[i] === "\\") i++;
    else if (src[i] === "{") depth++;
    else if (src[i] === "}") depth--;
    else if (src[i] === "$") {
      // A $ inside \text{...} belongs to the text, unless a brace is missing.
      if (depth <= 0) return i;
      if (first < 0) first = i;
    }
  }
  return first;
}

const MAX_EXPANSIONS = 5_000;
const MAX_EXPANDED_LENGTH = 500_000;

/** The document's own \newcommand definitions. */
export class Macros {
  private defined = new Map<string, Macro>();
  private expansions = 0;
  private expandedLength = 0;

  get(name: string) {
    return this.defined.get(name);
  }

  set(name: string, macro: Macro) {
    this.defined.set(name, macro);
  }

  /** Reads a macro's arguments at the cursor, and puts its body there. */
  expandAt(cursor: Cursor, macro: Macro) {
    const args: string[] = [];
    if (macro.fallback !== undefined) {
      args.push(readOption(cursor) ?? macro.fallback);
    }
    while (args.length < macro.args) args.push(readArg(cursor));

    const body = macro.body.replace(/#(\d)/g, (_, n) => args[n - 1] ?? "");
    const rest = cursor.src.slice(cursor.pos);
    // Keeps "\R x" from becoming one longer command.
    const gap = /\\[a-zA-Z]+$/.test(body) && /^[a-zA-Z]/.test(rest) ? " " : "";

    // A command that uses itself would never finish.
    this.expansions++;
    this.expandedLength += body.length;
    if (
      this.expansions > MAX_EXPANSIONS ||
      this.expandedLength > MAX_EXPANDED_LENGTH
    ) {
      throw new LatexError("A \\newcommand in this document never ends.");
    }
    cursor.src = body + gap + rest;
    cursor.pos = 0;
  }

  /** Expands every macro in a piece of maths, ready for KaTeX. */
  expandAll(src: string): string {
    if (this.defined.size === 0) return src;
    const cursor = { src, pos: 0 };
    let out = "";
    while (cursor.pos < cursor.src.length) {
      const text = take(cursor, /[^\\]+|\\(?:[a-zA-Z]+|[^a-zA-Z]|$)/y)![0];
      const macro = text[0] === "\\" && this.defined.get(text.slice(1));
      if (macro) this.expandAt(cursor, macro);
      else out += text;
    }
    return out;
  }
}
