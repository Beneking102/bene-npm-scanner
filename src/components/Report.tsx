import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { SEVERITIES } from "@/lib/advisory";
import { installCommands, packageKey } from "@/lib/packages";
import type { PackageResult, ScanReport, Severity, UncheckedReason } from "@/lib/types";
import { CopyCommand } from "./CopyCommand";
import { cardId, PackageCard } from "./PackageCard";
import { PackageMap } from "./PackageMap";
import { plural, SEVERITY } from "./severity";

const REASONS: Record<UncheckedReason, string> = {
  local: "local folder",
  remote: "from Git or a web address",
  "open-range": "no lowest version given",
  tag: "tag instead of a version",
  invalid: "no valid version",
};

const listNames = new Intl.ListFormat("en");
const rank = (pkg: PackageResult) => SEVERITIES.indexOf(pkg.highestSeverity ?? "UNKNOWN");

function Notes({ report }: { report: ScanReport }) {
  const ranges = report.packages.filter((pkg) => pkg.requested).length;
  if (ranges === 0 && report.unchecked.length === 0 && report.incompleteCount === 0) return null;
  return (
    <div className="space-y-3 rounded-3xl bg-medium/8 px-5 py-4 leading-relaxed text-soft">
      {ranges > 0 && (
        <p>
          <strong className="font-semibold text-medium">Estimate for {plural(ranges, "package")}.</strong> A package.json only names version
          ranges, so the lowest allowed version was checked. Nested packages are missing completely. Your package-lock.json gives the exact result.
        </p>
      )}
      {report.incompleteCount > 0 && (
        <p>
          <strong className="font-semibold text-medium">{plural(report.incompleteCount, "advisory", "advisories")} without details.</strong>{" "}
          OSV.dev did not send the text. The finding still counts, a new scan usually helps.
        </p>
      )}
      {report.unchecked.length > 0 && (
        <details>
          <summary className="py-2.5">
            <strong className="font-semibold text-medium">{plural(report.unchecked.length, "entry", "entries")} not checked.</strong> Show the list
          </summary>
          <ul className="mt-3 space-y-1.5">
            {report.unchecked.map((entry) => (
              <li key={`${entry.name}@${entry.spec}`} className="flex flex-wrap gap-x-3">
                <span className="font-mono text-sm break-all text-text">{entry.name} {entry.spec}</span>
                <span className="text-sm">{REASONS[entry.reason]}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Fixes({ affected }: { affected: PackageResult[] }) {
  const commands = installCommands(affected);
  const breaking = affected.filter((pkg) => pkg.direct && pkg.upgrade?.breaking);
  const nested = affected.filter((pkg) => !pkg.direct).length;
  if (commands.length === 0 && nested === 0) return null;
  return (
    <section aria-labelledby="fixes" className="space-y-4">
      <h2 id="fixes" className="text-2xl font-semibold tracking-tight">How to fix it</h2>
      {commands.length > 0 && (
        <>
          <p className="max-w-2xl leading-relaxed text-soft">
            These versions were checked as well.
            {breaking.length > 0 && ` Breaking changes are possible in ${listNames.format(breaking.map((pkg) => pkg.name))}, so read the changelog and test before you deploy.`}
          </p>
          {commands.map((command) => <CopyCommand key={command} command={command} />)}
        </>
      )}
      {nested > 0 && (
        <>
          <p className="max-w-2xl leading-relaxed text-soft">
            {plural(nested, "affected package is", "affected packages are")} not listed as yours, other packages brought {nested === 1 ? "it" : "them"} along.
            npm can update those as far as their parents allow it.
          </p>
          <CopyCommand command="npm audit fix" />
        </>
      )}
    </section>
  );
}

export function Report({ report, onReset }: { report: ScanReport; onReset: () => void }) {
  const affected = useMemo(
    () =>
      report.packages
        .filter((pkg) => pkg.vulnerabilities.length > 0)
        .sort((a, b) => rank(a) - rank(b) || Number(b.direct ?? false) - Number(a.direct ?? false) || b.vulnerabilities.length - a.vulnerabilities.length),
    [report],
  );
  const clean = useMemo(() => report.packages.filter((pkg) => pkg.vulnerabilities.length === 0), [report]);
  const total = affected.reduce((sum, pkg) => sum + pkg.vulnerabilities.length, 0);

  const [level, setLevel] = useState<Severity | null>(null);
  const [hideDev, setHideDev] = useState(false);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(() => new Set(affected.slice(0, 1).map(packageKey)));
  const [target, setTarget] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (target) document.getElementById(cardId(target))?.scrollIntoView({ block: "start" });
  }, [target]);

  const visible = affected.filter(
    (pkg) =>
      (!level || pkg.vulnerabilities.some((entry) => entry.severity === level)) &&
      (!hideDev || !pkg.isDev) &&
      pkg.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  function showPackage(key: string) {
    setLevel(null);
    setHideDev(false);
    setSearch("");
    setOpen((current) => new Set(current).add(key));
    setTarget(key);
  }

  const headline =
    report.totalPackages === 0 ? "No package could be checked"
    : affected.length === 0 ? "No known vulnerabilities"
    : `${affected.length} of ${plural(report.totalPackages, "package")} affected`;

  return (
    <div className="space-y-10">
      <div className="space-y-7">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div>
            <h1 ref={heading} tabIndex={-1} className="text-4xl font-semibold tracking-tight outline-none sm:text-5xl">{headline}</h1>
            <p className="mt-3 text-lg text-soft">
              {affected.length > 0 && `${plural(total, "advisory", "advisories")}. `}
              {affected.length === 0 && report.totalPackages > 0 && `${plural(report.totalPackages, "package")} checked. `}
              {new Date(report.scannedAt).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}
            </p>
          </div>
          <button type="button" onClick={onReset} className="action action-quiet">New scan</button>
        </div>

        {affected.length > 0 && (
          <div>
            <div className="flex h-3 gap-1 overflow-hidden rounded-full" aria-hidden="true">
              {SEVERITIES.map((name) => {
                const count = report.counts[name.toLowerCase() as Lowercase<Severity>];
                return count > 0 && (
                  <span
                    key={name}
                    className={`min-w-2 grow-(--share) rounded-full transition-opacity duration-300 ${SEVERITY[name].fill} ${level && level !== name ? "opacity-25" : ""}`}
                    style={{ "--share": count } as CSSProperties}
                  />
                );
              })}
            </div>
            <div role="group" aria-label="Filter by severity" className="mt-4 flex flex-wrap gap-2">
              {SEVERITIES.map((name) => {
                const count = report.counts[name.toLowerCase() as Lowercase<Severity>];
                const { label, text, tint } = SEVERITY[name];
                return count > 0 && (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={level === name}
                    onClick={() => setLevel(level === name ? null : name)}
                    className={`min-h-11 rounded-xl px-4 font-medium transition-colors ${text} ${level === name ? `${tint} ring-2 ring-current` : `${tint} hover:brightness-125`}`}
                  >
                    {count} {label.toLowerCase()}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {report.totalPackages > 0 && (
          <PackageMap
            packages={report.packages}
            label={`Map of ${plural(report.totalPackages, "package")}, ${affected.length} of them affected`}
            onSelect={showPackage}
          />
        )}
      </div>

      <Notes report={report} />
      <Fixes affected={affected} />

      {affected.length > 0 && (
        <section aria-labelledby="affected" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
            <h2 id="affected" className="text-2xl font-semibold tracking-tight">Affected packages</h2>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 max-sm:w-full">
              {affected.some((pkg) => pkg.isDev) && (
                <label className="flex min-h-11 items-center gap-2.5 text-soft">
                  <input type="checkbox" checked={hideDev} onChange={(event) => setHideDev(event.target.checked)} className="size-5 accent-mint" />
                  Hide development packages
                </label>
              )}
              {affected.length > 5 && (
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by name"
                  aria-label="Search affected packages by name"
                  className="min-h-11 rounded-xl bg-raised px-4 placeholder:text-soft max-sm:w-full"
                />
              )}
            </div>
          </div>
          <p role="status" className={visible.length === affected.length ? "sr-only" : "text-soft"}>
            {visible.length === 0 ? "No package matches this selection." : `${visible.length} of ${affected.length} shown.`}
          </p>
          <ul className="space-y-3">
            {visible.map((pkg) => {
              const key = packageKey(pkg);
              return (
                <PackageCard
                  key={key}
                  pkg={pkg}
                  open={open.has(key)}
                  onToggle={() => {
                    setTarget(null);
                    setOpen((current) => {
                      const next = new Set(current);
                      if (!next.delete(key)) next.add(key);
                      return next;
                    });
                  }}
                />
              );
            })}
          </ul>
        </section>
      )}

      {clean.length > 0 && (
        <details className="group rounded-3xl bg-surface/70 px-5 py-1">
          <summary className="min-h-11 py-3 font-medium">{plural(clean.length, "package")} without known advisories</summary>
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5 pb-5 font-mono text-[0.8125rem] text-soft">
            {clean.map((pkg) => <li key={packageKey(pkg)} className="break-all">{packageKey(pkg)}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
