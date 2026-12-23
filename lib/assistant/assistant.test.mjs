import assert from "node:assert/strict";
import { test } from "node:test";
import { describeDocument, toOpenDocument } from "./context.ts";
import { markReplacements, parseReply, planEdit } from "./reply.ts";

const r = String.raw;
const DOC = r`\documentclass{article}
\begin{document}
\section*{One}
First line.

$x = 1$
\end{document}`;
/** The document after planning an edit with the cursor after `at`. */
const apply = (code, { at, select, find, doc = DOC } = {}) => {
  const from = select
    ? doc.indexOf(select)
    : at
      ? doc.indexOf(at) + at.length
      : 0;
  const edit = planEdit(
    doc,
    { from, to: from + (select?.length ?? 0) },
    code,
    find,
  );
  return (
    edit && {
      kind: edit.kind,
      doc: doc.slice(0, edit.from) + edit.text + doc.slice(edit.to),
    }
  );
};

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

test("replies split into text, code and what the code replaces", () => {
  assert.deepEqual(
    parseReply("Hi.\n```find\n$x = 1$\n```\n```latex\n$x = 2$\n```\nBye."),
    [
      { type: "text", text: "Hi." },
      { type: "code", code: "$x = 2$", find: "$x = 1$" },
      { type: "text", text: "Bye." },
    ],
  );
  assert.deepEqual(parseReply("```\nx\n```"), [{ type: "code", code: "x" }]);
  assert.deepEqual(parseReply("```latex\nnone\n```"), []);
});

test("replaces the text it was asked to change", () => {
  const out = apply("$x = 2$", { find: "$x  = 1$" });
  assert.deepEqual(out, {
    kind: "replace",
    doc: DOC.replace("$x = 1$", () => "$x = 2$"),
  });
  // Special characters in the new text are kept as they are.
  assert.ok(
    apply("$& $1 $$", { find: "First line." }).doc.includes("$& $1 $$"),
  );
});

test("never guesses between two matches", () => {
  const doc = "a b\n\na b\n";
  assert.equal(apply("c", { doc, find: "a b", at: "a b" }).kind, "insert");
  assert.deepEqual(apply("c", { doc, find: "a b", select: "a b" }), {
    kind: "replace",
    doc: "c\n\na b\n",
  });
});

test("replaces the selection", () => {
  assert.deepEqual(apply("New", { select: "First line." }), {
    kind: "selection",
    doc: DOC.replace("First line.", "New"),
  });
});

test("inserts at the cursor", () => {
  assert.ok(apply("$y$", { at: "First " }).doc.includes("First $y$line."));
  assert.ok(
    apply(r`\begin{align*}a\end{align*}`, { at: "First" }).doc.includes(
      "First line.\n\\begin{align*}a\\end{align*}\n\n$x",
    ),
  );
  assert.ok(
    apply("One whole new paragraph\nof text here", {
      at: "First",
    }).doc.includes("First line.\n\nOne whole"),
  );
});

test("an unplaced cursor means the end of the body", () => {
  assert.ok(
    apply(r`\section*{Two}`).doc.endsWith(
      "$x = 1$\n\\section*{Two}\n\\end{document}",
    ),
  );
  assert.ok(
    apply(r`\section*{Two}`, { at: r`\end{document}` }).doc.endsWith(
      "\\section*{Two}\n\\end{document}",
    ),
  );
  assert.equal(
    apply("Some plain words here", { doc: "" }).doc,
    "Some plain words here",
  );
});

test("bare maths gets delimiters, unless it's going into maths", () => {
  assert.ok(
    apply(r`\frac{1}{2}`, { at: "First line." }).doc.includes(
      "$$\n\\frac{1}{2}\n$$",
    ),
  );
  assert.ok(
    apply(r`\frac{1}{2}`, { at: "$x = " }).doc.includes(r`$x = \frac{1}{2}1$`),
  );
  assert.ok(
    apply("b", {
      doc: "\\begin{align}\na &= \n\\end{align}",
      at: "&= ",
    }).doc.includes("a &= b\n"),
  );
});

test("a whole document replaces everything, but only if it's complete", () => {
  const full = r`\documentclass{article}\begin{document}x\end{document}`;
  assert.deepEqual(apply(full), { kind: "document", doc: full });
  assert.equal(apply(full.slice(0, -10)), null);
});

test("old and new versions in two plain blocks still replace", () => {
  // A real reply from GPT-OSS 120B, which ignored the find block format.
  const reply = r`**Find block (the part to replace):**
~~~latex
\begin{align}
(2 - \lambda)^2 + 1 &= 0 \\
\lambda &= 1, 3
\end{align}
~~~

**Replacement block:**
~~~latex
\begin{align}
(2 - \lambda)^2 - 1 &= 0 \\
\lambda &= 1,\; 3
\end{align}
~~~`.replaceAll("~~~", "```");
  const old =
    "\\begin{align}\n(2 - \\lambda)^2 + 1 &= 0 \\\\\n\\lambda &= 1, 3\n\\end{align}";
  const doc = `Before\n${old}\nAfter`;
  const parts = parseReply(markReplacements(reply, doc));
  assert.equal(parts.length, 1);
  assert.equal(parts[0].find, old);
  const out = apply(parts[0].code, { doc, find: parts[0].find });
  assert.equal(out.kind, "replace");
  assert.ok(out.doc.includes("^2 - 1") && !out.doc.includes("^2 + 1"));
  // Two new snippets are left alone.
  const two = "Try this:\n```latex\n$a$\n```\nor\n```latex\n$b$\n```";
  assert.equal(markReplacements(two, doc), two);
});

test("a stray backslash at the end is dropped, but a line break isn't", () => {
  assert.equal(
    parseReply("```latex\nHence $S = 1$. \\\n```")[0].code,
    "Hence $S = 1$.",
  );
  assert.equal(parseReply("```latex\na \\\\\n```")[0].code, "a \\\\");
});
