import type { Metadata } from "next";
import { Geist, Geist_Mono, Reenie_Beanie } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The red pen's handwriting.
const reenie = Reenie_Beanie({
  variable: "--font-reenie",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TeXit: a LaTeX editor in your browser",
  description:
    "Type LaTeX and watch the page appear. An editor for problem sets, proofs and notes, with an assistant for the syntax you forgot.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${reenie.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col grain bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
