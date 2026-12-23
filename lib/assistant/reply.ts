import { definitions } from "../latex/source.ts";
import { cleanLatex } from "./clean.ts";

export type ReplyPart =
  | { type: "text"; text: string }
  | { type: "code"; code: string; find?: string };

export function parseReply(content: string): ReplyPart[] {
  const parts: ReplyPart[] = [];
  let find: string | undefined;
  let rest = 0;
  const addText = (text: string) => {
    if (text.trim()) parts.push({ type: "text", text: text.trim() });
  };
  for (const match of content.matchAll(/```(\w*)[ \t]*\n([\s\S]*?)\n?```/g)) {
    addText(content.slice(rest, match.index));
    rest = match.index + match[0].length;
    // A lone backslash at the end is left over from a symbol it dropped.
    const code = match[2].replace(/(?<!\\)\\\s*$/, "").trimEnd();
    if (match[1] === "find") {
      find = code.trim() || undefined;
    } else if (code.trim() && !/^(?:none|null)$/.test(code.trim())) {
      parts.push({
        type: "code",
        code: cleanLatex(code),
        ...(find && { find }),
      });
      find = undefined;
    }
  }
  addText(content.slice(rest));
  return parts;
}

const HAS_TEXT_OR_DELIMITERS =
  /\$|\\[[(]|\\(?:(?:sub)*section|paragraph|text(?:bf|it|tt)|emph|underline|item|noindent|maketitle|(?:re)?newcommand|label|ref|cite)\b|\\begin\{(?!(?:[pbBvV]?matrix|cases|array|aligned|gathered|split)\})|(?:^|\s)[A-Za-z]{2,}(?:\s+[A-Za-z]{2,}){2}/;

/** The code, along with the bodies of the document's commands that it uses. */
function withBodies(code: string, source: string) {
  const commands = definitions(source);
  const used = new Set<string>();
  let all = code;
  const read = (text: string) => {
    for (const [, name] of text.matchAll(/\\([a-zA-Z]+)/g)) {
      const body = commands.get(name);
      if (body === undefined || used.has(name)) continue;
      used.add(name);
      all += `\n${body}`;
      read(body);
    }
  };
  read(code);
  return all;
}

export const withDelimiters = (code: string, source: string) =>
  HAS_TEXT_OR_DELIMITERS.test(withBodies(code, source))
    ? code
    : `$$\n${code}\n$$`;

export interface Edit {
  kind: "insert" | "replace" | "selection" | "document";
  from: number;
  to: number;
  text: string;
}

const plainHyphens = (text: string) => text.replace(/[\u2010\u2011]/g, "-");

export function locate(source: string, find: string) {
  const pattern = plainHyphens(find)
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  if (!pattern) return null;
  const matches = [...plainHyphens(source).matchAll(new RegExp(pattern, "g"))];
  return matches.length === 1
    ? { from: matches[0].index, to: matches[0].index + matches[0][0].length }
    : null;
}

/**
 * The AI is asked to put what it's replacing in a find block, but sometimes
 * gives the old and new versions as two ordinary blocks. If the first is
 * already in the document, it's the old version.
 */
export function markReplacements(reply: string, source: string) {
  const marked = reply.replace(
    /```latex\n([\s\S]*?)\n?```((?:(?!```)[\s\S])*)(?=```latex\n)/g,
    (match, code: string, between: string) =>
      locate(source, code) ? `\`\`\`find\n${code}\n\`\`\`${between}` : match,
  );
  return marked.includes("```find\n")
    ? marked.replace(
        /^[*_#\s]*(?:find|replace|replacement|original|current|old|new|before|after)\b[^\n`]{0,60}:[*_ ]*\n+(?=```)/gim,
        "",
      )
    : reply;
}

const MATHS_ENV =
  /\\(begin|end)\{(?:equation|align|gather|multline|eqnarray|flalign|alignat|displaymath|math)\*?\}/g;

export function isInMaths(source: string, pos: number) {
  const before = source.slice(0, pos).replace(/\\\$/g, "  ");
  const lastEnv = [...before.matchAll(MATHS_ENV)].at(-1);
  if (lastEnv?.[1] === "begin") return true;
  if (before.lastIndexOf("\\[") > before.lastIndexOf("\\]")) return true;
  const paragraph = before.slice(before.search(/(?:(?!\n[ \t]*\n)[\s\S])*$/));
  return (paragraph.match(/\$\$|\$/g) ?? []).length % 2 === 1;
}

export function planEdit(
  source: string,
  selection: { from: number; to: number },
  code: string,
  find?: string,
): Edit | null {
  code = code.trim();
  if (code.includes("\\documentclass")) {
    return code.includes("\\end{document}")
      ? { kind: "document", from: 0, to: source.length, text: code }
      : null;
  }

  const { from, to } = selection;
  const isSelected = to > from;
  if (find) {
    const selected = source.slice(from, to).trim();
    const target =
      locate(source, find) ??
      // The text is there more than once, but this one is still selected.
      (isSelected && selected === find.trim() ? { from, to } : null);
    if (target) return { kind: "replace", ...target, text: code };
  }
  if (isSelected) return { kind: "selection", from, to, text: code };

  const begin = source.indexOf("\\begin{document}");
  const bodyStart = begin < 0 ? 0 : begin + "\\begin{document}".length;
  const end = source.indexOf("\\end{document}", bodyStart);
  const bodyEnd = end < 0 ? source.length : end;
  // A cursor at the very start usually means nobody has placed it yet.
  const inBody = from > 0 && from >= bodyStart && from <= bodyEnd;
  let pos = inBody ? from : bodyEnd;

  const text = isInMaths(source, pos) ? code : withDelimiters(code, source);
  const isBlock = /^(?:\\begin|\\\[|\$\$|\\(?:sub)*section)/.test(text);
  if (inBody && !isBlock && !text.includes("\n")) {
    return { kind: "insert", from: pos, to: pos, text };
  }

  if (inBody) {
    const lineEnd = source.indexOf("\n", pos);
    pos = Math.min(bodyEnd, lineEnd < 0 ? source.length : lineEnd);
  }
  const lineStart = source.lastIndexOf("\n", pos - 1) + 1;
  const isBlankLine = !source.slice(lineStart, pos).trim();
  const before = isBlankLine ? "" : isBlock ? "\n" : "\n\n";
  const after = pos < source.length && source[pos] !== "\n" ? "\n" : "";
  return {
    kind: "insert",
    from: pos,
    to: pos,
    text: `${before}${text}${after}`,
  };
}
