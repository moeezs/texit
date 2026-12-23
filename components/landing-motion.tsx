"use client";

import { useSyncExternalStore } from "react";
import { MotionConfig, motion, type Variants } from "motion/react";

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function watchReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Like Motion's hook, but the first render always matches the server's. */
export const usePrefersReducedMotion = () =>
  useSyncExternalStore(
    watchReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  );

export function LandingMotion({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** A line drawn with the red pen. Each path follows the one before it. */
export function PenMark({
  paths,
  viewBox,
  className,
  delay = 0,
  strokeWidth = 4,
}: {
  paths: string[];
  viewBox: string;
  className?: string;
  delay?: number;
  strokeWidth?: number;
}) {
  return (
    <motion.svg
      viewBox={viewBox}
      preserveAspectRatio="none"
      fill="none"
      aria-hidden
      className={`pointer-events-none overflow-visible text-pen ${className}`}
      initial="hidden"
      whileInView="drawn"
      viewport={{ once: true, amount: 0.8 }}
    >
      {paths.map((d, i) => (
        <motion.path
          key={d}
          d={d}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          variants={{
            hidden: { pathLength: 0, opacity: 0 },
            drawn: {
              pathLength: 1,
              opacity: 1,
              transition: {
                pathLength: {
                  delay: delay + i * 0.35,
                  duration: 0.5,
                  ease: "easeInOut",
                },
                opacity: { delay: delay + i * 0.35, duration: 0.01 },
              },
            },
          }}
        />
      ))}
    </motion.svg>
  );
}

const word: Variants = {
  hidden: { opacity: 0, y: "0.35em" },
  shown: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, ease: EASE_OUT },
  },
};

export function Headline() {
  const words = ["Type", "LaTeX.", "Watch", "the", "page"];
  return (
    <motion.h1
      initial="hidden"
      animate="shown"
      transition={{ staggerChildren: 0.07 }}
      className="font-tex text-5xl leading-[1.06] text-balance sm:text-7xl xl:text-[5.4rem]"
    >
      {words.map((text) => (
        <span key={text}>
          <motion.span data-motion variants={word} className="inline-block">
            {text}
          </motion.span>{" "}
        </span>
      ))}
      <motion.span data-motion variants={word} className="inline-block">
        <Marked mark="underline" delay={0.8}>
          appear.
        </Marked>
      </motion.span>
    </motion.h1>
  );
}

/** A note in the red pen, written from left to right. */
export function PenNote({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    // The outer element is watched, because a clipped one never counts as seen.
    <motion.span
      className={`font-hand leading-none text-pen ${className}`}
      initial="hidden"
      whileInView="written"
      viewport={{ once: true, amount: 0.8 }}
    >
      <motion.span
        data-motion
        className="block"
        variants={{
          hidden: { clipPath: "inset(-20% 100% -20% 0%)" },
          written: {
            clipPath: "inset(-20% -5% -20% 0%)",
            transition: { duration: 0.7, delay, ease: "easeInOut" },
          },
        }}
      >
        {children}
      </motion.span>
    </motion.span>
  );
}

/** A few words with a pen mark that is drawn when they scroll into view. */
export function Marked({
  children,
  mark,
  delay = 0.25,
}: {
  children: React.ReactNode;
  mark: "underline" | "circle";
  delay?: number;
}) {
  return (
    <span className="relative inline-block whitespace-nowrap">
      {children}
      {mark === "underline" ? (
        <PenMark
          viewBox="0 0 200 16"
          paths={["M2 7 C 50 2, 140 1, 197 5 C 150 6, 70 8, 34 13"]}
          className="absolute -bottom-[0.16em] left-0 h-[0.2em] w-full"
          delay={delay}
        />
      ) : (
        <PenMark
          viewBox="0 0 200 60"
          paths={[
            "M34 10 C 90 -2, 196 2, 197 28 C 198 56, 96 62, 44 56 C -8 50, -6 18, 62 7 C 92 2, 128 3, 150 8",
          ]}
          className="absolute -inset-x-[0.28em] -top-[0.02em] -bottom-[0.14em] h-[1.24em] w-[calc(100%+0.56em)]"
          delay={delay}
        />
      )}
    </span>
  );
}

/** A request and its answer: the rule is drawn, then the answer is written. */
export function ExampleRow({
  ask,
  children,
}: {
  ask: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      initial="hidden"
      whileInView="shown"
      viewport={{ once: true, amount: 0.6 }}
      className="relative grid items-center gap-x-12 gap-y-4 py-9 md:grid-cols-[2fr_3fr]"
    >
      <motion.span
        data-motion
        aria-hidden
        className="absolute inset-x-0 top-0 h-px origin-left bg-border"
        variants={{
          hidden: { scaleX: 0 },
          shown: { scaleX: 1, transition: { duration: 0.8, ease: EASE_OUT } },
        }}
      />
      <motion.dt
        data-motion
        className="text-lg text-pen"
        variants={{
          hidden: { opacity: 0 },
          shown: { opacity: 1, transition: { duration: 0.4, delay: 0.15 } },
        }}
      >
        “{ask}”
      </motion.dt>
      <motion.dd
        data-motion
        className="landing-example min-w-0 overflow-x-auto"
        variants={{
          hidden: { clipPath: "inset(0 100% 0 0)" },
          shown: {
            clipPath: "inset(0 0% 0 0)",
            transition: { duration: 1.1, delay: 0.45, ease: [0.4, 0, 0.2, 1] },
          },
        }}
      >
        {children}
      </motion.dd>
    </motion.div>
  );
}
