# ✍️ TeXit

<div align="center">
  A modern, AI-powered LaTeX editing and sharing platform. Supercharged with Groq, Cloudflare, and Next.js.
  
  <br />
  <br />

[![Next.js](https://img.shields.io/badge/Next.js-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![Cloudflare](https://img.shields.io/badge/Cloudflare-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Groq](https://img.shields.io/badge/Groq-F55036?style=for-the-badge)](https://groq.com/)
[![CodeMirror](https://img.shields.io/badge/CodeMirror-D52228?style=for-the-badge&logo=codemirror&logoColor=white)](https://codemirror.net/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

</div>

---

## ✨ Features

- **📝 Real-time LaTeX Editing:** Top-tier editor experience powered by CodeMirror.
- **👁️ Live Rendering:** Your document compiled by real pdfLaTeX (TeX Live 2026), running in the browser with [Siglum](https://github.com/SiglumProject/siglum).
- **🤖 AI-Powered Writing:** Fast open models on Groq help draft, format, and debug LaTeX code.
- **🔒 Secure Authentication:** Google sign-in, powered by Better Auth.
- **📂 Cloud Storage:** Save, manage, and share your `tex` projects in Cloudflare D1 and R2.
- **📄 PDF Export:** Download exactly the pages you see.
- **🎨 Modern UI/UX:** Built with Tailwind CSS, Radix UI, and customized Shadcn components for a beautiful, responsive interface.

## 🚀 Tech Stack

- **Frontend:** Next.js (App Router), React 19, Tailwind CSS, Radix UI
- **Backend:** Next.js Route Handlers on Cloudflare Workers (via OpenNext), D1 with Drizzle, R2, Better Auth
- **AI Integrations:** Groq API (GPT-OSS for text, Qwen for images)
- **Editor & Rendering:** CodeMirror 6, Siglum (pdfLaTeX in WebAssembly), PDF.js, and KaTeX for thumbnails and chat snippets

## 🛠️ Getting Started

### Prerequisites

Ensure you have [Node.js](https://nodejs.org/) installed along with your preferred package manager (`npm`, `yarn`, `pnpm`, or `bun`).

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/moeezs/texit.git
   cd texit
   ```

2. Install dependencies:

   ```bash
   npm install
   # or
   pnpm install
   ```

3. Copy `.dev.vars.example` to `.dev.vars` and fill in the values. Don't put secrets in `.env` files: the build packs those into the deployed Worker.

   In your Google OAuth client, add this redirect URI: `http://localhost:5173/api/auth/callback/google`

4. Create the local database:

   ```bash
   npm run db:migrate
   ```

5. Start the app and open [http://localhost:5173](http://localhost:5173):

   ```bash
   npm run dev
   ```

   `npm run preview` runs the production build in the Workers runtime instead.

### Deploying to Cloudflare

The database id and site address are set in the Cloudflare dashboard, not in this repo.

1. Create a D1 database named `texit` and an R2 bucket named `texit-assets`. Run `migrations/0000_init.sql` on the database.
2. Under **Workers & Pages**, create an application from this GitHub repo, named `texit`:
   - Build command: `npm run build:cloudflare`
   - Deploy command: `npx opennextjs-cloudflare deploy`
   - Build variable: `D1_DATABASE_ID`
3. In the Worker's **Settings → Variables and Secrets**, add these as secrets: `BETTER_AUTH_URL` (the site address, such as `https://example.com`), `BETTER_AUTH_SECRET` (a new value, not the local one), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GROQ_API`.
4. Add the custom domain under **Settings → Domains & Routes**, and add `https://<your address>/api/auth/callback/google` to the Google OAuth client.

Every push to `main` then deploys automatically.

### Changing the database

Edit `lib/db/schema.ts`, then run `npm run db:generate` and `npm run db:migrate`.

## 📁 Project Structure

```bash
├── app/                  # Next.js App Router (Pages & API routes)
│   ├── api/              # Backend route handlers (projects, messages, profile)
│   ├── dashboard/        # User dashboard
│   ├── editor/           # LaTeX editor workspace
│   └── login/signup/     # Authentication pages
├── components/           # Reusable React components
│   ├── ui/               # Base UI components (Radix/Shadcn)
│   ├── code-editor.tsx   # CodeMirror integration
│   └── latex-renderer.tsx# KaTeX preview
├── lib/                  # Auth, database schema, AI and helpers
├── migrations/           # D1 database migrations
├── public/               # Static assets
└── wrangler.jsonc        # Cloudflare configuration
```

## 🤝 Contributing

Contributions are what make the open-source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📜 License

Distributed under the MIT License. See `LICENSE` for more information.
