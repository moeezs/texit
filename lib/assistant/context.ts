export interface OpenDocument {
  source: string;
  from: number;
  to: number;
  problem?: string;
}

const MAX_PROBLEM_CHARS = 300;

export function toOpenDocument(value: unknown): OpenDocument | null {
  const { source, from, to, problem } = (value ?? {}) as Record<
    string,
    unknown
  >;
  if (typeof source !== "string" || !source.trim()) return null;
  const clamp = (n: unknown) =>
    Number.isInteger(n) ? Math.min(source.length, Math.max(0, n as number)) : 0;
  return {
    source,
    from: Math.min(clamp(from), clamp(to)),
    to: Math.max(clamp(from), clamp(to)),
    ...(typeof problem === "string" &&
      problem.trim() && {
        problem: problem.trim().slice(0, MAX_PROBLEM_CHARS),
      }),
  };
}

const COMMON_WORDS = new Set(
  "about adding again also another because better could every fixed from have into just like make more please point points section should shorten shorter some text than that their them then there these they this what when where which with word words would write your".split(
    " ",
  ),
);
const NEARBY_CHARS = 400;

/** The place that the request seems to be about, going by its rarer words. */
function findTopic(source: string, start: number, request: string) {
  const words = new Set(
    (request.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []).filter(
      (word) => !COMMON_WORDS.has(word),
    ),
  );
  const text = source.toLowerCase();
  const hits = [...words].flatMap((word) => {
    const found = [
      ...text.matchAll(
        new RegExp(`(?<![\\p{L}\\d])${word}(?![\\p{L}\\d])`, "gu"),
      ),
    ].filter(({ index }) => index >= start);
    return found.map(({ index }) => ({
      word,
      index,
      weight: 1 / found.length,
    }));
  });
  let best: { index: number; score: number } | null = null;
  for (const { index } of hits) {
    const near = new Map(
      hits
        .filter((hit) => hit.index >= index && hit.index < index + NEARBY_CHARS)
        .map((hit) => [hit.word, hit.weight]),
    );
    const score = [...near.values()].reduce((a, b) => a + b, 0);
    if (!best || score > best.score) best = { index, score };
  }
  return best?.index;
}

function startOfLine(source: string, line: number) {
  let pos = 0;
  for (let i = 1; i < line; i++) pos = source.indexOf("\n", pos) + 1 || pos;
  return pos;
}

const problemLine = (problem = "") =>
  Number(problem.match(/^Line (\d+):/)?.[1] ?? 0);

function excerptOf(
  source: string,
  { from, to }: { from: number; to: number },
  min: number,
  maxChars: number,
) {
  const spare = Math.max(0, maxChars - (to - from));
  const before = Math.min(
    from - min,
    Math.max(spare / 2, spare - (source.length - to)),
  );
  let start = Math.floor(from - before);
  let end = Math.floor(Math.min(source.length, to + spare - before));
  if (start > min) {
    const line = source.indexOf("\n", start - 1) + 1;
    if (line > 0 && line <= from) start = line;
  }
  if (end < source.length) {
    const line = source.lastIndexOf("\n", end);
    if (line >= to) end = line;
  }
  return { start, end };
}

const MAX_PREAMBLE_SHARE = 0.35;

function shortenPreamble(preamble: string, maxChars: number) {
  const lines = preamble
    .split("\n")
    .filter((line) => line.trim() && !line.trim().startsWith("%"));
  const whole = lines.join("\n");
  if (whole.length <= maxChars) return whole;
  return lines
    .filter((line) =>
      /\\(?:documentclass|usepackage|(?:re)?newcommand|newtheorem|DeclareMathOperator|def)\b/.test(
        line,
      ),
    )
    .join("\n")
    .slice(0, maxChars);
}

export function describeDocument(
  doc: OpenDocument,
  maxChars: number,
  request = "",
) {
  const { source, from, to, problem } = doc;
  const partial = source.length > maxChars;
  const errorLine = problemLine(problem);

  let start = 0;
  let end = source.length;
  let preamble = "";
  if (partial) {
    const body = Math.max(0, source.indexOf("\\begin{document}"));
    let focus = { from, to };
    if (from === to) {
      const topic =
        findTopic(source, body, request) ??
        (errorLine ? startOfLine(source, errorLine) : undefined);
      if (topic !== undefined) focus = { from: topic, to: topic };
      else if (from === 0) focus = { from: body, to: body };
    }
    const inBody = body > 0 && focus.from >= body;
    if (inBody) {
      preamble = shortenPreamble(
        source.slice(0, body),
        Math.min(
          maxChars * MAX_PREAMBLE_SHARE,
          maxChars - (focus.to - focus.from),
        ),
      );
    }
    ({ start, end } = excerptOf(
      source,
      focus,
      inBody ? body : 0,
      maxChars - preamble.length,
    ));
  }

  let text = source.slice(start, end);
  if (to > from) {
    text = `${source.slice(start, from)}<selected>${source.slice(from, to)}</selected>${source.slice(to, end)}`;
  } else if (from > 0 && from >= start && from <= end) {
    text = `${source.slice(start, from)}<cursor/>${source.slice(from, end)}`;
  }

  const lineAt = (pos: number) => source.slice(0, pos).split("\n").length;
  const intro = partial
    ? `This is only part of my document, lines ${lineAt(start)} to ${lineAt(end)} of ${lineAt(source.length)}:`
    : "This is my document as it stands:";
  const setup = preamble
    ? `This is the main part of my document's preamble:\n<preamble>\n${preamble}\n</preamble>\n`
    : "";
  const badLine = errorLine && source.split("\n")[errorLine - 1]?.trim();
  const error = problem
    ? `\nIt doesn't compile. LaTeX says: ${problem}${badLine ? `\nThat line is: ${badLine.slice(0, MAX_PROBLEM_CHARS)}` : ""}`
    : "";
  return {
    partial,
    text: `${setup}${intro}\n<document>\n${text}\n</document>${error}`,
  };
}
