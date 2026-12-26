<p align="center">
  <img src=".github/readme/banner.webp" alt="Type LaTeX. Watch the page appear. Scraps of LaTeX source on the left, the typeset maths on the right, and a problem set marked 10/10 in red pen between them." width="100%">
</p>

<p align="center">
  A LaTeX editor for problem sets, proofs and notes.<br>
  It runs in your browser, with nothing to install and no compile button.
</p>

<p align="center">
  <a href="https://texit.moeezs.com"><img src=".github/readme/start.png" alt="Start a document" height="58"></a>
</p>

<p align="center">
  <a href="#good-for-homework">What works</a> ·
  <a href="#where-your-work-goes">Privacy</a> ·
  <a href="#run-it-yourself">Run it yourself</a> ·
  <a href="#put-it-online">Put it online</a>
</p>

<br>

## Type it

Write on the left and the page updates on the right. Your work saves as you go, and the PDF you download is the page you see.

<img src=".github/readme/type.webp" alt="The editor, with the LaTeX for a proof on the left and the typeset page on the right, ticked in red pen." width="100%">

<br>

## Forgot the syntax? Ask

Say what you want in words, or send a photo of your handwritten work. The assistant writes the LaTeX and shows it on your page, and nothing changes until you keep it.

<img src=".github/readme/ask.webp" alt="The assistant adding a truth table for p implies q. The page shows how the change looks, and Keep is circled in red pen." width="100%">

<br>

## Get your mistakes marked

When something breaks, TeXit tells you the line and what's wrong in plain words. If you only forgot a package, one click adds it. The last page that worked stays up while you fix it.

<img src=".github/readme/fix.webp" alt="A message saying that line 9 uses mathbb, which needs the amssymb package. The Add package button is circled in red pen." width="100%">

<br>

## Good for homework

It isn't ready for your thesis yet.

| Works well                                | Doesn't work yet                     |
| ----------------------------------------- | ------------------------------------ |
| Problem sets, proofs, notes and résumés   | Image files in a document            |
| TikZ drawings and your own commands       | Bibliography files                   |
| The usual packages, from TeX Live 2026    | Documents split over several files   |
| Anything written for pdfLaTeX             | XeLaTeX and LuaLaTeX                 |

## Where your work goes

Your pages are made by real pdfLaTeX, running in your browser. The rest needs a server.

|                      | Where it happens                       | What is sent                                       |
| -------------------- | -------------------------------------- | -------------------------------------------------- |
| **Making the page**  | Your browser                           | Nothing you write. It downloads LaTeX and packages |
| **Saving**           | Cloudflare                             | Your documents, chats and attachments              |
| **The assistant**    | [Groq](https://groq.com), when you ask | Your message, recent chat, attachments and document|
| **Signing in**       | Google                                 | TeXit gets your name, email and picture            |

<details>
<summary><b>Good to know</b></summary>
<br>

- **The first page takes longer,** while your browser downloads LaTeX.
- **The assistant** answers 10 requests a month for each person.
- **You can attach** up to 3 files to a message: PNG, JPEG, WebP, PDF or text, up to 4 MB each. Each page of a PDF counts as one.
- **On a long document,** the assistant may only see part of it, so select the bit you mean.
- **To download the PDF,** you can also press <kbd>⌘</kbd> <kbd>P</kbd> or <kbd>Ctrl</kbd> <kbd>P</kbd>.

</details>

## Run it yourself

You need [Node.js](https://nodejs.org), [pnpm](https://pnpm.io/installation), a free [Groq key](https://console.groq.com/keys) and a [Google OAuth client](https://console.cloud.google.com/apis/credentials).

```bash
git clone https://github.com/moeezs/texit.git
cd texit
pnpm install
cp .dev.vars.example .dev.vars
```

1. **Fill in `.dev.vars`.** Don't put secrets in `.env` files, because the build packs those into the deployed Worker.
2. **Let Google send people back.** Add `http://localhost:5173/api/auth/callback/google` to your OAuth client as a redirect URI.
3. **Start it,** then open [localhost:5173](http://localhost:5173).

```bash
pnpm run db:migrate
pnpm run dev
```

| Command                | What it does                                           |
| ---------------------- | ------------------------------------------------------ |
| `pnpm test`            | Runs the tests                                         |
| `pnpm run lint`        | Checks the code                                        |
| `pnpm run preview`     | Runs the production build in the Workers runtime       |
| `pnpm run db:generate` | Writes a migration after you change `lib/db/schema.ts` |
| `pnpm run db:migrate`  | Applies migrations to your local database              |

## Put it online

TeXit runs on Cloudflare Workers. The database id and site address are set in the Cloudflare dashboard, not in this repo.

<details>
<summary><b>Deploying to Cloudflare</b></summary>
<br>

1. **Make the storage.** Create a D1 database named `texit` and an R2 bucket named `texit-assets`. Run `migrations/0000_init.sql` on the database.
2. **Connect the repo.** Under **Workers & Pages**, create an application from your GitHub repo, named `texit`:
   - Build command: `pnpm run build:cloudflare`
   - Deploy command: `pnpm exec opennextjs-cloudflare deploy`
   - Build variable: `D1_DATABASE_ID`
3. **Add the secrets.** In the Worker's **Settings > Variables and Secrets**, add `BETTER_AUTH_URL` (the site address, such as `https://example.com`), `BETTER_AUTH_SECRET` (a new value, not the local one), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GROQ_API`.
4. **Add your domain.** Set it under **Settings > Domains & Routes**, and add `https://<your address>/api/auth/callback/google` to the Google OAuth client.

Every push to `main` then deploys automatically.

</details>

<details>
<summary><b>How it's made</b></summary>
<br>

| Part         | Built with                                                                                                  |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| App          | [Next.js](https://nextjs.org), React 19 and TypeScript, on Cloudflare Workers through OpenNext              |
| Look         | Tailwind CSS 4, Radix UI and Computer Modern, LaTeX's own typeface                                          |
| Editor       | [CodeMirror 6](https://codemirror.net)                                                                      |
| Pages        | pdfLaTeX in WebAssembly through [Siglum](https://github.com/SiglumProject/siglum), drawn with PDF.js        |
| Assistant    | GPT-OSS for text and Qwen for images, on Groq                                                               |
| Storage      | Cloudflare D1 with Drizzle, and R2 for attachments                                                          |
| Signing in   | Better Auth with Google                                                                                     |

- `app` has the pages and the API routes, and `components` has the editor, the page view and the landing page.
- `lib/tex` compiles documents and explains errors, and `lib/assistant` reads the document and applies the AI's changes.
- `migrations` has the database, and `wrangler.jsonc` has the Cloudflare setup.

</details>
