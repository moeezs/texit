/** The document in the editor. `from` and `to` are the cursor or selection. */
export interface OpenDocument {
  source: string;
  from: number;
  to: number;
  /** What LaTeX says is wrong with it. */
  problem?: string;
}

const MAX_PROBLEM_CHARS = 300;

/** Reads an OpenDocument from a request, or null if there isn't a valid one. */
export function toOpenDocument(value: unknown): OpenDocument | null {
  const { source, from, to, problem } = (value ?? {}) as Record<string, unknown>;
  if (typeof source !== "string" || !source.trim()) return null;
  const clamp = (n: unknown) =>
    Number.isInteger(n) ? Math.min(source.length, Math.max(0, n as number)) : 0;
  return {
    source,
    from: Math.min(clamp(from), clamp(to)),
    to: Math.max(clamp(from), clamp(to)),
    ...(typeof problem === "string" &&
      problem.trim() && { problem: problem.trim().slice(0, MAX_PROBLEM_CHARS) }),
  };
}

/** The part of the document to show the AI: whole lines around the cursor. */
function excerptOf({ source, from, to }: OpenDocument, maxChars: number) {
  if (source.length <= maxChars) return { start: 0, end: source.length };
  const spare = Math.max(0, maxChars - (to - from));
  // Whatever one side doesn't need goes to the other.
  const before = Math.min(
    from,
    Math.max(spare / 2, spare - (source.length - to)),
  );
  let start = Math.floor(from - before);
  let end = Math.floor(Math.min(source.length, to + spare - before));
  if (start > 0) {
    const line = source.indexOf("\n", start - 1) + 1;
    if (line > 0 && line <= from) start = line;
  }
  if (end < source.length) {
    const line = source.lastIndexOf("\n", end);
    if (line >= to) end = line;
  }
  return { start, end };
}

/** Describes the document to the AI, marking the selection or the cursor. */
export function describeDocument(doc: OpenDocument, maxChars: number) {
  const { source, from, to, problem } = doc;
  const { start, end } = excerptOf(doc, maxChars);
  const partial = start > 0 || end < source.length;

  let text = source.slice(start, end);
  if (to > from) {
    text = `${source.slice(start, from)}<selected>${source.slice(from, to)}</selected>${source.slice(to, end)}`;
  } else if (from > 0) {
    text = `${source.slice(start, from)}<cursor/>${source.slice(from, end)}`;
  }

  const lineAt = (pos: number) => source.slice(0, pos).split("\n").length;
  const intro = partial
    ? `This is only part of my document, lines ${lineAt(start)} to ${lineAt(end)} of ${lineAt(source.length)}:`
    : "This is my document as it stands:";
  const error = problem ? `\nIt doesn't compile. LaTeX says: ${problem}` : "";
  return {
    partial,
    text: `${intro}\n<document>\n${text}\n</document>${error}`,
  };
}
