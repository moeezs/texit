const TOKENS =
  /\\begin\{(verbatim\*?|Verbatim|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}|\\verb\*?([^a-zA-Z\s*])[^\n]*?\2|\\(?:url|href)\s*\{[^{}]*\}|\\[\s\S]|%/g;

// "30%" or "\textbf{30}%", but not "ymax=30 % a comment".
const AMOUNT =
  /(?:(?:^|[^=\d.,\s-])[ \t]*-?\d[\d.,]*|\\(?:textbf|textit|emph)\{[^{}]*\d\+?\})$/;

/** Fixes characters that the AI types as in ordinary text, and LaTeX misreads. */
export function cleanLatex(code: string) {
  const text = code
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/[\u00a0\u2007\u2009\u202f]/g, " ")
    .replace(/[\u200b\u2060\ufeff]/g, "")
    .replace(/(^|[\s(])~(?=\d)/gm, "$1$\\sim$");
  let out = "";
  let pos = 0;
  TOKENS.lastIndex = 0;
  for (let match = TOKENS.exec(text); match; match = TOKENS.exec(text)) {
    out += text.slice(pos, match.index);
    pos = TOKENS.lastIndex;
    if (match[0] !== "%") {
      out += match[0];
      continue;
    }
    const line = out.slice(out.lastIndexOf("\n") + 1).trimEnd();
    if (AMOUNT.test(line)) {
      out = `${out.trimEnd()}\\%`;
      continue;
    }
    const end = text.indexOf("\n", pos);
    pos = end < 0 ? text.length : end;
    out += text.slice(match.index, pos);
    TOKENS.lastIndex = pos;
  }
  return out + text.slice(pos);
}

const withoutMaths = (code: string) =>
  code
    .replace(/\$\\sim\$/g, "")
    .replace(
      /\$\$[\s\S]*?\$\$|\$[^$]*\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)/g,
      " ",
    );

const FIGURES =
  /(?<![\w.{\\=-])\d[\d,]*(?:\.\d+)?(?:\/\d+)?(?:\\%| ?\+|(?= [A-Za-z]))/g;

/** Amounts in rewritten text that the user never gave. */
export function newFigures(code: string, known: string) {
  const plain = withoutMaths(code).replace(
    /\\(?:textbf|textit|emph|small)\{([^{}]*)\}/g,
    " $1",
  );
  const numbers = new Set(known.match(/\d[\d,]*(?:\.\d+)?/g));
  const found = [...plain.matchAll(FIGURES)]
    .map(([figure]) => figure)
    .filter((figure) => !numbers.has(figure.match(/^[\d,]*(?:\.\d+)?/)![0]));
  return [...new Set(found)].map((figure) => figure.replace("\\%", "%").replace(" ", ""));
}
