import type { ReactNode } from "react";
import { LogoMark } from "@/components/Logo";
import { IMPRINT_URL, REPOSITORY_URL } from "@/lib/site";

const quietLink = "inline-flex min-h-11 items-center text-soft transition-colors hover:text-text";

export function External({ href, className = "link", children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

export function SiteFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 sm:px-8">
      <header className="flex items-center justify-between gap-4 py-5 sm:py-7">
        <a href="/" className="flex min-h-11 items-center gap-3">
          <LogoMark />
          <span className="font-display text-lg font-semibold tracking-tight">bene-npm-scanner</span>
        </a>
        <nav aria-label="Main" className="flex items-center gap-6">
          <a href="/#how-it-works" className={`${quietLink} max-sm:hidden`}>How it works</a>
          <External href={REPOSITORY_URL} className={quietLink}>GitHub</External>
        </nav>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-24 flex flex-wrap items-center justify-between gap-x-10 gap-y-3 pb-10 text-sm text-soft">
        <p className="max-w-xl leading-relaxed">
          Advisories come from <External href="https://osv.dev">OSV.dev</External>, based on the{" "}
          <External href="https://github.com/github/advisory-database">GitHub Advisory Database</External> (CC BY 4.0) and{" "}
          <External href="https://github.com/ossf/malicious-packages">OpenSSF Malicious Packages</External> (Apache 2.0).
          This site is not affiliated with npm, GitHub or Google.
        </p>
        <nav aria-label="Legal" className="flex flex-wrap gap-x-6">
          <External href={IMPRINT_URL} className={quietLink}>Legal notice</External>
          <a href="/privacy" className={quietLink}>Privacy</a>
          <External href="https://benedikt-pkr.info" className={quietLink}>Benedikt Pankratz</External>
        </nav>
      </footer>
    </div>
  );
}
