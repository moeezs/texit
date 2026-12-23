The scripts in `public/tex` belong to the LaTeX engine and are copied from the release of `@siglum/engine`
(MIT licence) that the folder is named after. They run on our own pages, so
they are served from here and not from Siglum's CDN. When updating the
package, copy the matching files from
`https://packages.siglum.org/releases/<release>/` (`wasm/busytex.js` and
`xzwasm.js`), check them against that release's `runtime.json`, and change
`RELEASE` in `lib/tex/compiler.ts`.
