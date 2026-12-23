import assert from "node:assert/strict";
import { test } from "node:test";
import { renderLatex } from "./render.ts";

const r = String.raw;
/** HTML with each piece of maths replaced by its source. */
const html = (tex) =>
  renderLatex(tex).replace(
    /<span class="katex"><span class="katex-mathml">[\s\S]*?<annotation[^>]*>([\s\S]*?)<\/annotation>[\s\S]*?aria-hidden="true">[\s\S]*?(?:<\/span>)+/g,
    "⟦$1⟧",
  );
const text = (tex) =>
  html(tex)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const has = (tex, ...parts) => {
  for (const part of parts)
    assert.ok(html(tex).includes(part), `${part}\nnot in\n${html(tex)}`);
};
const hasNot = (tex, ...parts) => {
  for (const part of parts)
    assert.ok(!html(tex).includes(part), `${part}\nin\n${html(tex)}`);
};

test("escaped characters, quotes, dashes and accents", () => {
  assert.equal(text(r`50\% \& \$5 \#1 a\_b \{x\}`), "50% &amp; $5 #1 a_b {x}");
  assert.equal(text("``hi'' it's 1--3---ok"), "“hi” it’s 1–3—ok");
  assert.equal(
    text(r`Erd\H{o}s caf\'e na\"{\i}ve \c{c} \ss`),
    "Erdős café naïve ç ß",
  );
});

test("comments", () => {
  assert.equal(text("a % gone\nb"), "a b");
  assert.equal(text(r`5\% kept`), "5% kept");
  assert.equal(html("a % gone\n\nb"), "<p>a</p><p>b</p>");
  has("\\begin{verbatim}\nx % kept\n\\end{verbatim}", "x % kept");
  has(r`\url{https://a.test/b%20c}`, 'href="https://a.test/b%20c"');
});

test("title, authors and today's date", () => {
  const doc = r`\title{Homework \textbf{3}: {Limits}}\author{Ada \\ Uni \and Bob}\date{\today}\begin{document}\maketitle\end{document}`;
  has(
    doc,
    "Homework <strong>3</strong>: Limits</h1>",
    "<span>Bob</span>",
    String(new Date().getFullYear()),
  );
  hasNot(doc.replace("\\today", ""), "latex-doc-date");
});

test("styles nest, and last until their group ends", () => {
  has(
    r`\textbf{a \textit{b} c}`,
    "<strong>a </strong><strong><em>b</em></strong><strong> c</strong>",
  );
  has(r`{\bf x} y`, "<p><strong>x</strong> y</p>");
  has(r`\textit{a \emph{b}}`, "<em>a </em>b");
  has(r`{\Large big} small`, '<span style="font-size:1.44em">big</span> small');
  has(
    r`\textcolor{red}{r} {\color[HTML]{00ff00} g}`,
    "color:red",
    "color:#00ff00",
  );
});

test("nested lists keep their items and labels", () => {
  const list = r`\begin{enumerate}
\item One \begin{enumerate} \item In a \item In b \end{enumerate}
\item Two
\begin{itemize} \item Dot \end{itemize}
\end{enumerate}`;
  assert.equal(text(list), "1. One (a) In a (b) In b 2. Two • Dot");
  assert.equal(
    text(r`\begin{enumerate}[label=(\alph*)]\item x\item y\end{enumerate}`),
    "(a) x (b) y",
  );
  assert.equal(
    text(r`\begin{enumerate}[i)]\item x\item y\end{enumerate}`),
    "i) x ii) y",
  );
  assert.equal(
    text(
      r`\begin{enumerate}\setcounter{enumi}{4}\item x\item[*] y\item z\end{enumerate}`,
    ),
    "5. x * y 6. z",
  );
  assert.equal(
    text(r`\begin{description}\item[Term] meaning\end{description}`),
    "Term &ensp; meaning",
  );
  assert.equal(
    text(
      r`\renewcommand{\labelenumi}{(\roman{enumi})}\begin{enumerate}\item x\end{enumerate}`,
    ),
    "(i) x",
  );
});

test("sections are numbered, and the contents lists them", () => {
  const doc = r`\tableofcontents\section{A}\subsection{B}\section*{C}\section{D}`;
  assert.equal(text(doc), "Contents 1 A 1.1 B 2 D 1 A 1.1 B C 2 D");
  assert.equal(text(r`\section{A}\appendix\section{B}`), "1 A A B");
  assert.equal(text(r`\setcounter{section}{2}\section{X}`), "3 X");
});

test("references, including forward ones", () => {
  const doc = r`See \ref{s}, \eqref{e}, \autoref{t} and \Cref{s}.
\section{S}\label{s}
\begin{align} a &= b \nonumber \\ c &= d \label{e} \end{align}
\begin{theorem}\label{t} T \end{theorem} \ref{none}`;
  assert.match(text(doc), /^See 1, \(1\), theorem&nbsp;1 and Section&nbsp;1\./);
  has(doc, "There is no \\label{none}", r`\tag{1}`);
  hasNot(doc, r`\tag{2}`);
  assert.match(
    text(
      r`\begin{enumerate}\item a \item\label{i} b\end{enumerate} Part \ref{i}`,
    ),
    /Part 2$/,
  );
});

test("equation environments KaTeX doesn't have", () => {
  for (const env of [
    "multline",
    "eqnarray",
    "flalign",
    "gather",
    "align*",
    "equation",
  ]) {
    hasNot(
      `\\begin{${env}} a &=& b \\\\ c &=& d \\end{${env}}`.replace(
        /&=&/g,
        env === "eqnarray"
          ? "&=&"
          : env.startsWith("align") || env === "flalign"
            ? "&="
            : "=",
      ),
      "katex-error",
      "latex-error",
    );
  }
  has(
    r`\begin{subequations}\begin{align}a&=b\\c&=d\end{align}\end{subequations}\begin{equation}e\end{equation}`,
    r`\tag{1a}`,
    r`\tag{1b}`,
    r`\tag{2}`,
  );
});

test("the document's own commands", () => {
  has(r`\newcommand{\R}{\mathbb{R}}$x \in \R$`, r`x \in \mathbb{R}`);
  has(
    r`\newcommand{\pair}[2][0]{(#1, #2)}\pair{1} \pair[3]{4}`,
    "(0, 1) (3, 4)",
  );
  has(
    r`\DeclareMathOperator*{\argmax}{arg\,max}$\argmax_x f$`,
    r`\operatorname*{arg\,max}_x f`,
  );
  has(r`\newcommand{\a}{\alpha}$\a b$`, r`\alpha b`);
  has(r`\newcommand{\x}{\x}\x`, "never ends");
});

test("theorems and proofs", () => {
  const doc = r`\newtheorem{thm}{Theorem}[section]\newtheorem{lem}[thm]{Lemma}
\section{A}\begin{thm}[Squeeze] x\end{thm}\begin{lem} y\end{lem}\begin{proof} z\end{proof}`;
  assert.equal(
    text(doc),
    "1 A Theorem 1.1 (Squeeze) . x Lemma 1.2. y Proof. z □",
  );
});

test("tables follow their column spec and rules", () => {
  const doc = r`\begin{tabular}[t]{|l|*{2}{r}|p{3cm}|}
\hline A \& B & 2 & 3 & 4 \\ \hline
\multicolumn{2}{c}{\textbf{T}} & $\begin{matrix}1&2\\3&4\end{matrix}$ & x \\[4pt]
\multirow{2}{*}{M} & 1 & 2 & 3 \\ \cline{2-4}
 & 4 & 5 & 6 \\ \hline
\end{tabular}`;
  const out = html(doc);
  assert.equal(out.match(/<tr>/g).length, 4);
  has(
    doc,
    "A &amp; B",
    'colspan="2"',
    'rowspan="2"',
    "width:8.535em",
    "latex-rule-bottom",
    "latex-rule-left",
  );
  assert.equal(out.split("<tr>")[4].match(/<td/g).length, 3);
  hasNot(doc, "hline", "cline", "4pt");
});

test("floats, footnotes and a bibliography", () => {
  const doc = r`\begin{table}[ht]\centering\caption{Results}\label{r}\begin{tabular}{c}1\end{tabular}\end{table}
Table \ref{r}\footnote{Note $x$.} \cite[p.~2]{k}
\begin{thebibliography}{9}\bibitem{k} Knuth\end{thebibliography}`;
  assert.match(
    text(doc),
    /^Table 1: Results 1 Table 1 1 \[1, p\.&nbsp;2\] References \[1\] Knuth Note/,
  );
  hasNot(doc, "[ht]");
});

test("mistakes are shown where they are, and the rest still renders", () => {
  assert.match(text("cost $5 only\n\nnext $x$"), /cost \$ 5 only next/);
  assert.match(text(r`\begin{itemize}\item a`), /There|begin\{itemize\} • a/);
  assert.match(text(r`\nosuch{x} after`), /\\nosuch x after/);
  has(r`\end{foo}`, "latex-error");
  has(r`a \rightarrow b`, r`\rightarrow`);
});

test("nothing unsafe gets through", () => {
  const evil = [
    r`<script>alert(1)</script><img src=x onerror=alert(1)>`,
    r`\href{javascript:alert(1)}{x} \url{data:text/html,x}`,
    r`\href{https://a.test/" onclick="alert(1)}{x}`,
    r`\textcolor{red;background:url(//a.test)}{x} \color[HTML]{"><script>}`,
    r`\hspace{1em;color:red} \rule{1em" onclick="x}{1pt}`,
    r`\begin{tabular}{p{1cm" onclick="x}} x \end{tabular}`,
    r`\ref{<script>} \cite{<script>} \begin{<script>}x\end{<script>} \label{<script>}`,
    r`\includegraphics{<img src=x onerror=1>} \begin{verbatim}<script>\end{verbatim}`,
    r`$\href{javascript:alert(1)}{x} \htmlData{a=b}{z} \includegraphics{https://a.test/a.png}$`,
    "\uE000ref\uE001<script>\uE001<script>\uE002",
  ];
  for (const tex of evil) {
    const out = renderLatex(tex);
    // Attributes are always double-quoted, so look at the real tags only.
    const tags =
      out.match(/<[a-z][^\s>]*(?:\s+[\w-]+(?:="[^"]*")?)*\s*\/?>/gi) ?? [];
    for (const tag of tags) {
      assert.doesNotMatch(tag, /^<(?:script|img|iframe)/i, tex);
      assert.doesNotMatch(tag.replace(/"[^"]*"/g, '""'), /\son\w+=/i, tex);
      assert.doesNotMatch(tag, /(?:href|src)="(?!https?:|mailto:)/i, tex);
      assert.doesNotMatch(tag, /url\(/i, tex);
    }
    assert.doesNotMatch(out, /<script|<img/i, tex);
  }
});

test("a half-typed document never breaks or stalls", () => {
  const doc = r`\newcommand{\R}[1][n]{\mathbb{R}^{#1}}\title{A {b}}\begin{document}\maketitle
\section{One}\label{a} Text \textbf{b} $x \in \R[2]$ \cite{k} % note
\begin{enumerate}[label=(\alph*)]\item a\begin{itemize}\item[x] b\end{itemize}\end{enumerate}
\begin{tabular}{|c|p{2cm}|}\hline a & \multirow{2}{*}{b} \\ \cline{1-1} c \\\end{tabular}
\begin{align}a&=b\label{q}\\c&=d\end{align}\verb|x| \[ y \] \begin{theorem}[N] t\end{theorem}\end{document}`;
  for (let i = 0; i <= doc.length; i++) {
    for (const part of [doc.slice(0, i), doc.slice(i)]) {
      assert.doesNotMatch(
        renderLatex(part),
        /nested too deeply|undefined|NaN/,
        part,
      );
    }
  }
  const started = performance.now();
  for (const bomb of [
    "{",
    "\\begin{itemize}\\item ",
    "$",
    "[",
    "\\textbf{",
    "\\\\",
    "\\begin{x}",
    "%\n",
  ]) {
    renderLatex(bomb.repeat(3000));
  }
  assert.ok(performance.now() - started < 10_000);
});
