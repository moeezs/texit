// LaTeX's ordinary bullets, the euro sign and everything under
// \usepackage[T1]{fontenc} use the EC and TC fonts. The engine has them only in
// a 60 MB bundle, and doesn't tell pdfTeX about it. Latin Modern is the same
// design and is already loaded, so draw them with that.

const SIZES = [
  500, 600, 700, 800, 900, 1000, 1095, 1200, 1440, 1728, 2074, 2488, 2986, 3583,
];

/** EC family: the Latin Modern font, and the point sizes it's drawn for. */
const LATIN_MODERN: Record<string, [name: string, sizes: number[]]> = {
  rm: ["lmr", [5, 6, 7, 8, 9, 10, 12, 17]],
  bx: ["lmbx", [5, 6, 7, 8, 9, 10, 12]],
  ti: ["lmri", [7, 8, 9, 10, 12]],
  sl: ["lmro", [8, 9, 10, 12, 17]],
  bi: ["lmbxi", [10]],
  bl: ["lmbxo", [10]],
  rb: ["lmb", [10]],
  cc: ["lmcsc", [10]],
  sc: ["lmcsco", [10]],
  ui: ["lmu", [10]],
  ss: ["lmss", [8, 9, 10, 12, 17]],
  si: ["lmsso", [8, 9, 10, 12, 17]],
  sx: ["lmssbx", [10]],
  so: ["lmssbo", [10]],
  tt: ["lmtt", [8, 9, 10, 12]],
  it: ["lmtti", [10]],
  st: ["lmtto", [10]],
  tc: ["lmtcsc", [10]],
  vt: ["lmvtl", [10]],
  vi: ["lmvtlo", [10]],
};

// Latin Modern has no bold small capitals, so these do need the big bundle.
const CM_SUPER = ["xc", "oc"];

const ENCODINGS = [
  ["ec", "enclmec", "lm-ec"],
  ["tc", "enclmts1", "lm-ts1"],
];

const mapLines = SIZES.flatMap((size) => {
  const digits = String(size).padStart(4, "0");
  return [
    ...ENCODINGS.flatMap(([prefix, encoding, file]) =>
      Object.entries(LATIN_MODERN).map(([family, [name, drawn]]) => {
        const points = size / 100;
        const nearest = drawn.reduce((a, b) =>
          Math.abs(b - points) < Math.abs(a - points) ? b : a,
        );
        return `${prefix}${family}${digits} " ${encoding} ReEncodeFont " <${file}.enc <${name}${nearest}.pfb`;
      }),
    ),
    ...CM_SUPER.map(
      (family) =>
        `ec${family}${digits} " T1Encoding ReEncodeFont " <cm-super-t1.enc <sf${family}${digits}.pfb`,
    ),
  ];
});

/** TeX that sets this up. It has to run after the preamble. */
export const FONT_SETUP = `\\ifdefined\\pdfmapline${mapLines
  .map((line) => `\\pdfmapline{=${line}}`)
  .join("")}\\fi{}`;
