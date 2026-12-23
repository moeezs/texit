import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { LandingDemo } from "@/components/landing-demo";
import {
  ExampleRow,
  Headline,
  LandingMotion,
  Marked,
} from "@/components/landing-motion";
import { FannedSheets, HeroSheet } from "@/components/landing-sheets";
import { Logo } from "@/components/logo";
import LatexRenderer from "@/components/latex-renderer";
import { RedirectIfSignedIn } from "@/components/redirect-if-signed-in";
import { TornEdge } from "@/components/torn-edge";
import { Button } from "@/components/ui/button";
import { MONTHLY_AI_LIMIT } from "@/lib/limits";

const examples = [
  {
    ask: "truth table for p implies q",
    latex: `\\begin{tabular}{c c | c}
$p$ & $q$ & $p \\rightarrow q$ \\\\ \\hline
T & T & T \\\\
T & F & F \\\\
F & T & T \\\\
F & F & T
\\end{tabular}`,
  },
  {
    ask: "matrix that rotates by theta around the z axis",
    latex: `$$R_z(\\theta) = \\begin{bmatrix} \\cos\\theta & -\\sin\\theta & 0 \\\\ \\sin\\theta & \\cos\\theta & 0 \\\\ 0 & 0 & 1 \\end{bmatrix}$$`,
  },
  {
    ask: "the epsilon delta definition of a limit",
    latex: `$$\\begin{gathered} \\forall \\varepsilon > 0 \\;\\; \\exists \\delta > 0 : \\\\ 0 < |x - a| < \\delta \\implies |f(x) - L| < \\varepsilon \\end{gathered}$$`,
  },
];

function StartButton() {
  return (
    <Button variant="pen" className="h-12 px-6 text-base" asChild>
      <Link href="/signup">Start a document</Link>
    </Button>
  );
}

/** The folded corner behind the hero: graph paper with a ruler along the edge. */
function FoldedCorner() {
  return (
    <div
      aria-hidden
      className="absolute inset-y-0 right-0 -z-10 hidden w-[44vw] md:block"
    >
      <div className="absolute inset-0 bg-desk [clip-path:polygon(100%_0,100%_100%,0_100%)]">
        <div className="graph-lines absolute inset-0 opacity-45" />
        <div className="absolute inset-y-0 right-0 w-4 bg-[repeating-linear-gradient(var(--ring)_0_1px,transparent_1px_14px)] opacity-60" />
        <div className="absolute inset-y-0 right-0 w-8 bg-[repeating-linear-gradient(var(--ring)_0_1px,transparent_1px_70px)] opacity-60" />
      </div>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full text-input"
      >
        <path
          d="M100 0 L0 100"
          stroke="currentColor"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

export default function LandingPage() {
  return (
    <LandingMotion>
      {/* Without JavaScript nothing animates in, so show it all. */}
      <noscript>
        <style>{`[data-motion] { opacity: 1 !important; transform: none !important; clip-path: none !important; }`}</style>
      </noscript>
      <RedirectIfSignedIn />
      <AppHeader home="/">
        <Button variant="ghost" className="h-10 px-3" asChild>
          <Link href="/login">Sign in</Link>
        </Button>
      </AppHeader>

      <main className="flex-1 overflow-x-clip">
        <section className="relative isolate">
          <FoldedCorner />
          <div className="mx-auto grid max-w-6xl items-center gap-x-16 px-5 pt-14 pb-16 sm:px-8 sm:pt-20 sm:pb-24 md:grid-cols-[7fr_5fr]">
            <div>
              <Headline />
              <p className="mt-8 max-w-lg text-lg leading-relaxed text-pretty sm:text-xl sm:leading-relaxed">
                TeXit is a LaTeX editor for problem sets, proofs and notes. It
                runs in your browser, with nothing to install and no compile
                button.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-3">
                <StartButton />
                <span className="text-sm text-muted-foreground">
                  Free with a Google account
                </span>
              </div>
            </div>
            <div className="hidden md:block">
              <HeroSheet />
            </div>
          </div>
          <div className="mx-auto max-w-6xl px-5 pb-24 sm:px-8 sm:pb-36">
            <LandingDemo />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-28 sm:px-8 sm:pb-44">
          <h2 className="font-tex max-w-3xl text-4xl leading-tight text-balance sm:text-6xl sm:leading-[1.15]">
            Forgot the syntax? Ask for it{" "}
            <Marked mark="circle">in words.</Marked>
          </h2>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-pretty">
            The assistant writes the LaTeX and shows it typeset, so you can
            check it before you use it. You can also send it a photo of your
            handwritten work. You get {MONTHLY_AI_LIMIT} requests a month.
          </p>
          <dl className="mt-14">
            {examples.map(({ ask, latex }) => (
              <ExampleRow key={ask} ask={ask}>
                <LatexRenderer content={latex} />
              </ExampleRow>
            ))}
          </dl>
        </section>

        <section className="grain relative bg-desk">
          <TornEdge seed={1} className="text-desk" />
          <div className="mx-auto max-w-6xl px-5 pt-14 pb-32 sm:px-8 sm:pt-20 sm:pb-52">
            <h2 className="font-tex mx-auto max-w-3xl text-center text-4xl leading-tight text-balance sm:text-6xl sm:leading-[1.15]">
              Hand in something that{" "}
              <Marked mark="underline">looks typeset.</Marked>
            </h2>
            <p className="mx-auto mt-7 mb-16 max-w-xl text-center text-lg leading-relaxed text-pretty sm:mb-20">
              Download your work as a PDF in Computer Modern, the typeface LaTeX
              is known for. The pages in the editor are the pages you get.
            </p>
            <FannedSheets />
          </div>
        </section>

        <section className="relative bg-foreground text-background">
          <TornEdge seed={4} className="text-foreground" />
          <div className="mx-auto grid max-w-6xl gap-12 px-5 pt-14 pb-28 sm:px-8 sm:pt-20 sm:pb-40 lg:grid-cols-[3fr_2fr] lg:gap-20">
            <div>
              <h2 className="font-tex text-4xl leading-tight text-balance sm:text-5xl xl:text-[3.4rem] sm:leading-[1.15]">
                Good for homework. <br className="hidden sm:block" />
                Not for your thesis, yet.
              </h2>
              <p className="mt-7 max-w-xl text-lg leading-relaxed text-pretty text-background/80">
                TeXit draws the page itself instead of running a full TeX
                install. That makes it quick, and it also means some things
                aren’t supported. Your source stays plain LaTeX, so you can copy
                it into any other editor.
              </p>
            </div>
            <div className="space-y-7 text-lg leading-relaxed lg:pt-4">
              <div>
                <h3 className="font-tex text-2xl">Works well</h3>
                <p className="mt-1 text-background/80">
                  Equations, proofs, matrices, tables, nested lists, numbered
                  sections, cross-references and your own commands.
                </p>
              </div>
              <div>
                <h3 className="font-tex text-2xl">Doesn’t work yet</h3>
                <p className="mt-1 text-background/80">
                  TikZ drawings, images, bibliography files and most extra
                  packages.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="grain relative bg-background">
          <TornEdge seed={7} className="text-background" />
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-5 pt-14 pb-24 sm:px-8 sm:pt-20 sm:pb-32 md:flex-row md:items-center md:justify-between">
            <h2 className="font-tex text-5xl leading-tight text-balance sm:text-7xl">
              Got something <Marked mark="circle">due?</Marked>
            </h2>
            <StartButton />
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 text-sm text-muted-foreground sm:px-8">
          <span className="flex items-center gap-2.5">
            <Logo className="size-6" /> © 2026 TeXit
          </span>
          <a
            href="https://github.com/moeezs/texit"
            className="py-2 underline underline-offset-4 hover:text-foreground"
          >
            Source on GitHub
          </a>
        </div>
      </footer>
    </LandingMotion>
  );
}
