import { packageKey } from "@/lib/packages";
import type { PackageResult } from "@/lib/types";
import { Advisory } from "./Advisory";
import { Chevron } from "./Chevron";
import { plural, SEVERITY } from "./severity";

export const cardId = (key: string) => `package-${key}`;

function Recommendation({ pkg }: { pkg: PackageResult }) {
  const { upgrade } = pkg;
  if (pkg.vulnerabilities.some((entry) => entry.malicious)) {
    return (
      <p className="rounded-2xl bg-critical/12 px-4 py-3 text-critical">
        This version contains malicious code. Remove it and treat every password, key and token on the affected machine as stolen.
        {upgrade && ` Version ${upgrade.version} ${upgrade.remaining === 0 ? "has no known advisories." : "is listed as a fix."}`}
      </p>
    );
  }
  if (!upgrade) return <p className="px-1 text-soft">There is no fixed version yet. Check whether you can replace this package.</p>;
  return (
    <p className="px-1 text-soft">
      {upgrade.remaining === 0
        ? <>Version <strong className="font-semibold text-mint">{upgrade.version}</strong> has no known advisories.</>
        : <>Version <strong className="font-semibold text-text">{upgrade.version}</strong> fixes part of this, {plural(upgrade.remaining, "advisory", "advisories")} would remain.</>}
      {upgrade.breaking && " It can contain breaking changes, so read the changelog first."}
    </p>
  );
}

export function PackageCard({ pkg, open, onToggle }: { pkg: PackageResult; open: boolean; onToggle: () => void }) {
  const key = packageKey(pkg);
  const level = SEVERITY[pkg.highestSeverity ?? "UNKNOWN"];
  const facts = [
    pkg.requested && `lowest version of ${pkg.requested}`,
    pkg.isDev && "development",
    pkg.direct === false && "nested",
  ].filter(Boolean);

  return (
    <li id={cardId(key)} className="panel scroll-mt-6 rounded-3xl">
      <h3 className="font-sans">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex w-full items-center gap-4 rounded-3xl px-4 py-4 text-left transition-colors hover:bg-mint/4 sm:px-5"
        >
          <span className={`size-3.5 shrink-0 rounded-[28%] ${level.fill}`} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2.5 font-mono">
              <span className="font-semibold break-all">{pkg.name}</span>
              <span className="text-sm text-soft">
                {pkg.version}
                {pkg.upgrade && <> <span aria-label="update to">→</span> <span className="text-mint">{pkg.upgrade.version}</span></>}
              </span>
            </span>
            <span className="mt-1 flex flex-wrap gap-x-3 text-sm text-soft">
              <span className={level.text}>{level.label}</span>
              <span>{plural(pkg.vulnerabilities.length, "advisory", "advisories")}</span>
              {facts.map((fact) => <span key={String(fact)}>{fact}</span>)}
            </span>
          </span>
          <Chevron open={open} />
        </button>
      </h3>
      {open && (
        <div className="arrive space-y-4 px-3 pb-3 sm:px-4 sm:pb-4">
          <Recommendation pkg={pkg} />
          {pkg.paths && (
            <p className="px-1 font-mono text-[0.8125rem] leading-relaxed break-words text-soft">
              {pkg.paths.map((path) => <span key={path} className="block">{path}</span>)}
            </p>
          )}
          <ul className="space-y-2">
            {pkg.vulnerabilities.map((entry) => <Advisory key={entry.id} entry={entry} />)}
          </ul>
        </div>
      )}
    </li>
  );
}
