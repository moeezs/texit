import type { SiglumCompiler } from "@siglum/engine";
import { toDocument } from "./document";
import { explainFailure, type TexProblem } from "./errors";

// To update: install the new @siglum/engine, then take the release and both
// hashes from https://packages.siglum.org/latest
const RELEASE = "https://packages.siglum.org/releases/tl2026-0cc2592f50103429";
const ENGINE_HASH = "sha256-A27PZdon1KxhHShk1gs0Iq8X1gk/OGwmBnXlPFLFVjY=";
const XZ_HASH = "sha256-9x6zC7RtJY5dZ8dwM+lJ6f7/df9r6qxeT41U+1ql5f8=";

const LOAD_TRIES = 3;
const RETRY_MS = 1000;
const STALL_MS = 60_000;

export type CompileOutcome =
  | { pdf: Uint8Array<ArrayBuffer> }
  | { problem: TexProblem };

const MAX_RECENT = 4;
const recent = new Map<string, CompileOutcome>();

let engine: Promise<SiglumCompiler> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let onActivity = () => {};

// These run on our pages, so the browser rejects them if they ever change.
async function loadScript(path: string, integrity: string) {
  const response = await fetch(`${RELEASE}/${path}`, { integrity });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const code = await response.text();
  return URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
}

async function createEngine() {
  const [{ SiglumCompiler }, jsUrl, xzwasmUrl] = await Promise.all([
    import("@siglum/engine"),
    loadScript("wasm/busytex.js", ENGINE_HASH),
    loadScript("xzwasm.js", XZ_HASH),
  ]);
  const compiler = new SiglumCompiler({
    workerUrl: new URL("@siglum/engine/worker", import.meta.url).toString(),
    jsUrl,
    xzwasmUrl,
    wasmUrl: `${RELEASE}/wasm/busytex.wasm`,
    bundlesUrl: `${RELEASE}/bundles`,
    ctanProxyUrl: RELEASE,
    enableDocCache: false,
    // Classes such as moderncv need this, and the engine doesn't notice.
    eagerBundles: ["graphics"],
    onLog: () => onActivity(),
    onProgress: () => onActivity(),
  });
  try {
    await compiler.init();
    return compiler;
  } catch (error) {
    compiler.unload();
    throw error;
  }
}

// Chrome can fail a download while another tab is caching the same file.
async function startEngine() {
  for (let tries = 1; ; tries++) {
    try {
      return await createEngine();
    } catch (error) {
      if (tries === LOAD_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
}

function stopEngine() {
  void engine?.then((compiler) => compiler.unload()).catch(() => {});
  engine = null;
}

/** Rejects once the engine has been silent for STALL_MS. */
function whileActive<T>(work: Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    onActivity = () => {
      clearTimeout(timer);
      timer = setTimeout(() => reject(new Error("stalled")), STALL_MS);
    };
    onActivity();
    work.then(resolve, reject).finally(() => {
      onActivity = () => {};
      clearTimeout(timer);
    });
  });
}

async function compileNow(source: string): Promise<CompileOutcome> {
  let compiler: SiglumCompiler;
  try {
    engine ??= startEngine();
    compiler = await whileActive(engine);
  } catch (error) {
    stopEngine();
    throw error;
  }

  try {
    const result = await whileActive(compiler.compile(toDocument(source)));
    return result.success
      ? { pdf: result.pdf }
      : { problem: explainFailure(result.error, result.log ?? "", source) };
  } catch (error) {
    stopEngine();
    if (!navigator.onLine) throw error;
    return {
      problem: {
        message:
          "LaTeX got stuck on this document. Look for a command that uses itself.",
      },
    };
  }
}

/** Compiles one document at a time. Rejects if LaTeX itself can't be loaded. */
export function compileLatex(source: string) {
  const outcome = queue.then(async () => {
    const result = recent.get(source) ?? (await compileNow(source));
    recent.delete(source);
    recent.set(source, result);
    if (recent.size > MAX_RECENT) recent.delete(recent.keys().next().value!);
    return result;
  });
  queue = outcome.catch(() => {});
  return outcome;
}
