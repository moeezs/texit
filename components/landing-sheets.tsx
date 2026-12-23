"use client";

import { useRef } from "react";
import {
  motion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import LatexRenderer from "@/components/latex-renderer";
import {
  PenMark,
  PenNote,
  usePrefersReducedMotion,
} from "@/components/landing-motion";

const ALGEBRA = String.raw`\title{Linear Algebra}\author{Problem Set 4}\date{}\begin{document}\maketitle
\section*{Question 1}
Find the eigenvalues of
$$A = \begin{bmatrix} 2 & 1 \\ 1 & 2 \end{bmatrix}.$$
We solve $\det(A - \lambda I) = 0$:
\begin{align*}
(2 - \lambda)^2 - 1 &= 0 \\
2 - \lambda &= \pm 1 \\
\lambda &= 1, \; 3.
\end{align*}
The eigenvectors are
$$v_1 = \begin{bmatrix} 1 \\ -1 \end{bmatrix}, \quad v_3 = \begin{bmatrix} 1 \\ 1 \end{bmatrix}.$$
They are orthogonal, as expected for a symmetric matrix.
\section*{Question 2}
The determinant is the product of the eigenvalues, so
$$\det A = 1 \cdot 3 = 3.$$`;

const LOGIC = String.raw`\title{Discrete Maths}\author{Week 3}\date{}\begin{document}\maketitle
\textbf{Claim.} The square of an even number is even.

\textbf{Proof.} Let $n = 2k$ for some integer $k$. Then
$$n^2 = (2k)^2 = 4k^2 = 2(2k^2),$$
which is twice an integer, so $n^2$ is even.

\section*{Truth table}
\begin{center}
\begin{tabular}{c c | c}
$p$ & $q$ & $p \land q$ \\ \hline
T & T & T \\
T & F & F \\
F & T & F \\
F & F & F
\end{tabular}
\end{center}`;

const PHYSICS = String.raw`\title{Mechanics}\author{Lab 2: the pendulum}\date{}\begin{document}\maketitle
For small angles, $\sin\theta \approx \theta$, so
$$\frac{d^2\theta}{dt^2} + \frac{g}{L}\theta = 0.$$
The period is therefore
$$T = 2\pi\sqrt{\frac{L}{g}}.$$
\section*{Results}
\begin{center}
\begin{tabular}{|c|c|c|}
\hline
$L$ (m) & $T$ (s) & $g$ (m/s$^2$) \\ \hline
0.25 & 1.00 & 9.87 \\
0.50 & 1.42 & 9.79 \\
1.00 & 2.01 & 9.77 \\ \hline
\end{tabular}
\end{center}`;

const CALCULUS = String.raw`\title{Calculus II}\author{Integration by parts}\date{}\begin{document}\maketitle
\section*{Exercise 5}
Evaluate $\int x e^x \, dx$. Let $u = x$ and $dv = e^x \, dx$. Then
\begin{align*}
\int x e^x \, dx &= x e^x - \int e^x \, dx \\
&= (x - 1)e^x + C.
\end{align*}
\section*{Exercise 6}
$$\int_0^{\pi} \sin x \, dx = \Big[ -\cos x \Big]_0^{\pi} = 2$$
$$\int_0^{\infty} e^{-x} \, dx = 1$$`;

function Sheet({
  content,
  children,
}: {
  content: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-thumbnail aspect-[17/22] w-full bg-sheet shadow-lifted ring-1 ring-foreground/5">
      <div className="relative h-full overflow-hidden">
        <LatexRenderer content={content} />
        {children}
      </div>
    </div>
  );
}

/** Marked homework. It drops onto the page, then tilts back as you scroll. */
export function HeroSheet() {
  const reducedMotion = usePrefersReducedMotion();
  const { scrollY } = useScroll();
  const eased = useSpring(scrollY, { stiffness: 120, damping: 26 });
  const y = useTransform(eased, [0, 900], [0, -90]);
  const rotate = useTransform(eased, [0, 900], [4, -3]);

  return (
    <motion.div
      aria-hidden
      inert
      style={reducedMotion ? { rotate: 4 } : { y, rotate }}
    >
      <motion.div
        data-motion
        initial={{ opacity: 0, y: -50, rotate: 7, scale: 1.06 }}
        animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
        transition={{ duration: 0.9, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
      >
        <Sheet content={ALGEBRA}>
          <PenNote
            delay={1.5}
            className="absolute top-[5%] right-[7%] -rotate-6 text-[13cqw]"
          >
            10/10
          </PenNote>
          <PenMark
            viewBox="0 0 200 60"
            paths={[
              "M34 10 C 90 -2, 196 2, 197 28 C 198 56, 96 62, 44 56 C -8 50, -6 18, 62 7",
            ]}
            className="absolute top-[45.5%] left-[46%] h-[3.8%] w-[19%]"
            delay={2.1}
            strokeWidth={3}
          />
          <PenNote
            delay={2.6}
            className="absolute top-[43.8%] right-[10%] rotate-3 text-[8cqw]"
          >
            nice!
          </PenNote>
        </Sheet>
      </motion.div>
    </motion.div>
  );
}

function FannedSheet({
  content,
  progress,
  side,
}: {
  content: string;
  progress: MotionValue<number>;
  side: -1 | 0 | 1;
}) {
  const x = useTransform(progress, [0, 1], ["0%", `${side * 72}%`]);
  const y = useTransform(progress, [0, 1], ["0%", side ? "6%" : "0%"]);
  const rotate = useTransform(progress, [0, 1], [side * 1.5, side * 7]);

  return (
    <motion.div
      style={{ x, y, rotate }}
      className={`absolute inset-0 ${side ? "" : "z-10"}`}
    >
      <Sheet content={content} />
    </motion.div>
  );
}

/** Three finished pages that spread across the desk as they scroll in. */
export function FannedSheets() {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 0.9", "center 0.55"],
  });
  const spread = useTransform(() => 1);
  const progress = reducedMotion ? spread : scrollYProgress;

  return (
    <div
      ref={ref}
      aria-hidden
      inert
      className="relative mx-auto aspect-[17/22] w-[min(56vw,24rem)]"
    >
      <FannedSheet content={LOGIC} progress={progress} side={-1} />
      <FannedSheet content={CALCULUS} progress={progress} side={1} />
      <FannedSheet content={PHYSICS} progress={progress} side={0} />
    </div>
  );
}
