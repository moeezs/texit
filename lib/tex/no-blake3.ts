// The engine can use BLAKE3 for its cache keys, but the package's browser
// build is broken. Failing to load makes it use its own hash instead.
throw new Error("BLAKE3 is turned off");

export {};
