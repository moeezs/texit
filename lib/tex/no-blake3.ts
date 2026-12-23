// blake3-wasm's browser build is broken. When it throws, the engine falls back
// to its own hash.
throw new Error("BLAKE3 is turned off");

export {};
