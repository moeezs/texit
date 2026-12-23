// The package each command or environment comes from, for the ones people
// often use without loading it.
const PROVIDES: Record<string, string> = {
  amsmath:
    "align align* aligned gather gather* gathered multline multline* split cases matrix pmatrix bmatrix Bmatrix vmatrix Vmatrix alignat alignat* flalign flalign* equation* subequations text dfrac tfrac binom dbinom tbinom operatorname DeclareMathOperator eqref intertext substack boxed tag iint iiint implies impliedby iff overset underset numberwithin xrightarrow xleftarrow",
  amssymb:
    "mathbb mathfrak square blacksquare therefore because leqslant geqslant lesssim gtrsim varnothing nmid nexists complement checkmark rightsquigarrow upharpoonright subsetneq supsetneq trianglelefteq",
  amsthm: "proof theoremstyle newtheorem* qedhere qedsymbol",
  mathtools: "coloneqq prescript DeclarePairedDelimiter mathclap dcases",
  mathrsfs: "mathscr",
  bm: "bm",
  cancel: "cancel bcancel xcancel cancelto",
  siunitx: "SI si qty unit num ang",
  physics: "dv pdv qty* bra ket braket abs norm grad curl",
  graphicx: "includegraphics scalebox resizebox rotatebox",
  xcolor: "textcolor color colorbox fcolorbox definecolor pagecolor",
  hyperref: "href url hypersetup autoref nolinkurl",
  booktabs: "toprule midrule bottomrule cmidrule addlinespace",
  multirow: "multirow",
  tabularx: "tabularx",
  longtable: "longtable",
  array: "newcolumntype arraybackslash",
  enumitem: "setlist",
  multicol: "multicols multicols*",
  geometry: "geometry",
  setspace: "onehalfspacing doublespacing singlespacing spacing",
  ulem: "sout uline uwave",
  soul: "hl",
  tikz: "tikzpicture tikz usetikzlibrary tikzset",
  pgfplots: "axis addplot pgfplotsset",
  listings: "lstlisting lstinline lstset",
  algorithm: "algorithm",
  algpseudocode: "algorithmic State While If For EndFor EndIf EndWhile",
  subcaption: "subfigure subcaption",
  caption: "captionsetup caption*",
  fancyhdr: "fancyhead fancyfoot fancyhf",
  titlesec: "titleformat titlespacing titlerule",
  cleveref: "cref Cref",
  float: "restylefloat floatstyle",
  tcolorbox: "tcolorbox newtcolorbox",
  chemfig: "chemfig",
  mhchem: "ce",
  circuitikz: "circuitikz",
  fontawesome5: "faIcon faLinkedin faGithub faEnvelope faPhone faGlobe",
};

const PACKAGE_OF = new Map(
  Object.entries(PROVIDES).flatMap(([name, commands]) =>
    commands.split(" ").map((command) => [command, name] as const),
  ),
);

// Packages that load others, or stand in for them.
const INCLUDES: Record<string, string[]> = {
  mathtools: ["amsmath"],
  physics: ["amsmath"],
  amsfonts: ["amssymb"],
  color: ["xcolor"],
  url: ["hyperref"],
  tikz: ["graphicx", "xcolor"],
  pgfplots: ["tikz", "graphicx", "xcolor"],
  circuitikz: ["tikz", "graphicx", "xcolor"],
  tcolorbox: ["tikz", "graphicx", "xcolor"],
  graphics: ["graphicx"],
  tabularx: ["array"],
  algpseudocodex: ["algpseudocode"],
  algorithm2e: ["algorithm", "algpseudocode"],
  algcompatible: ["algpseudocode"],
  algorithmic: ["algpseudocode"],
  subfig: ["subcaption", "caption"],
  subcaption: ["caption"],
  fontawesome: ["fontawesome5"],
  chemformula: ["mhchem"],
  // Classes
  beamer: ["amsmath", "amssymb", "amsthm", "graphicx", "xcolor", "hyperref"],
  amsart: ["amsmath", "amsthm"],
  amsbook: ["amsmath", "amsthm"],
  amsproc: ["amsmath", "amsthm"],
};

const withoutComments = (source: string) =>
  source.replace(/(?<!\\)%.*$/gm, "");

function loadedPackages(source: string) {
  const loaded = new Set<string>();
  const add = (name: string) => {
    if (loaded.has(name)) return;
    loaded.add(name);
    INCLUDES[name]?.forEach(add);
  };
  for (const [, names] of withoutComments(source).matchAll(
    /\\(?:usepackage|RequirePackage|documentclass)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g,
  )) {
    names.split(",").forEach((name) => add(name.trim()));
  }
  return loaded;
}

/** The package that a command or environment comes from, if we know it. */
export const packageFor = (command: string) => PACKAGE_OF.get(command);

/** Packages that a snippet needs and the document doesn't load. */
export function missingPackages(source: string, snippet: string) {
  const loaded = loadedPackages(source);
  loadedPackages(snippet).forEach((name) => loaded.add(name));
  const missing = new Set<string>();
  for (const [, environment, command] of withoutComments(snippet).matchAll(
    /\\begin\{([^}]+)\}|\\([A-Za-z]+)/g,
  )) {
    const name = packageFor(environment ?? command);
    if (!name || loaded.has(name)) continue;
    const defined = new RegExp(
      `\\\\(?:(?:re)?new(?:command|environment|theorem)|def|DeclareMathOperator)\\*?\\s*\\{?\\\\?${environment ?? command}\\b`.replace(
        /\*(?=\\b$)/,
        "\\*",
      ),
    );
    if (!defined.test(source) && !defined.test(snippet)) missing.add(name);
  }
  return [...missing];
}

/** Where to load more packages. Null if the document has no preamble. */
export function addPackages(source: string, names: string[]) {
  const begin = source.search(/^[^%\n]*\\begin\{document\}/m);
  const preamble = begin < 0 ? source : source.slice(0, begin);
  const last = [
    ...preamble.matchAll(
      /^[^%\n]*\\(?:usepackage|documentclass)\s*(?:\[[^\]]*\])?\s*\{[^}]*\}.*$/gm,
    ),
  ].at(-1);
  if (!last || !names.length) return null;
  const at = last.index + last[0].length;
  return {
    from: at,
    to: at,
    text: names.map((name) => `\n\\usepackage{${name}}`).join(""),
  };
}
