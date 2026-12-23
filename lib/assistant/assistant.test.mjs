import assert from "node:assert/strict";
import { test } from "node:test";
import { describeDocument, toOpenDocument } from "./context.ts";
import { applyReply, difference, parseReply } from "./reply.ts";

const r = String.raw;
const DOC = r`\documentclass{article}
\begin{document}
\section*{One}
First line.

$x = 1$
\end{document}`;
const block = (label, code) => `\`\`\`${label}\n${code}\n\`\`\`\n`;
const pair = (find, code) => block("find", find) + block("latex", code);
const plan = (reply, { doc = DOC, at, selected } = {}) =>
  applyReply(doc, at ? doc.indexOf(at) + at.length : 0, parseReply(reply).blocks, selected);
const apply = (reply, options) => plan(reply, options)?.source;

test("a reply is its first words and its code", () => {
  const { text, blocks } = parseReply(`Hi.\n${pair("$x = 1$", "$x = 2$")}Bye.`);
  assert.equal(text, "Hi.");
  assert.deepEqual(blocks, [
    { isFind: true, code: "$x = 1$" },
    { isFind: false, code: "$x = 2$" },
  ]);
  assert.deepEqual(parseReply("Just `words`."), { text: "Just `words`.", blocks: [] });
  assert.equal(parseReply("```\nx\n```").blocks[0].code, "x");
});

test("replaces what it was asked to change, and nothing else", () => {
  const wanted = DOC.replace("$x = 1$", () => "$& $1 $$");
  assert.equal(apply(pair("$x  = 1$", "$& $1 $$")), wanted);
  assert.equal(apply(block("latex", "$& $1 $$"), { selected: "$x = 1$" }), wanted);
  assert.equal(plan(pair("not there", "x")), null);
  // Never guesses between two matches, unless the cursor is at one of them.
  assert.equal(plan(pair("a b", "c"), { doc: "- a b\n\na b" }), null);
  assert.equal(applyReply("a b\na b", 4, parseReply(pair("a b", "c")).blocks).source, "a b\nc");
  assert.equal(apply(pair("e\u2011mail", "post"), { doc: "an e-mail" }), "an post");
});

test("inserts after the cursor's line, or at the end of the body", () => {
  const added = block("latex", "New");
  assert.equal(apply(added, { at: "First" }), DOC.replace("First line.", "First line.\nNew"));
  const atEnd = DOC.replace("\n\\end{document}", "\nNew\n\\end{document}");
  for (const at of [undefined, r`\documentclass`, r`\end{document}`]) {
    assert.equal(apply(added, { at }), atEnd);
  }
  assert.equal(apply(added, { doc: "" }), "New");
  assert.equal(apply(added, { doc: "Notes", at: "No" }), "Notes\nNew");
});

test("loads the packages that new code needs", () => {
  const out = apply(block("latex", r`\begin{align*}a\end{align*}`), { at: "First" });
  assert.ok(out.startsWith("\\documentclass{article}\n\\usepackage{amsmath}\n"));
});

test("a whole document replaces everything, but only if it's complete", () => {
  const full = r`\documentclass{article}\begin{document}x\end{document}`;
  assert.equal(apply(block("latex", full)), full);
  assert.equal(apply(block("latex", full.slice(0, -10))), undefined);
});

test("messy replies make the same changes, or fewer, but never wrong ones", () => {
  const doc = "\\item{Has 300+ leads}\n\\item{Plain}\nMiddle.\n\\item{Cut 40\\%}\n\\item{Last}\n";
  const one = pair("\\item{Has 300+ leads}", "\\item{Has \\textbf{300+} leads}");
  const two = pair("\\item{Cut 40\\%}", "\\item{Cut \\textbf{40\\%}}");
  const note = "*(No numeric metric to bold here – unchanged.)*\n";
  const first = doc.replace("300+", () => "\\textbf{300+}");
  const both = first.replace("40\\%", () => "\\textbf{40\\%}");
  for (const [reply, wanted] of [
    [one + two, both],
    [one + pair("\\item{Plain}", "\\item{Plain}") + note + two, both],
    [one + block("find", "\\item{Plain}") + note + two, both],
    [`${one}\`\`\`\n${note}${two}`, both],
    [`${one}${note}find\n\\item{Last}\n${two}`, both],
    [one + two.replace("}\n```\n```latex", "}\n```latex"), both],
    [one.replaceAll("}\n```", "}```") + two.trimEnd().slice(0, -3), both],
    [one + two.replace("```find", "```\nfind"), first],
    [one + pair("\\item{Gone}", "\\item{x}"), first],
  ]) {
    assert.equal(apply(`Bolded.\n${reply}`, { doc }), wanted, reply);
    assert.equal(parseReply(`Bolded.\n${reply}`).text, "Bolded.");
  }
});

test("old and new versions without labels still replace", () => {
  // A real reply from GPT-OSS 120B, which ignored the find block format.
  const reply = `**Find block:**\n${block("latex", "$x = 1$")}\n**Replacement:**\n${block("latex", "$x = 2$")}`;
  assert.equal(apply(reply), DOC.replace("$x = 1$", () => "$x = 2$"));
});

test("characters that LaTeX misreads are fixed", () => {
  const clean = (code) => parseReply(block("latex", code)).blocks[0].code;
  assert.equal(clean("by ~30 % and 25\u202f%.}"), r`by $\sim$30\% and 25\%.}`);
  assert.equal(clean("e\u2011mail"), "e-mail");
  for (const same of [r`40\% faster`, r`Fig.~3`, "a % note", r`\vspace{-2pt}% x`, r`\url{a.b/x%20y}`]) {
    assert.equal(clean(same), same);
  }
});

test("the difference between two texts is one small edit", () => {
  for (const [a, b] of [["abc", "abXc"], ["aa", "aaa"], ["aaa", "aa"], ["", "x"], ["same", "same"], ["1 a 2 b 3", "1 c 2 d 3"]]) {
    const { from, to, text } = difference(a, b);
    assert.equal(a.slice(0, from) + text + a.slice(to), b);
  }
});

test("a short document is sent whole, with the cursor or selection marked", () => {
  const from = DOC.indexOf("First");
  const whole = describeDocument({ source: DOC, from, to: from + 5 }, 5000);
  assert.equal(whole.partial, false);
  assert.ok(whole.text.includes("<selected>First</selected> line."));
  assert.ok(
    describeDocument({ source: DOC, from, to: from }, 5000).text.includes(
      "<cursor/>First",
    ),
  );
  assert.ok(
    !describeDocument({ source: DOC, from: 0, to: 0 }, 5000).text.includes(
      "<cursor/>",
    ),
  );
});

test("a long document is cut to whole lines around the cursor", () => {
  const source = Array.from(
    { length: 1000 },
    (_, i) => `line ${i + 1} here`,
  ).join("\n");
  for (const target of ["line 1 here", "line 500 here", "line 1000 here"]) {
    const from = source.indexOf(target);
    const { partial, text } = describeDocument(
      { source, from, to: from + target.length },
      2000,
    );
    assert.equal(partial, true);
    assert.ok(text.includes(`<selected>${target}</selected>`));
    assert.ok(text.length > 1800 && text.length < 2200, String(text.length));
    const [, first, last] = text.match(/lines (\d+) to (\d+) of 1000/);
    const lines = text
      .replace(/<\/?selected>/g, "")
      .split("<document>\n")[1]
      .split("\n</document>")[0]
      .split("\n");
    assert.equal(lines[0], `line ${first} here`);
    assert.equal(lines.at(-1), `line ${last} here`);
  }
});

test("a bad document in a request is ignored or clamped", () => {
  assert.equal(toOpenDocument(undefined), null);
  assert.equal(toOpenDocument({ source: 3 }), null);
  assert.deepEqual(toOpenDocument({ source: "abc", from: 9, to: -4 }), {
    source: "abc",
    from: 0,
    to: 3,
  });
  assert.deepEqual(toOpenDocument({ source: "abc", from: "x", to: 1.5 }), {
    source: "abc",
    from: 0,
    to: 0,
  });
});

test("a long document shows the part that the request is about", () => {
  const filler = (n) => Array.from({ length: 200 }, (_, i) => `Filler ${n} number ${i}.`).join("\n");
  const source = `\\documentclass{article}\n% note\n\\newcommand{\\job}[1]{#1}\n\\begin{document}\n${filler("a")}\n\\job{Boundless AI}\n${filler("b")}\n\\end{document}`;
  const see = (request, extra) =>
    describeDocument({ source, from: 0, to: 0, ...extra }, 2000, request).text;
  const text = see("could you shorten my boundless points?");
  assert.ok(text.includes("\\job{Boundless AI}"));
  assert.ok(text.includes("<preamble>\n\\documentclass{article}\n\\newcommand{\\job}"));
  assert.ok(text.length < 2400, String(text.length));
  assert.ok(!see("add something").includes("Boundless"));
  const line = source.split("\n").findIndex((l) => l.includes("Boundless")) + 1;
  const broken = see("fix it", { problem: `Line ${line}: Oops.` });
  assert.ok(broken.includes("That line is: \\job{Boundless AI}"));
  assert.ok(broken.split("</document>")[0].includes("Boundless"));
  const from = source.indexOf("Filler b number 100");
  assert.ok(see("boundless", { from, to: from + 6 }).includes("<selected>Filler</selected>"));
});
