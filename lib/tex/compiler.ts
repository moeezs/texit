import type { SiglumCompiler } from "@siglum/engine";
import { toDocument } from "./document";
import { explainFailure, type TexProblem } from "./errors";

// Real pdfLaTeX (TeX Live 2026), running in the browser. The engine and the
// packages a document uses come from Siglum's CDN and are kept in the browser's
// cache. The document itself is never sent anywhere.
const RELEASE = "tl2026-0cc2592f50103429";
const CDN = `https://packages.siglum.org/releases/${RELEASE}`;

/** Give up when nothing has happened for this long, as in an endless loop. */
const STALL_MS = 60_000;

export type CompileOutcome =
  | { pdf: Uint8Array<ArrayBuffer> }
  | { problem: TexProblem };

/** The engine couldn't be loaded, which says nothing about the document. */
export class EngineError extends Error {}

// Browsers can fail a download when another tab is saving the same file.
const LOAD_TRIES = 3;
const RETRY_MS = 1000;

let engine: Promise<SiglumCompiler> | null = null;
let onActivity = () => {};

async function start() {
  const { SiglumCompiler } = await import("@siglum/engine");
  // Scripts run with the user's session, so they come from our own site.
  const scripts = `${location.origin}/tex/${RELEASE}`;
  const compiler = new SiglumCompiler({
    workerUrl: new URL("@siglum/engine/worker", import.meta.url).toString(),
    jsUrl: `${scripts}/busytex.js`,
    xzwasmUrl: `${scripts}/xzwasm.js`,
    wasmUrl: `${CDN}/wasm/busytex.wasm`,
    bundlesUrl: `${CDN}/bundles`,
    ctanProxyUrl: CDN,
    // This would keep a copy of every version of the PDF on the computer.
    enableDocCache: false,
    // It only looks for packages in the document, but classes need this too.
    eagerBundles: ["graphics"],
    onLog: () => onActivity(),
    onProgress: () => onActivity(),
  });
  for (let tries = 1; ; tries++) {
    try {
      await compiler.init();
      return compiler;
    } catch (error) {
      compiler.unload();
      if (tries === LOAD_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
}

/** Drops the engine, so that the next compile starts a new one. */
function reset() {
  const old = engine;
  engine = null;
  void old?.then((compiler) => compiler.unload()).catch(() => {});
}

function whileActive<T>(work: Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    onActivity = () => {
      clearTimeout(timer);
      timer = setTimeout(() => reject(new Error("stalled")), STALL_MS);
    };
    onActivity();
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Compiles one document. Don't start another until it's done. */
export async function compileLatex(source: string): Promise<CompileOutcome> {
  const document = toDocument(source);
  if (!document) return { problem: { message: "The document is empty." } };

  let compiler: SiglumCompiler;
  try {
    engine ??= start();
    compiler = await whileActive(engine);
  } catch (error) {
    reset();
    throw new EngineError("Couldn't load LaTeX.", { cause: error });
  }

  try {
    const result = await whileActive(compiler.compile(document));
    if (result.success) return { pdf: result.pdf };
    return {
      problem: explainFailure(result.error, result.log ?? "", source),
    };
  } catch (error) {
    reset();
    if (!navigator.onLine) {
      throw new EngineError("Couldn't load LaTeX.", { cause: error });
    }
    return {
      problem: {
        message:
          "LaTeX got stuck on this document. Look for a command that uses itself.",
      },
    };
  }
}
