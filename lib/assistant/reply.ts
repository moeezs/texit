import { addPackages, missingPackages } from "../tex/packages.ts";

interface Block {
  isFind: boolean;
  code: string;
}

/** What the AI said, and its code. Anything it writes after the code is dropped. */
export function parseReply(content: string) {
  const [text] = content.split("```", 1);
  // Each block runs from its label to the next fence, so a missing or extra
  // fence can't turn the rest of the reply inside out.
  const pattern = /```(?:find|latex)\n/.test(content)
    ? /```(find|latex)\n([\s\S]*?)(?=```|$)/g
    : /```(\w*)\n([\s\S]*?)(?:```|$)/g;
  const blocks = [...content.matchAll(pattern)]
    .map(([, label, code]) => ({
      isFind: label === "find",
      code: label === "find" ? code.trim() : cleanLatex(code),
    }))
    .filter(({ code }) => code);
  return { text: text.trim(), blocks };
}

/** Fixes characters the AI types as in ordinary text, which LaTeX misreads. */
const cleanLatex = (code: string) =>
  code
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/[\u00a0\u2009\u202f]/g, " ")
    .replace(/(?<=\s)~(?=\d)/g, "$\\sim$")
    .replace(/(\d) ?%(?=[\s.,;)}]|$)/gm, "$1\\%")
    .trim();

function locate(source: string, find: string, near: number) {
  const pattern = find
    .replace(/[\u2010\u2011]/g, "-")
    .split(/\s+/)
    .map((word) =>
      word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/-/g, "[-\u2010\u2011]"),
    )
    .join("\\s+");
  const matches = [...source.matchAll(new RegExp(pattern, "g"))];
  const match =
    matches.length === 1 ? matches[0] : matches.find((m) => m.index === near);
  return match && { from: match.index, to: match.index + match[0].length };
}

/** On a line of its own, after the line that the cursor is on. */
function insertAt(source: string, cursor: number, code: string) {
  const begin = source.indexOf("\\begin{document}");
  const start = begin < 0 ? 0 : begin + "\\begin{document}".length;
  const last = source.lastIndexOf("\\end{document}");
  const end = last < start ? source.length : last;
  // A cursor at the very start usually means nobody has placed it yet.
  const inBody = cursor > 0 && cursor >= start && cursor < end;
  const lineEnd = source.indexOf("\n", cursor);
  const pos = inBody && lineEnd >= 0 ? Math.min(lineEnd, end) : end;
  const before = pos > 0 && source[pos - 1] !== "\n" ? "\n" : "";
  const after = pos < source.length && source[pos] !== "\n" ? "\n" : "";
  return { from: pos, to: pos, text: `${before}${code}${after}` };
}

/**
 * The document with a reply's changes made, or null if they don't fit it any
 * more. `selected` is the text that the reply was asked to change.
 */
export function applyReply(
  source: string,
  cursor: number,
  blocks: Block[],
  selected = "",
) {
  if (blocks.length === 1 && blocks[0].code.includes("\\documentclass")) {
    const { code } = blocks[0];
    return code.includes("\\end{document}")
      ? { source: code, at: 0, made: 1, total: 1 }
      : null;
  }

  const hasFinds = blocks.some(({ isFind }) => isFind);
  const changes: { find: string; code: string }[] = [];
  let find = selected.trim();
  blocks.forEach(({ isFind, code }, i) => {
    // Some replies give the old and new versions without labelling the old one.
    const isOld =
      isFind ||
      (!hasFinds &&
        !find &&
        i < blocks.length - 1 &&
        locate(source, code, cursor));
    if (isOld) {
      find = code;
    } else {
      if (find !== code) changes.push({ find, code });
      find = "";
    }
  });

  const replacements = changes.filter((change) => change.find);
  const wanted = replacements.length ? replacements : changes.slice(0, 1);
  const edits: { from: number; to: number; text: string }[] = [];
  for (const { find, code } of wanted) {
    const place = find && locate(source, find, cursor);
    const edit = place
      ? { ...place, text: code }
      : find
        ? null
        : insertAt(source, cursor, code);
    if (edit && !edits.some((e) => edit.from < e.to && e.from < edit.to)) {
      edits.push(edit);
    }
  }
  if (!edits.length) return null;

  const made = edits.length;
  const at = Math.min(...edits.map(({ from }) => from));
  const packages = addPackages(
    source,
    missingPackages(source, edits.map(({ text }) => text).join("\n")),
  );
  if (packages && packages.from <= at) edits.push(packages);
  const result = edits
    .toSorted((a, b) => b.from - a.from)
    .reduce(
      (text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to),
      source,
    );
  return { source: result, at, made, total: wanted.length };
}

/** The smallest single edit that turns one text into the other. */
export function difference(before: string, after: string) {
  let from = 0;
  const shortest = Math.min(before.length, after.length);
  while (from < shortest && before[from] === after[from]) from++;
  let same = 0;
  while (
    same < shortest - from &&
    before.at(-1 - same) === after.at(-1 - same)
  ) {
    same++;
  }
  return {
    from,
    to: before.length - same,
    text: after.slice(from, after.length - same),
  };
}
