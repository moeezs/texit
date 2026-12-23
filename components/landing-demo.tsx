"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";
import LatexRenderer from "@/components/latex-renderer";
import { PenMark, usePrefersReducedMotion } from "@/components/landing-motion";

const QUESTION = `\\section*{Question 2}
Show that the sum of the first $n$ odd
numbers is $n^2$.

`;
const SOLVED = `${QUESTION}\\textbf{Proof.} Write the $k$-th odd number
as $2k - 1$. Then

\\begin{align*}
  \\sum_{k=1}^{n} (2k - 1)
    &= 2 \\sum_{k=1}^{n} k - n \\\\
    &= n(n + 1) - n \\\\
    &= n^2.
\\end{align*}`;
const TYPING_MS = 24;

/** While typing, only typeset finished lines, so no broken maths flashes by. */
function finishedLines(source: string) {
  if (source === SOLVED) return source;
  const lines = source.slice(0, source.lastIndexOf("\n") + 1);
  return lines.includes("\\begin{align*}") ? `${lines}\\end{align*}` : lines;
}

/** The app's own renderer, so what visitors see here is what they get. */
export function LandingDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.25 });
  const reducedMotion = usePrefersReducedMotion();
  const [typed, setTyped] = useState(QUESTION.length);
  // Set once the visitor takes over.
  const [edited, setEdited] = useState<string | null>(null);

  const typing = edited === null && typed < SOLVED.length;

  useEffect(() => {
    if (!inView || !typing) return;
    const timeout = setTimeout(
      () => setTyped((n) => (reducedMotion ? SOLVED.length : n + 1)),
      reducedMotion ? 0 : typed === QUESTION.length ? 900 : TYPING_MS,
    );
    return () => clearTimeout(timeout);
  }, [inView, typing, typed, reducedMotion]);

  const source = edited ?? SOLVED.slice(0, typed);

  return (
    <div
      ref={ref}
      className="grid overflow-hidden rounded-md shadow-lifted ring-1 ring-foreground/15 md:grid-cols-2"
    >
      <div className="flex flex-col border-b border-border bg-background md:border-r md:border-b-0">
        <label
          htmlFor="demo-source"
          className="px-5 pt-4 text-sm text-muted-foreground sm:px-6"
        >
          Edit this. The page updates as you type.
        </label>
        <textarea
          id="demo-source"
          value={source}
          onFocus={() => setTyped(SOLVED.length)}
          onChange={(e) => setEdited(e.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className="min-h-[30rem] flex-1 resize-none bg-transparent px-5 py-4 font-mono text-base leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pen sm:px-6 md:text-sm md:leading-7"
        />
      </div>
      <div className="relative min-h-[27rem] min-w-0 overflow-x-auto bg-sheet px-6 py-8 sm:px-10 sm:py-10">
        <LatexRenderer content={edited ?? finishedLines(source)} />
        {edited === null && !typing ? (
          <PenMark
            viewBox="0 0 60 50"
            paths={["M4 28 L 20 45 L 56 4"]}
            className="absolute right-10 bottom-10 h-11 w-14"
            delay={0.3}
            strokeWidth={5}
          />
        ) : null}
      </div>
    </div>
  );
}
