import { APP_NAME } from "@/lib/constants";
import Link from "next/link";
import ThemeToggle from "@/components/theme-toggle";
import AccountButton from "@/components/account-button";
import { BrandLogo } from "@/components/brand-logo";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="bg-surface border-b border-line sticky top-0 z-40" data-site-chrome="">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <Link href="/" aria-label={`${APP_NAME}, inicio`} className="min-h-11 flex items-center">
            <BrandLogo size={30} />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <AccountButton />
          </div>
        </div>
      </header>

      <div className="bg-bg text-ink min-h-[calc(100dvh-3.5rem)]">
        <main className="max-w-5xl mx-auto px-4 py-6">{children}</main>
      </div>

      <footer className="border-t border-line bg-surface" data-testid="pie" data-site-chrome="">
        <nav aria-label="Legales" className="max-w-5xl mx-auto flex flex-wrap items-center gap-x-4 px-4 py-3 text-sm text-ink-muted">
          <span>© {APP_NAME}</span>
          <Link href="/terminos" className="inline-flex min-h-11 items-center font-semibold text-ink hover:underline">Términos y condiciones</Link>
          <Link href="/privacidad" className="inline-flex min-h-11 items-center font-semibold text-ink hover:underline">Política de privacidad</Link>
        </nav>
      </footer>
    </>
  );
}
