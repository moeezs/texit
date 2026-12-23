const STEPS = 150;

/** A repeatable random number from 0 to 1, so server and browser agree. */
const noise = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** Slow waves for the tear, plus small nicks for the fibres. */
function tear(seed: number, offset: number, roughness: number) {
  const points = Array.from({ length: STEPS + 1 }, (_, i) => {
    const wave =
      Math.sin(i / 11 + seed) * 7 + Math.sin(i / 4.3 + seed * 2) * 3.5;
    const nick = (noise(i + seed * 100 + offset) - 0.5) * roughness;
    return `${((i / STEPS) * 1440).toFixed(1)} ${(26 + offset + wave + nick).toFixed(1)}`;
  });
  return `M0 60 L${points.join(" L")} L1440 60 Z`;
}

/** Sits on top of a section, so the section looks torn along its top edge. */
export function TornEdge({
  seed,
  className,
}: {
  seed: number;
  className: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 1440 60"
      preserveAspectRatio="none"
      className={`absolute inset-x-0 bottom-full -mb-px h-9 w-full sm:h-14 ${className}`}
    >
      {/* The white core that shows where paper rips */}
      <path d={tear(seed, -8, 6)} className="fill-sheet" />
      <path d={tear(seed, 0, 4)} fill="currentColor" />
    </svg>
  );
}
