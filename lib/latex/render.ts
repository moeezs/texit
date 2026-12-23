import katex from "katex";
import {
  findDollar,
  findEnd,
  LatexError,
  Macros,
  readArg,
  readOption,
  skipSpace,
  splitTopLevel,
  stripComments,
  take,
  type Cursor,
} from "./source.ts";
import { ACCENTS, IGNORED, SIZES, SYMBOLS, THEOREMS } from "./symbols.ts";

type Align = "left" | "center" | "right";

interface Style {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  mono?: boolean;
  sans?: boolean;
  caps?: boolean;
  raised?: "sup" | "sub";
  size?: number;
  color?: string;
  align?: Align;
}

const PLAIN: Style = {};

/** Commands that style their argument, e.g. \textbf{...}. */
const STYLE_COMMANDS: Record<string, Style> = {
  textbf: { bold: true },
  textit: { italic: true },
  textsl: { italic: true },
  textup: { italic: false },
  textmd: { bold: false },
  textrm: { mono: false, sans: false },
  textsf: { sans: true },
  texttt: { mono: true },
  textsc: { caps: true },
  textnormal: PLAIN,
  underline: { underline: true },
  uline: { underline: true },
  textsuperscript: { raised: "sup" },
  textsubscript: { raised: "sub" },
};

/** Commands that style the rest of their group, e.g. {\bfseries ...}. */
const STYLE_SWITCHES: Record<string, Style> = {
  bf: { bold: true },
  bfseries: { bold: true },
  mdseries: { bold: false },
  it: { italic: true },
  itshape: { italic: true },
  slshape: { italic: true },
  upshape: { italic: false },
  sc: { caps: true },
  scshape: { caps: true },
  tt: { mono: true },
  ttfamily: { mono: true },
  sf: { sans: true },
  sffamily: { sans: true },
  rm: { mono: false, sans: false },
  rmfamily: { mono: false, sans: false },
  centering: { align: "center" },
  raggedright: { align: "left" },
  raggedleft: { align: "right" },
};

const HEADINGS: Record<string, string> = {
  part: "h1",
  chapter: "h1",
  section: "h2",
  subsection: "h3",
  subsubsection: "h4",
};

/** Commands with a starred form that behaves the same, or nearly so. */
const STARRABLE = new Set([
  ...Object.keys(HEADINGS),
  ..."paragraph subparagraph hspace vspace newcommand renewcommand providecommand DeclareMathOperator newtheorem caption cite citep citet ref url".split(
    " ",
  ),
]);

/** Display maths that LaTeX numbers, unless its name ends in *. */
const NUMBERED_MATHS = new Set([
  "equation",
  "align",
  "gather",
  "multline",
  "eqnarray",
  "flalign",
  "alignat",
]);

/** Maths that people sometimes leave outside $$. */
const BARE_MATHS = new Set(
  "matrix pmatrix bmatrix Bmatrix vmatrix Vmatrix smallmatrix cases dcases rcases array darray aligned alignedat gathered split CD".split(
    " ",
  ),
);

/** Environments drawn as their contents, with how many arguments to skip. */
const WRAPPERS: Record<string, { args: number; className?: string }> = {
  quote: { args: 0, className: "latex-quote" },
  quotation: { args: 0, className: "latex-quote" },
  verse: { args: 0, className: "latex-quote" },
  framed: { args: 0, className: "latex-frame" },
  mdframed: { args: 0, className: "latex-frame" },
  tcolorbox: { args: 0, className: "latex-frame" },
  minipage: { args: 1 },
  subfigure: { args: 1 },
  subtable: { args: 1 },
  multicols: { args: 1 },
  "multicols*": { args: 1 },
  spacing: { args: 1 },
  adjustbox: { args: 1 },
  adjustwidth: { args: 2 },
};

const ENUM_COUNTERS = ["enumi", "enumii", "enumiii", "enumiv"];
const ENUM_LABELS = [
  "\\arabic{enumi}.",
  "(\\alph{enumii})",
  "\\roman{enumiii}.",
  "\\Alph{enumiv}.",
];
const BULLETS = ["•", "–", "∗", "·"];

const TABLE_RULE =
  /\s*\\(hline|toprule|midrule|bottomrule|cline|cmidrule)(?![a-zA-Z])(?:\[[^\]]*\])?(?:\([^)]*\))?(?:\{(\d+)-(\d+)\})?/y;

// References can point forwards, so they are filled in at the end. These
// private characters can't be typed into a document; see `document`.
const LINK = /\uE000(\w+)\uE001([^\uE000-\uE002]*)\uE001([^\uE002]*)\uE002/g;

/** A piece of a paragraph. */
type Run = { html: string; style: Style } | "break" | "fill";

/** One stretch of source being turned into paragraphs. */
interface Frame extends Cursor {
  blocks: string[];
  runs: Run[];
  /** The styles to go back to when a { group } closes. */
  groups: Style[];
}

interface Target {
  /** TeX, such as "2.1". */
  number: string;
  kind: string;
}

interface Column {
  align: Align;
  width?: string;
  left?: boolean;
  right?: boolean;
}

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Documents can come from anyone, so they may only link to ordinary URLs. */
const isSafeUrl = (url: string) => /^(?:https?:\/\/|mailto:)/i.test(url);

const KATEX_OPTIONS = {
  strict: false,
  trust: ({ command, protocol }: { command: string; protocol?: string }) =>
    (command === "\\href" || command === "\\url") &&
    ["http", "https", "mailto"].includes(protocol ?? ""),
} as const;

// The page is typeset again on every keystroke, and most of its maths is the
// same as last time.
const mathsCache = new Map<string, string | null>();
const MATHS_CACHE_SIZE = 3_000;

/** Null when `strict` and KaTeX can't read it. */
function typesetMaths(tex: string, display: boolean, strict = false) {
  const key = `${display}${strict}${tex}`;
  let html = mathsCache.get(key);
  if (html === undefined) {
    try {
      html = katex.renderToString(tex, {
        ...KATEX_OPTIONS,
        displayMode: display,
        throwOnError: strict,
        errorColor: "var(--pen)",
      });
    } catch {
      html = strict ? null : problem(tex, "This maths can’t be read");
    }
    if (mathsCache.size >= MATHS_CACHE_SIZE) mathsCache.clear();
    mathsCache.set(key, html);
  }
  return html;
}

/** Source we couldn't use, shown in red where it was written. */
const problem = (source: string, reason: string) =>
  `<span class="latex-error" title="${escapeHtml(reason)}">${escapeHtml(source)}</span>`;

const EM_PER_UNIT: Record<string, number> = {
  pt: 0.1,
  em: 1,
  ex: 0.43,
  mm: 0.285,
  cm: 2.845,
  in: 7.227,
  "\\baselineskip": 1.2,
};

/** A TeX length as CSS. In em, so it scales with the page. */
function cssLength(tex: string): string | undefined {
  const match = tex
    .trim()
    .match(
      /^(-?[\d.]*)\s*(pt|em|ex|mm|cm|in|\\(?:text|line|column)width|\\baselineskip)/,
    );
  if (!match) return undefined;
  const amount = match[1] === "" ? 1 : match[1] === "-" ? -1 : Number(match[1]);
  if (!Number.isFinite(amount)) return undefined;
  return match[2].endsWith("width")
    ? `${+(amount * 100).toFixed(2)}%`
    : `${+(amount * EM_PER_UNIT[match[2]]).toFixed(3)}em`;
}

const spanOf = (tex: string) => Math.min(100, Math.max(1, parseInt(tex) || 1));

function formatCounter(format: string, n: number) {
  if (format === "arabic" || n < 1) return String(n);
  let text = "";
  if (format.toLowerCase() === "alph") {
    text = String.fromCharCode(96 + (((n - 1) % 26) + 1));
  } else {
    const numerals: [number, string][] = [
      [1000, "m"],
      [900, "cm"],
      [500, "d"],
      [400, "cd"],
      [100, "c"],
      [90, "xc"],
      [50, "l"],
      [40, "xl"],
      [10, "x"],
      [9, "ix"],
      [5, "v"],
      [4, "iv"],
      [1, "i"],
    ];
    let left = Math.min(n, 3999);
    for (const [value, numeral] of numerals) {
      while (left >= value) {
        text += numeral;
        left -= value;
      }
    }
  }
  return /^[A-Z]/.test(format) ? text.toUpperCase() : text;
}

const isBlank = (run: Run) =>
  run === "break" || (run !== "fill" && !run.html.trim());

function runHtml({ html, style }: Exclude<Run, string>) {
  if (!html.trim()) return html;
  const css = [
    style.size && `font-size:${style.size}em`,
    style.color && `color:${style.color}`,
  ].filter(Boolean);
  if (style.mono) html = `<code>${html}</code>`;
  if (style.sans) html = `<span class="latex-sans">${html}</span>`;
  if (style.caps) html = `<span class="latex-caps">${html}</span>`;
  if (style.underline) html = `<u>${html}</u>`;
  if (style.italic) html = `<em>${html}</em>`;
  if (style.bold) html = `<strong>${html}</strong>`;
  if (style.raised) html = `<${style.raised}>${html}</${style.raised}>`;
  if (css.length) html = `<span style="${css.join(";")}">${html}</span>`;
  return html;
}

function runsHtml(runs: Run[]) {
  const lines: string[][] = [[""]];
  for (const run of runs) {
    const line = lines[lines.length - 1];
    if (run === "break") lines.push([""]);
    else if (run === "fill") line.push("");
    else line[line.length - 1] += runHtml(run);
  }
  let html = "";
  lines.forEach((parts, i) => {
    // \hfill pushes what surrounds it to the two edges.
    const isRow = parts.length > 1;
    if (isRow) {
      const cells = parts.map((part) => `<span>${part}</span>`).join("");
      html += `<span class="latex-fill">${cells}</span>`;
    } else {
      html += parts[0];
      if (i < lines.length - 1) html += "<br/>";
    }
  });
  return html;
}

class Renderer {
  private frame: Frame = { src: "", pos: 0, blocks: [], runs: [], groups: [] };
  private style = PLAIN;
  private macros = new Macros();
  private info: Record<string, string | undefined> = {};
  private colors = new Map<string, string>();

  private counters = new Map<string, number>();
  /** Counters that restart with another, and carry its number: 2.1 */
  private within = new Map([
    ["section", "chapter"],
    ["subsection", "section"],
    ["subsubsection", "subsection"],
  ]);
  private inAppendix = false;
  private inSubequations = false;

  private theorems = new Map<
    string,
    { title: string; counter?: string; upright: boolean }
  >();
  private newTheoremsUpright = false;

  /** What a \label here would name. */
  private target: Target = { number: "", kind: "" };
  private labels = new Map<string, Target>();
  private citations = new Map<string, string>();
  private footnotes: string[] = [];
  private contents: string[] = [];
  private floatKind = "figure";
  private bulletDepth = 0;
  private enumDepth = 0;

  document(source: string): string {
    const src = stripComments(
      source.replace(/\r\n?/g, "\n").replace(/[\uE000-\uE002]/g, ""),
    );
    const begin = src.indexOf("\\begin{document}");
    let body = src;
    if (begin >= 0) {
      // The preamble prints nothing, but it can define things.
      this.read(src.slice(0, begin));
      body = src.slice(begin + "\\begin{document}".length);
    }
    const end = body.indexOf("\\end{document}");
    if (end >= 0) body = body.slice(0, end);

    let html = this.blocks(body);
    if (this.footnotes.length) {
      html += `<ol class="latex-footnotes">${this.footnotes.join("")}</ol>`;
    }
    // Twice, because the contents hold headings that may hold references.
    return this.fillLinks(this.fillLinks(html));
  }

  // ----- Running over source -----

  private read(src: string, lead?: string): Frame {
    const outer = this.frame;
    const style = this.style;
    const frame: Frame = { src, pos: 0, blocks: [], runs: [], groups: [] };
    if (lead) frame.runs.push({ html: lead, style: PLAIN });
    this.frame = frame;
    while (frame.pos < frame.src.length) this.step(frame);
    this.frame = outer;
    this.style = style;
    return frame;
  }

  /** Paragraphs and other blocks. `lead` starts the first paragraph. */
  private blocks(src: string, lead?: string): string {
    const frame = this.read(src, lead);
    this.endParagraph(frame);
    return frame.blocks.join("");
  }

  /** Text for the middle of a line, such as a table cell. */
  private inline(src: string, style = this.style): string {
    const outer = this.style;
    this.style = style;
    const frame = this.read(src.trim());
    this.style = outer;
    if (frame.blocks.length === 0) return runsHtml(frame.runs);
    this.endParagraph(frame);
    return frame.blocks.join("");
  }

  private step(frame: Frame) {
    const char = frame.src[frame.pos];
    if (char === "\\") return this.command(frame);
    if (char === "$") return this.dollar(frame);

    const space = take(frame, /\s+/y);
    if (space) {
      if (/\n[ \t]*\n/.test(space[0])) this.endParagraph(frame);
      else this.print(" ");
      return;
    }

    const text = take(frame, /[^\\${}~`'\-\s]+/y);
    if (text) return this.print(escapeHtml(text[0]));

    if (!this.style.mono) {
      const mark = take(frame, /---?|``|''|`|'/y);
      if (mark) {
        const marks: Record<string, string> = {
          "---": "—",
          "--": "–",
          "``": "“",
          "''": "”",
          "`": "‘",
          "'": "’",
        };
        return this.print(marks[mark[0]]);
      }
    }

    frame.pos++;
    if (char === "{") frame.groups.push(this.style);
    else if (char === "}") this.style = frame.groups.pop() ?? this.style;
    else this.print(char === "~" ? "&nbsp;" : char);
  }

  private print(html: string) {
    const { runs } = this.frame;
    const last = runs[runs.length - 1];
    if (typeof last === "object" && last.style === this.style)
      last.html += html;
    else runs.push({ html, style: this.style });
  }

  private endParagraph(frame = this.frame) {
    const { runs } = frame;
    while (runs.length && isBlank(runs[runs.length - 1])) runs.pop();
    while (runs.length && isBlank(runs[0])) runs.shift();
    if (runs.length === 0) return;
    const last = runs.findLast((run) => typeof run === "object");
    const align = this.style.align ?? last?.style.align;
    frame.blocks.push(
      `<p${align ? ` class="latex-${align}"` : ""}>${runsHtml(runs)}</p>`,
    );
    frame.runs = [];
  }

  private block(html: string) {
    this.endParagraph();
    this.frame.blocks.push(html);
  }

  /** Styles the next argument, which is then read like any other text. */
  private styleArgument(frame: Frame, change: Style) {
    const style = change === PLAIN ? PLAIN : { ...this.style, ...change };
    skipSpace(frame);
    if (take(frame, /\{/y)) {
      frame.groups.push(this.style);
      this.style = style;
    } else {
      this.print(this.inline(readArg(frame), style));
    }
  }

  // ----- Maths -----

  private maths(tex: string, display: boolean) {
    const expanded = this.macros
      .expandAll(tex)
      .replace(/\\label\s*\{([^{}]*)\}/g, (_, key) => {
        this.labels.set(escapeHtml(key.trim()), this.target);
        return "";
      })
      .replace(/\\qedhere(?![a-zA-Z])/g, "");
    return typesetMaths(expanded, display) ?? "";
  }

  private displayMaths(tex: string) {
    this.block(`<div class="latex-math-block">${this.maths(tex, true)}</div>`);
  }

  private dollar(frame: Frame) {
    const display = frame.src[frame.pos + 1] === "$";
    const start = frame.pos + (display ? 2 : 1);
    const end = display
      ? frame.src.indexOf("$$", start)
      : findDollar(frame.src, start);
    if (end < 0) {
      frame.pos = start;
      this.print(problem(display ? "$$" : "$", "This maths is never closed"));
      return;
    }
    const tex = frame.src.slice(start, end);
    frame.pos = end + (display ? 2 : 1);
    if (display) this.displayMaths(tex);
    else this.print(this.maths(tex, false));
  }

  /** Numbers equations here rather than in KaTeX, so that \ref can use them. */
  private numberedMaths(name: string, inner: string) {
    const base = name.replace("*", "");
    const starred = base !== name;
    let columns = "";
    if (base === "alignat") {
      const cursor = { src: inner, pos: 0 };
      columns = `{${readArg(cursor)}}`;
      inner = inner.slice(cursor.pos);
    }

    const oneNumber = base === "equation" || base === "multline";
    const rows = oneNumber ? [inner] : splitTopLevel(inner, "\\\\");
    if (rows.length > 1 && !rows[rows.length - 1].trim()) rows.pop();

    const numbered = rows.map((row) => {
      const tag = row.match(/\\tag\*?\s*\{([^{}]*)\}/);
      const skip = starred || /\\(?:nonumber|notag)(?![a-zA-Z])/.test(row);
      const target = this.target;
      let suffix = "";
      if (tag) {
        this.target = { number: tag[1], kind: "equation" };
      } else if (!skip) {
        this.countUp("equation");
        const number = this.numberOf("equation");
        this.target = { number, kind: "equation" };
        suffix = `\\tag{${number}}`;
      }
      const withoutLabels = row
        .replace(/\\label\s*\{([^{}]*)\}/g, (_, key) => {
          this.labels.set(escapeHtml(key.trim()), this.target);
          return "";
        })
        .replace(/\\(?:nonumber|notag)(?![a-zA-Z])/g, "");
      this.target = target;
      const cells = splitTopLevel(withoutLabels, "&");
      const aligned =
        base === "eqnarray" && cells.length === 3
          ? `${cells[0]}&${cells[1]}${cells[2]}`
          : withoutLabels;
      return aligned + suffix;
    });

    // KaTeX has no multline, eqnarray or flalign, but these come close.
    const env =
      base === "multline"
        ? "gather*"
        : base === "eqnarray" || base === "flalign"
          ? "align*"
          : `${base}*`;
    this.displayMaths(
      `\\begin{${env}}${columns}${numbered.join("\\\\")}\\end{${env}}`,
    );
  }

  // ----- Counters and references -----

  private countUp(counter: string) {
    this.setCounter(counter, (this.counters.get(counter) ?? 0) + 1);
  }

  private setCounter(counter: string, value: number) {
    this.counters.set(counter, value);
    for (const [child, parent] of this.within) {
      if (parent === counter) this.setCounter(child, 0);
    }
  }

  /** The number as printed, honouring \renewcommand{\thesection}{...}. */
  private numberOf(counter: string): string {
    const custom = this.macros.get(`the${counter}`);
    if (custom) return this.fillCounters(custom.body);
    const n = this.counters.get(counter) ?? 0;
    if (counter === "equation" && this.inSubequations) {
      return `${this.numberOf("parentequation")}${formatCounter("alph", n)}`;
    }
    const parent = this.within.get(counter);
    const inChapter = parent !== "chapter" || this.counters.get("chapter");
    if (parent && inChapter) return `${this.numberOf(parent)}.${n}`;
    const lettered =
      this.inAppendix &&
      counter === (this.counters.get("chapter") ? "chapter" : "section");
    return formatCounter(lettered ? "Alph" : "arabic", n);
  }

  /** Replaces \alph{enumi} and \thesection with their values. */
  private fillCounters(tex: string): string {
    return tex
      .replace(
        /\\(arabic|alph|Alph|roman|Roman)\s*\{(\w+)\}/g,
        (_, format, counter) =>
          formatCounter(format, this.counters.get(counter) ?? 0),
      )
      .replace(/\\the([a-z]+)/g, (_, counter) => this.numberOf(counter));
  }

  private link(type: string, key: string, note = "") {
    return `\uE000${type}\uE001${escapeHtml(key)}\uE001${note}\uE002`;
  }

  private fillLinks(html: string) {
    return html.replace(LINK, (_, type: string, key: string, note: string) => {
      if (type === "contents") {
        return this.contents.length
          ? `<h2 class="latex-section">Contents</h2><ul class="latex-contents">${this.contents.join("")}</ul>`
          : "";
      }
      if (type === "cite") {
        const numbers = key.split(",").map((part) => {
          const name = part.trim();
          return (
            this.citations.get(name) ??
            problem("?", `There is no \\bibitem{${name}}`)
          );
        });
        return `[${[...numbers, ...(note ? [note] : [])].join(", ")}]`;
      }
      const target = this.labels.get(key);
      if (!target) return problem("??", `There is no \\label{${key}}`);
      const number = this.inline(target.number, PLAIN);
      if (type === "eqref") return `(${number})`;
      if (type === "ref") return number;
      const shown = target.kind === "equation" ? `(${number})` : number;
      const kind =
        type === "Named"
          ? target.kind.charAt(0).toUpperCase() + target.kind.slice(1)
          : target.kind;
      return kind ? `${kind}&nbsp;${shown}` : shown;
    });
  }

  // ----- Commands -----

  private command(frame: Frame) {
    const verb = take(frame, /\\verb\*?([^a-zA-Z\s*])([^\n]*?)\1/y);
    if (verb) return this.print(`<code>${escapeHtml(verb[2])}</code>`);

    const word = take(frame, /\\([a-zA-Z@]+)/y);
    if (!word) return this.symbolCommand(frame);

    const name = word[1];
    const starred = STARRABLE.has(name) && Boolean(take(frame, /\*/y));

    if (name === "begin") return this.environment(frame);
    if (name === "end") {
      return this.print(
        problem(`\\end{${readArg(frame)}}`, "There is no \\begin for this"),
      );
    }

    const macro = this.macros.get(name);
    if (macro) {
      skipSpace(frame);
      return this.macros.expandAt(frame, macro);
    }

    if (Object.hasOwn(STYLE_COMMANDS, name)) {
      return this.styleArgument(frame, STYLE_COMMANDS[name]);
    }
    if (name === "emph") {
      return this.styleArgument(frame, { italic: !this.style.italic });
    }
    skipSpace(frame);
    if (Object.hasOwn(STYLE_SWITCHES, name)) {
      this.style = { ...this.style, ...STYLE_SWITCHES[name] };
      return;
    }
    if (Object.hasOwn(SIZES, name)) {
      this.style = { ...this.style, size: SIZES[name] };
      return;
    }
    if (Object.hasOwn(SYMBOLS, name)) return this.print(SYMBOLS[name]);
    if (Object.hasOwn(ACCENTS, name)) return this.accent(frame, name);
    if (Object.hasOwn(HEADINGS, name)) {
      return this.heading(frame, name, starred);
    }
    if (Object.hasOwn(IGNORED, name)) {
      if (IGNORED[name] > 0) readOption(frame);
      for (let i = 0; i < IGNORED[name]; i++) {
        readArg(frame);
        readOption(frame);
      }
      return;
    }
    if (this.define(frame, name, starred)) return;
    this.otherCommand(frame, name);
  }

  private symbolCommand(frame: Frame) {
    const char = frame.src[frame.pos + 1] ?? "\\";
    frame.pos += 2;
    switch (char) {
      case "\\": {
        take(frame, /\*/y);
        this.frame.runs.push("break");
        const gap = take(frame, /\s*\[([^\]]*)\]/y);
        const height = gap && cssLength(gap[1]);
        if (height && !height.startsWith("-")) {
          this.print(
            `<span class="latex-gap" style="height:${height}"></span>`,
          );
        }
        return;
      }
      case "[":
      case "(": {
        const close = char === "[" ? "\\]" : "\\)";
        const end = frame.src.indexOf(close, frame.pos);
        if (end < 0) {
          return this.print(problem(`\\${char}`, "This maths is never closed"));
        }
        const tex = frame.src.slice(frame.pos, end);
        frame.pos = end + 2;
        if (char === "[") this.displayMaths(tex);
        else this.print(this.maths(tex, false));
        return;
      }
      case ",":
      case ":":
      case ";":
        return this.print("&thinsp;");
      case " ":
      case "\n":
        return this.print(" ");
      case "-":
        return this.print("&shy;");
      case "!":
      case "/":
      case "@":
        return;
      default:
        if (Object.hasOwn(ACCENTS, char)) return this.accent(frame, char);
        this.print(escapeHtml(char));
    }
  }

  private accent(frame: Frame, name: string) {
    const letter = readArg(frame).replace(/^\\([ij])$/, "$1");
    this.print(
      escapeHtml((letter.slice(0, 1) + ACCENTS[name]).normalize("NFC")) +
        escapeHtml(letter.slice(1)),
    );
  }

  /** Commands that define something and print nothing. */
  private define(frame: Frame, name: string, starred: boolean): boolean {
    switch (name) {
      case "newcommand":
      case "renewcommand":
      case "providecommand": {
        const command = readArg(frame).trim().replace(/^\\/, "");
        const args = Number(readOption(frame) ?? 0) || 0;
        const fallback = readOption(frame);
        const body = readArg(frame);
        if (name !== "providecommand" || !this.macros.get(command)) {
          this.macros.set(command, { args, fallback, body });
        }
        return true;
      }
      case "def": {
        const command = readArg(frame).replace(/^\\/, "");
        const params = take(frame, /(?:#\d)*/y)![0];
        this.macros.set(command, {
          args: params.length / 2,
          body: readArg(frame),
        });
        return true;
      }
      case "DeclareMathOperator": {
        const command = readArg(frame).trim().replace(/^\\/, "");
        const operator = `\\operatorname${starred ? "*" : ""}`;
        this.macros.set(command, {
          args: 0,
          body: `${operator}{${readArg(frame)}}`,
        });
        return true;
      }
      case "theoremstyle":
        this.newTheoremsUpright = readArg(frame).trim() !== "plain";
        return true;
      case "newtheorem": {
        const env = readArg(frame).trim();
        const shared = readOption(frame);
        const title = readArg(frame);
        const parent = readOption(frame);
        if (parent) this.within.set(env, parent);
        this.theorems.set(env, {
          title,
          counter: starred ? undefined : (shared ?? env),
          upright: this.newTheoremsUpright,
        });
        return true;
      }
      case "definecolor": {
        const color = readArg(frame).trim();
        const css = this.cssColor(readArg(frame), readArg(frame));
        if (css) this.colors.set(color, css);
        return true;
      }
      case "numberwithin":
      case "counterwithin":
        this.within.set(readArg(frame).trim(), readArg(frame).trim());
        return true;
      case "newcounter":
        this.setCounter(readArg(frame).trim(), 0);
        readOption(frame);
        return true;
      case "setcounter":
      case "addtocounter": {
        const counter = readArg(frame).trim();
        const value = Number(this.fillCounters(readArg(frame))) || 0;
        const start =
          name === "addtocounter" ? (this.counters.get(counter) ?? 0) : 0;
        this.setCounter(counter, start + value);
        return true;
      }
      case "stepcounter":
      case "refstepcounter":
        this.countUp(readArg(frame).trim());
        return true;
      case "title":
      case "author":
      case "date":
        readOption(frame);
        this.info[name] = readArg(frame);
        return true;
      case "itemsep":
      case "parskip":
      case "parsep":
      case "topsep":
      case "parindent":
      case "baselineskip":
      case "tabcolsep":
        take(frame, /=?\s*-?[\d.]+\s*[a-z]{2}/y);
        return true;
      case "appendix":
        this.inAppendix = true;
        this.setCounter(
          this.counters.get("chapter") ? "chapter" : "section",
          0,
        );
        return true;
      case "label":
        this.labels.set(escapeHtml(readArg(frame).trim()), this.target);
        return true;
      default:
        return false;
    }
  }

  private otherCommand(frame: Frame, name: string) {
    switch (name) {
      // These only group text, which is read as usual.
      case "mbox":
      case "hbox":
      case "text":
      case "centerline":
        return;
      case "par":
        return this.endParagraph();
      case "newline":
      case "linebreak":
        frame.runs.push("break");
        return;
      case "hfill":
      case "hfil":
        frame.runs.push("fill");
        return;
      case "hrulefill":
      case "hrule":
        return this.block('<hr class="latex-rule"/>');
      case "dotfill":
        return this.print("…");
      case "rule": {
        readOption(frame);
        const width = cssLength(readArg(frame));
        const height = cssLength(readArg(frame));
        if (width?.endsWith("%")) {
          return this.block(`<hr class="latex-rule" style="width:${width}"/>`);
        }
        return this.print(
          `<span class="latex-bar" style="width:${width ?? 0};height:max(1px,${height ?? 0})"></span>`,
        );
      }
      case "smallskip":
        return this.verticalSpace("0.3em");
      case "medskip":
        return this.verticalSpace("0.6em");
      case "bigskip":
        return this.verticalSpace("1.2em");
      case "vspace":
      case "vskip":
        return this.verticalSpace(cssLength(readArg(frame)));
      case "hspace":
      case "hskip": {
        const length = readArg(frame);
        if (/\\fill/.test(length)) {
          frame.runs.push("fill");
          return;
        }
        const width = cssLength(length);
        const property = width?.startsWith("-") ? "margin-left" : "width";
        if (width) {
          this.print(
            `<span class="latex-space" style="${property}:${width}"></span>`,
          );
        }
        return;
      }
      case "newpage":
      case "clearpage":
      case "cleardoublepage":
      case "pagebreak":
        if (name === "pagebreak") readOption(frame);
        return this.block('<div class="latex-newpage"></div>');

      case "today":
        return this.print(this.today());
      case "maketitle":
        return this.titleBlock();
      case "tableofcontents":
        return this.block(this.link("contents", ""));
      case "paragraph":
      case "subparagraph":
        this.endParagraph();
        return this.print(
          `<strong>${this.inline(readArg(frame), PLAIN)}</strong>&emsp;`,
        );
      case "caption":
        return this.caption(frame);

      case "ref":
      case "eqref":
        return this.print(this.link(name, readArg(frame).trim()));
      case "autoref":
      case "cref":
        return this.print(this.link("named", readArg(frame).trim()));
      case "Cref":
        return this.print(this.link("Named", readArg(frame).trim()));
      case "cite":
      case "citep":
      case "citet":
      case "parencite":
      case "textcite": {
        const note = readOption(frame);
        return this.print(
          this.link("cite", readArg(frame), note && this.inline(note, PLAIN)),
        );
      }
      case "bibliography":
      case "printbibliography":
        if (name === "bibliography") readArg(frame);
        else readOption(frame);
        return this.placeholder("Bibliography files can’t be read here");

      case "footnote":
      case "thanks": {
        readOption(frame);
        const text = readArg(frame);
        this.countUp("footnote");
        this.print(`<sup>${this.counters.get("footnote")}</sup>`);
        return this.addFootnote(text);
      }
      case "footnotemark":
        readOption(frame);
        this.countUp("footnote");
        return this.print(`<sup>${this.counters.get("footnote")}</sup>`);
      case "footnotetext":
        readOption(frame);
        return this.addFootnote(readArg(frame));

      case "url": {
        const url = this.cleanUrl(readArg(frame));
        return this.print(this.anchor(url, `<code>${escapeHtml(url)}</code>`));
      }
      case "href": {
        const url = this.cleanUrl(readArg(frame));
        return this.print(this.anchor(url, this.inline(readArg(frame), PLAIN)));
      }
      case "textcolor":
        return this.styleArgument(frame, { color: this.readColor(frame) });
      case "color":
        this.style = { ...this.style, color: this.readColor(frame) };
        return;
      case "colorbox": {
        const color = this.readColor(frame);
        return this.print(
          `<span class="latex-highlight" style="background:${color}">${this.inline(readArg(frame), PLAIN)}</span>`,
        );
      }
      case "hl":
        return this.print(`<mark>${this.inline(readArg(frame), PLAIN)}</mark>`);
      case "fbox":
      case "framebox":
        readOption(frame);
        readOption(frame);
        return this.print(
          `<span class="latex-box">${this.inline(readArg(frame), PLAIN)}</span>`,
        );
      case "includegraphics": {
        readOption(frame);
        return this.placeholder(`Image: ${readArg(frame)}`);
      }
      case "input":
      case "include":
        return this.placeholder(`Other file: ${readArg(frame)}`);
      case "ensuremath":
        return this.print(this.maths(readArg(frame), false));
      case "texorpdfstring": {
        const text = readArg(frame);
        readArg(frame);
        return this.print(this.inline(text));
      }
      case "arabic":
      case "alph":
      case "Alph":
      case "roman":
      case "Roman":
        return this.print(
          formatCounter(name, this.counters.get(readArg(frame).trim()) ?? 0),
        );
      case "qed":
        return this.print('<span class="latex-qed">□</span>');
    }

    const counter = name.match(/^the([a-z]+)$/)?.[1];
    if (counter && this.counters.has(counter)) {
      return this.print(this.inline(this.numberOf(counter)));
    }

    // Symbols such as \rightarrow are often typed without their dollar signs.
    this.print(
      typesetMaths(`\\${name}`, false, true) ??
        problem(`\\${name}`, "TeXit doesn’t know this command"),
    );
  }

  private verticalSpace(height?: string) {
    this.block(
      height && !height.startsWith("-")
        ? `<div style="height:${height}"></div>`
        : "",
    );
  }

  private placeholder(text: string) {
    this.block(`<div class="latex-placeholder">${escapeHtml(text)}</div>`);
  }

  private addFootnote(text: string) {
    this.footnotes.push(
      `<li value="${this.counters.get("footnote") ?? 1}">${this.inline(text, PLAIN)}</li>`,
    );
  }

  private cleanUrl(url: string) {
    return url.trim().replace(/\\([%#&_~{}])/g, "$1");
  }

  private anchor(url: string, html: string) {
    return isSafeUrl(url)
      ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${html}</a>`
      : html;
  }

  private readColor(frame: Frame) {
    const model = readOption(frame);
    const color = readArg(frame).trim();
    return model
      ? this.cssColor(model, color)
      : // red!50!black is a mix; its first colour is close enough.
        (this.colors.get(color) ?? color.match(/^[a-zA-Z]+/)?.[0]);
  }

  private cssColor(model: string, value: string): string | undefined {
    if (model.trim() === "HTML") {
      return /^[\da-f]{6}$/i.test(value.trim())
        ? `#${value.trim()}`
        : undefined;
    }
    const parts = value.split(",").map(Number);
    if (parts.some((part) => !Number.isFinite(part))) return undefined;
    const scale = model.trim() === "RGB" ? 1 : 255;
    const [r, g = r, b = r] = parts.map((part) => Math.round(part * scale));
    return `rgb(${r},${g},${b})`;
  }

  private today() {
    return new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  private titleBlock() {
    const { title, author, date } = this.info;
    const authors = author?.split(/\\and(?![a-zA-Z])/) ?? [];
    const names = authors
      .map((name) => `<span>${this.inline(name, PLAIN)}</span>`)
      .join("");
    const shownDate =
      date === undefined ? this.today() : this.inline(date, PLAIN);
    this.block(
      `<div class="latex-title-block">${
        title
          ? `<h1 class="latex-doc-title">${this.inline(title, PLAIN)}</h1>`
          : ""
      }${names ? `<p class="latex-doc-author">${names}</p>` : ""}${
        shownDate ? `<p class="latex-doc-date">${shownDate}</p>` : ""
      }</div>`,
    );
  }

  private heading(frame: Frame, name: string, starred: boolean) {
    const short = readOption(frame);
    const title = readArg(frame);
    let number = "";
    if (!starred) {
      this.countUp(name);
      const tex = this.numberOf(name);
      this.target = { number: tex, kind: name.replace(/^(?:sub)+/, "") };
      number = `<span class="latex-number">${this.inline(tex, PLAIN)}</span>`;
    }
    const html = this.inline(title, PLAIN);
    const tag = HEADINGS[name];
    this.block(`<${tag} class="latex-${name}">${number}${html}</${tag}>`);
    if (!starred) {
      const entry = short ? this.inline(short, PLAIN) : html;
      this.contents.push(
        `<li class="latex-contents-${name}">${number}${entry.replace(/<sup>\d+<\/sup>/g, "")}</li>`,
      );
    }
  }

  private caption(frame: Frame) {
    readOption(frame);
    const kind = this.floatKind;
    this.countUp(kind);
    const number = this.numberOf(kind);
    this.target = { number, kind };
    const name = kind.charAt(0).toUpperCase() + kind.slice(1);
    this.block(
      `<p class="latex-caption">${name} ${this.inline(number, PLAIN)}: ${this.inline(readArg(frame), PLAIN)}</p>`,
    );
  }

  // ----- Environments -----

  private environment(frame: Frame) {
    const name = readArg(frame).trim();
    const start = frame.pos;
    const isVerbatim = /^(?:verbatim\*?|Verbatim|lstlisting|minted)$/.test(
      name,
    );
    let end = isVerbatim
      ? frame.src.indexOf(`\\end{${name}}`, start)
      : findEnd(frame.src, start, name);
    const isMaths =
      NUMBERED_MATHS.has(name.replace("*", "")) ||
      BARE_MATHS.has(name) ||
      name === "math" ||
      name === "displaymath";

    if (end < 0) {
      this.print(
        problem(`\\begin{${name}}`, `There is no \\end{${name}} for this`),
      );
      // Unfinished maths can't be typeset, but other text can carry on.
      if (isMaths) {
        const blank = frame.src.slice(start).search(/\n[ \t]*\n/);
        frame.pos = blank < 0 ? frame.src.length : start + blank;
        return;
      }
      end = frame.src.length;
    }
    const inner = frame.src.slice(start, end);
    frame.pos = Math.min(frame.src.length, end + `\\end{${name}}`.length);

    if (isMaths) {
      if (name === "math") this.print(this.maths(inner, false));
      else if (name === "displaymath") this.displayMaths(inner);
      else if (BARE_MATHS.has(name)) {
        this.displayMaths(`\\begin{${name}}${inner}\\end{${name}}`);
      } else this.numberedMaths(name, inner);
      return;
    }

    // After an environment, \label names what it named before.
    const target = this.target;
    const style = this.style;
    if (isVerbatim) this.verbatim(name, inner);
    else this.textEnvironment(name, inner);
    this.target = target;
    this.style = style;
  }

  private verbatim(name: string, inner: string) {
    const cursor = { src: inner, pos: 0 };
    if (name !== "verbatim" && name !== "verbatim*") {
      readOption(cursor);
      if (name === "minted") readArg(cursor);
    }
    const code = inner.slice(cursor.pos).replace(/^[ \t]*\n|\n[ \t]*$/g, "");
    this.block(`<pre class="latex-verbatim">${escapeHtml(code)}</pre>`);
  }

  private textEnvironment(name: string, inner: string) {
    const base = name.replace("*", "");
    const cursor = { src: inner, pos: 0 };

    switch (base) {
      case "itemize":
      case "enumerate":
      case "description":
        return this.list(base, inner);
      case "center":
      case "flushleft":
      case "flushright": {
        const align =
          base === "center"
            ? "center"
            : base === "flushleft"
              ? "left"
              : "right";
        this.endParagraph();
        this.style = { ...this.style, align };
        this.frame.blocks.push(
          `<div class="latex-aligned latex-${align}">${this.blocks(inner)}</div>`,
        );
        return;
      }
      case "tabular":
      case "tabularx":
      case "longtable":
        if (name === "tabular*" || base === "tabularx") readArg(cursor);
        return this.table(
          inner.slice(cursor.pos),
          name === "tabular*" || base === "tabularx",
        );
      case "table":
      case "figure":
      case "wrapfigure":
      case "algorithm": {
        readOption(cursor);
        if (base === "wrapfigure") {
          readArg(cursor);
          readArg(cursor);
        }
        const kind = this.floatKind;
        this.floatKind = base === "wrapfigure" ? "figure" : base;
        this.block(
          `<div class="latex-float">${this.blocks(inner.slice(cursor.pos))}</div>`,
        );
        this.floatKind = kind;
        return;
      }
      case "abstract":
        this.block(
          `<div class="latex-abstract"><p class="latex-abstract-title">Abstract</p>${this.blocks(inner)}</div>`,
        );
        return;
      case "proof":
        return this.proof(inner);
      case "subequations": {
        this.countUp("equation");
        const parent = this.counters.get("equation")!;
        this.counters.set("parentequation", parent);
        this.target = { number: String(parent), kind: "equation" };
        this.setCounter("equation", 0);
        this.inSubequations = true;
        this.block(this.blocks(inner));
        this.inSubequations = false;
        this.setCounter("equation", parent);
        return;
      }
      case "thebibliography":
        return this.bibliography(inner);
      case "tikzpicture":
      case "axis":
      case "circuitikz":
      case "tikzcd":
        return this.placeholder("TikZ drawings can’t be shown here");
    }

    if (this.theorems.has(name) || Object.hasOwn(THEOREMS, base)) {
      return this.theorem(name, inner);
    }

    readOption(cursor);
    const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name] : undefined;
    if (wrapper) {
      for (let i = 0; i < wrapper.args; i++) {
        readArg(cursor);
        readOption(cursor);
      }
    } else {
      this.endParagraph();
      this.print(
        problem(`\\begin{${name}}`, "TeXit doesn’t know this environment"),
      );
    }
    const html = this.blocks(inner.slice(cursor.pos));
    this.block(
      wrapper?.className
        ? `<div class="${wrapper.className}">${html}</div>`
        : html,
    );
  }

  private theorem(name: string, inner: string) {
    const base = name.replace("*", "");
    const known = this.theorems.get(name);
    const { title, counter, upright } = known ?? {
      title: base.charAt(0).toUpperCase() + base.slice(1),
      counter: name === base && base !== "solution" ? base : undefined,
      upright: THEOREMS[base] === "upright",
    };
    const cursor = { src: inner, pos: 0 };
    const note = readOption(cursor);
    let heading = this.inline(title, PLAIN);
    if (counter) {
      this.countUp(counter);
      const number = this.numberOf(counter);
      this.target = { number, kind: title.toLowerCase() };
      heading += ` ${this.inline(number, PLAIN)}`;
    }
    const lead = note
      ? `<strong>${heading}</strong> (${this.inline(note, PLAIN)})<strong>.</strong> `
      : `<strong>${heading}.</strong> `;
    this.endParagraph();
    this.style = { italic: !upright };
    this.frame.blocks.push(
      `<div class="latex-theorem">${this.blocks(inner.slice(cursor.pos), lead)}</div>`,
    );
  }

  private proof(inner: string) {
    const cursor = { src: inner, pos: 0 };
    const title = readOption(cursor);
    const lead = `<em>${title ? this.inline(title, PLAIN) : "Proof"}.</em> `;
    const frame = this.read(inner.slice(cursor.pos), lead);
    const qed = '<span class="latex-qed">□</span>';
    if (!/\\qed(?![a-zA-Z])/.test(inner))
      frame.runs.push({ html: qed, style: PLAIN });
    this.endParagraph(frame);
    this.block(`<div class="latex-theorem">${frame.blocks.join("")}</div>`);
  }

  private list(kind: string, inner: string) {
    const cursor = { src: inner, pos: 0 };
    const options = readOption(cursor) ?? "";
    const [before, ...items] = splitTopLevel(inner.slice(cursor.pos), "\\item");
    const isEnum = kind === "enumerate";
    const depth = Math.min(3, isEnum ? this.enumDepth : this.bulletDepth);
    const counter = ENUM_COUNTERS[depth];
    const parent = this.target;

    let label = isEnum ? ENUM_LABELS[depth] : BULLETS[depth];
    let custom = this.macros.get(
      `label${isEnum ? counter : `item${ENUM_COUNTERS[depth].slice(4)}`}`,
    )?.body;
    if (isEnum && !/(?:^|,)\s*resume/.test(options))
      this.setCounter(counter, 0);
    for (const option of splitTopLevel(options, ",")) {
      const [key, ...rest] = option.split("=");
      const value = rest.join("=").trim();
      if (key.trim() === "label") {
        custom = value
          .replace(/^\{([\s\S]*)\}$/, "$1")
          .replace(/\\(arabic|alph|Alph|roman|Roman)\*/g, `\\$1{${counter}}`);
      } else if (key.trim() === "start") {
        this.setCounter(counter, (Number(value) || 1) - 1);
      } else if (isEnum && !value) {
        // The short form, such as [(a)] or [1.]
        const formats: Record<string, string> = {
          "1": "arabic",
          a: "alph",
          A: "Alph",
          i: "roman",
          I: "Roman",
        };
        const short = option.replace(
          /1|(?<![A-Za-z\\])[aAiI](?![A-Za-z])/,
          (n) => `\\${formats[n]}{${counter}}`,
        );
        if (short !== option) custom = short.trim();
      }
    }
    label = custom ?? label;
    // \setcounter and spacing can come before the first item.
    this.read(before);

    if (isEnum) this.enumDepth++;
    else if (kind === "itemize") this.bulletDepth++;
    let html = "";
    for (const item of items) {
      const itemCursor = { src: item, pos: 0 };
      const own = readOption(itemCursor);
      const body = item.slice(itemCursor.pos);
      if (kind === "description") {
        const term = own
          ? `<strong>${this.inline(own, PLAIN)}</strong>&ensp;`
          : "";
        html += `<li>${this.blocks(body, term)}</li>`;
        continue;
      }
      let shown = own ?? label;
      if (isEnum && own === undefined) {
        this.countUp(counter);
        shown = this.fillCounters(label);
        const plain = custom ? shown : shown.replace(/[().]/g, "");
        this.target = {
          number: depth && !custom ? parent.number + plain : plain,
          kind: "item",
        };
      }
      const labelHtml = this.inline(shown, PLAIN);
      html += `<li><span class="latex-label">${labelHtml}</span>${this.blocks(body)}</li>`;
    }
    if (isEnum) this.enumDepth--;
    else if (kind === "itemize") this.bulletDepth--;

    const tag = isEnum ? "ol" : "ul";
    this.block(`<${tag} class="latex-list latex-${kind}">${html}</${tag}>`);
  }

  private bibliography(inner: string) {
    const cursor = { src: inner, pos: 0 };
    readArg(cursor);
    const [, ...items] = splitTopLevel(inner.slice(cursor.pos), "\\bibitem");
    let html = "";
    items.forEach((item, i) => {
      const itemCursor = { src: item, pos: 0 };
      const own = readOption(itemCursor);
      const label = own ? this.inline(own, PLAIN) : String(i + 1);
      this.citations.set(escapeHtml(readArg(itemCursor).trim()), label);
      html += `<li><span class="latex-label">[${label}]</span>${this.blocks(item.slice(itemCursor.pos))}</li>`;
    });
    this.block(
      `<h2 class="latex-section">References</h2><ol class="latex-list latex-bibliography">${html}</ol>`,
    );
  }

  private columns(spec: string): Column[] {
    const cursor = { src: spec, pos: 0 };
    const columns: Column[] = [];
    let left = false;
    while (cursor.pos < cursor.src.length) {
      const char = cursor.src[cursor.pos++];
      const last = columns[columns.length - 1];
      if (char === "|") {
        if (last) last.right = true;
        else left = true;
      } else if (char === "*") {
        const times = Math.min(50, Number(readArg(cursor)) || 0);
        const repeated = readArg(cursor).repeat(times);
        cursor.src = repeated + cursor.src.slice(cursor.pos);
        cursor.pos = 0;
      } else if ("@!><".includes(char)) {
        readArg(cursor);
      } else if (/[a-zA-Z]/.test(char)) {
        const hasWidth = "pmb".includes(char);
        columns.push({
          align: char === "c" ? "center" : char === "r" ? "right" : "left",
          width: hasWidth ? cssLength(readArg(cursor)) : undefined,
          left: left && columns.length === 0,
        });
      }
    }
    return columns;
  }

  private table(src: string, fullWidth: boolean) {
    const cursor = { src, pos: 0 };
    readOption(cursor);
    const columns = this.columns(readArg(cursor));
    const rows: {
      cells: string[];
      rules: { from: number; to: number; thick: boolean }[];
    }[] = [];

    for (const [i, part] of splitTopLevel(
      src.slice(cursor.pos),
      "\\\\",
    ).entries()) {
      const row = { src: part, pos: 0 };
      // Spacing after a line break, as in \\[4pt]
      if (i > 0) take(row, /\*?\s*\[[^\]]*\]/y);
      const rules = [];
      for (let m = take(row, TABLE_RULE); m; m = take(row, TABLE_RULE)) {
        rules.push({
          from: m[2] ? Number(m[2]) - 1 : 0,
          to: m[3] ? Number(m[3]) - 1 : Infinity,
          thick: m[1] === "toprule" || m[1] === "bottomrule",
        });
      }
      const rest = row.src
        .slice(row.pos)
        .replace(/\\end(?:first|last)?(?:head|foot)\b/g, "");
      rows.push({ cells: rest.trim() ? splitTopLevel(rest, "&") : [], rules });
    }

    // Rules after the last row belong under it.
    const after = rows[rows.length - 1].cells.length ? [] : rows.pop()!.rules;
    const covered: number[] = [];
    let html = "";
    rows.forEach(({ cells, rules }, r) => {
      if (cells.length === 0 && rules.length === 0) return;
      html += "<tr>";
      let c = 0;
      for (const cell of cells) {
        const text = { src: cell.trim(), pos: 0 };
        let column = columns[c] ?? { align: "left" as const };
        let colSpan = 1;
        let rowSpan = 1;
        if (take(text, /\\multicolumn(?![a-zA-Z])/y)) {
          colSpan = spanOf(readArg(text));
          column = this.columns(readArg(text))[0] ?? column;
          text.src = readArg(text);
          text.pos = 0;
        }
        if (take(text, /\\multirow(?![a-zA-Z])/y)) {
          readOption(text);
          rowSpan = spanOf(readArg(text));
          readArg(text);
          readOption(text);
          text.src = readArg(text);
          text.pos = 0;
        }
        // The cell above reaches down into this one.
        if (covered[c] > r && !text.src.trim()) {
          c += colSpan;
          continue;
        }
        if (rowSpan > 1) {
          for (let i = c; i < c + colSpan; i++) covered[i] = r + rowSpan;
        }

        const touches = (rule: { from: number; to: number }) =>
          rule.from < c + colSpan && rule.to >= c;
        const above = rules.filter(touches);
        const below = r + rowSpan >= rows.length ? after.filter(touches) : [];
        const classes = [
          `latex-${column.align}`,
          column.left && "latex-rule-left",
          column.right && "latex-rule-right",
          above.length && "latex-rule-top",
          above.some((rule) => rule.thick) && "latex-thick-top",
          below.length && "latex-rule-bottom",
          below.some((rule) => rule.thick) && "latex-thick-bottom",
        ].filter(Boolean);
        html += `<td class="${classes.join(" ")}"${
          colSpan > 1 ? ` colspan="${colSpan}"` : ""
        }${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ""}${
          column.width ? ` style="width:${column.width}"` : ""
        }>${this.inline(text.src)}</td>`;
        c += colSpan;
      }
      html += "</tr>";
    });

    const align = this.style.align ?? "left";
    this.block(
      `<div class="latex-table latex-${align}"><table class="latex-tabular${fullWidth ? " latex-full" : ""}"><tbody>${html}</tbody></table></div>`,
    );
  }
}

/** Turns LaTeX source into HTML. Safe to show even if the source isn't trusted. */
export function renderLatex(source: string): string {
  try {
    return new Renderer().document(source);
  } catch (error) {
    const reason =
      error instanceof LatexError
        ? error.message
        : "This document couldn’t be typeset. Something in it is nested too deeply.";
    return `<p class="latex-error">${escapeHtml(reason)}</p>`;
  }
}
