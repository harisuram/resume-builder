import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { SiteMobileMenu } from "@/components/site/SiteMobileMenu";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ctaPrimary } from "@/components/ui/cta";

const HEADER_LINKS = [
  { href: "/templates", label: "Templates" },
  { href: "/guides", label: "Guides" },
  { href: "/how-to-make-a-resume", label: "How to" },
  { href: "/private", label: "Private" },
] as const;

export function SiteHeader({ home = false }: { home?: boolean }) {
  return (
    <header className="sticky top-0 z-30 w-full border-b border-[var(--color-border)]/80 bg-[var(--color-paper)]/80 backdrop-blur-xl">
      <div className={`flex min-w-0 items-center justify-between py-3 sm:px-10 sm:py-3.5 ${home ? "gap-2 px-3" : "gap-3 px-4"}`}>
        <Logo
          href={home ? "" : "/"}
          hideNameOnMobile={!home}
          nameClassName={home ? "max-sm:text-[14px]" : ""}
        />
        <div className={`flex shrink-0 items-center sm:gap-5 ${home ? "gap-2" : "gap-3"}`}>
          <nav className="hidden items-center gap-5 text-[13.5px] font-medium md:flex" aria-label="Site">
            {HEADER_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-[var(--color-ink-soft)] transition-colors hover:text-[var(--color-ink)]"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <ThemeToggle />
          <Link href="/builder" className={ctaPrimary.sm} aria-label="Start building">
            {/* Not "Start": Lighthouse's SEO audit flags it as non-descriptive
                link text (the aria-label doesn't count there). */}
            <span className="sm:hidden" aria-hidden="true">
              Build
            </span>
            <span className="hidden sm:inline" aria-hidden="true">
              Start building
            </span>
          </Link>
          <SiteMobileMenu links={HEADER_LINKS} />
        </div>
      </div>
    </header>
  );
}
