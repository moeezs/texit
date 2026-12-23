import Link from "next/link";
import { Logo } from "@/components/logo";

/** The bar at the top of every page except the editor. */
export function AppHeader({
  home,
  children,
}: {
  home: "/" | "/dashboard";
  children?: React.ReactNode;
}) {
  return (
    <header className="relative z-10 border-b border-border">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href={home} className="flex items-center gap-2.5">
          <Logo className="size-8" />
          <span className="font-tex text-2xl leading-none">TeXit</span>
        </Link>
        <div className="-mr-3 flex items-center gap-1">{children}</div>
      </div>
    </header>
  );
}
