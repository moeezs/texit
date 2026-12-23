"use client";

import { useRef } from "react";
import {
  motion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import {
  PenMark,
  PenNote,
  usePrefersReducedMotion,
} from "@/components/landing-motion";

/** Made from docs/landing with TeXit. */
function Sheet({
  name,
  children,
}: {
  name: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="@container relative aspect-[17/22] w-full overflow-hidden bg-sheet shadow-lifted ring-1 ring-foreground/5">
      <img src={`/landing/${name}.svg`} alt="" className="size-full" />
      {children}
    </div>
  );
}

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
        <Sheet name="algebra">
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
            className="absolute top-[54.6%] left-[48%] h-[3.8%] w-[17.5%]"
            delay={2.1}
            strokeWidth={3}
          />
          <PenNote
            delay={2.6}
            className="absolute top-[52.8%] right-[10%] rotate-3 text-[8cqw]"
          >
            nice!
          </PenNote>
        </Sheet>
      </motion.div>
    </motion.div>
  );
}

function FannedSheet({
  name,
  progress,
  side,
}: {
  name: string;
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
      <Sheet name={name} />
    </motion.div>
  );
}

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
      <FannedSheet name="logic" progress={progress} side={-1} />
      <FannedSheet name="calculus" progress={progress} side={1} />
      <FannedSheet name="physics" progress={progress} side={0} />
    </div>
  );
}
