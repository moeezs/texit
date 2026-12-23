import assert from "node:assert/strict";
import { test } from "node:test";
import { isBlank, toDocument } from "./document.ts";
import { explainFailure } from "./errors.ts";
import { FONT_SETUP } from "./fonts.ts";
import { addPackages, missingPackages } from "./packages.ts";

const doc = (preamble, body = "Hi") =>
  `\\documentclass{article}\n${preamble}\\begin{document}\n${body}\n\\end{document}`;

test("leaves whole documents alone and wraps the rest", () => {
  // Setting up fonts must not move any lines.
  assert.ok(!FONT_SETUP.includes("\n"));
  assert.equal(toDocument(doc("")), doc("").replace("{document}\n", `{document}${FONT_SETUP}\n`));
  const wrapped = toDocument("Hello\n$x$").replace(FONT_SETUP, "");
  assert.match(wrapped, /^\\documentclass.*\\begin\{document\}Hello\n\$x\$\n\\end/);
  assert.match(toDocument("% \\documentclass{x}\nHi"), /^\\documentclass\{article\}/);
  assert.equal(
    toDocument("\\begin{document}\nHi\n\\end{document}").match(/begin\{document/g).length,
    1,
  );
});

test("knows when there is nothing to print", () => {
  assert.ok(isBlank(doc("", "% nothing yet")));
  assert.ok(!isBlank(doc("", "50\\% off")));
  assert.ok(isBlank(""));
});

test("finds packages a snippet needs", () => {
  assert.deepEqual(missingPackages(doc(""), "\\toprule $\\mathbb{R}$"), ["booktabs", "amssymb"]);
  assert.deepEqual(missingPackages(doc("\\usepackage{a, booktabs}\n"), "\\toprule"), []);
  assert.deepEqual(missingPackages(doc("% \\usepackage{booktabs}\n"), "\\toprule"), ["booktabs"]);
  assert.deepEqual(missingPackages(doc("\\usepackage{mathtools}\n"), "\\begin{align*}x\\end{align*}"), []);
  assert.deepEqual(missingPackages(doc("\\newcommand{\\abs}[1]{|#1|}\n"), "\\abs{x}"), []);
  assert.deepEqual(missingPackages(doc(""), "\\begin{align*}x\\end{align*} \\textbf{a}"), ["amsmath"]);
});

test("adds packages after the ones already there", () => {
  const source = doc("\\usepackage[a]{b} % note\n");
  const { from, text } = addPackages(source, ["tikz"]);
  assert.equal(
    source.slice(0, from) + text + source.slice(from),
    doc("\\usepackage[a]{b} % note\n\\usepackage{tikz}\n"),
  );
  assert.equal(addPackages("just notes", ["tikz"]), null);
});

test("explains common errors", () => {
  const explain = (message, log = "", source = "a\n".repeat(20)) =>
    explainFailure(`/document.tex:9: ${message}`, `/document.tex:9: ${message}\n${log}`, source);
  assert.deepEqual(explain("Undefined control sequence.", "l.9 \\toprule\n   x"), {
    line: 9,
    message: "\\toprule needs the booktabs package.",
    addPackage: "booktabs",
  });
  assert.match(explain("Undefined control sequence.", "l.9 a \\nope\n  b").message, /know \\nope\./);
  assert.match(
    explain("Undefined control sequence.", "<argument> a \\oops \n      b\nl.9 \\textbf{a \\oops b}\n").message,
    /know \\oops\./,
  );
  assert.equal(explain("LaTeX Error: Environment align undefined.").addPackage, "amsmath");
  assert.match(explain("LaTeX Error: File `cat.png' not found.").message, /"cat\.png"/);
  assert.match(explain("LaTeX Error: File `nope.sty' not found.").message, /no package called "nope"/);
  assert.match(explain("LaTeX Error: \\begin{itemize} on input line 4 ended by \\end{document}.").message, /never closed/);
  assert.equal(
    explainFailure("/texlive/tex/xcolor/xcolor.sty:272: Package xcolor Error: No driver.", "", "a").message,
    "No driver.",
  );
  assert.match(explain("Something odd.").message, /Something odd/);
  assert.equal(explain("Missing $ inserted.", "", "a\nb").line, 2);
});

test("a bare percent sign is named as the cause of a missing brace", () => {
  const source = "\\item{Up 30\\% a year}\n\\item{Up 30 % a year}\nEnd";
  const problem = explainFailure("/document.tex:3: File ended while scanning use of \\x.", "", source);
  assert.equal(problem.line, 2);
  assert.match(problem.message, /% here hides/);
  assert.match(explainFailure("Missing } inserted.", "", "{a").message, /never closed/);
});
