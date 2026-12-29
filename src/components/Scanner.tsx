import { useEffect, useRef, useState, type ReactNode } from "react";
import { readText } from "@/lib/manifest";
import { scan } from "@/lib/scan";
import type { Manifest, ScanReport } from "@/lib/types";
import { CellField } from "./CellField";
import { InputPanel } from "./InputPanel";
import { PackageMap } from "./PackageMap";
import { Report } from "./Report";
import { plural } from "./severity";

type View = { name: "input" } | { name: "scanning"; manifest: Manifest } | { name: "report"; report: ScanReport };

/** The start view with its introduction, the running scan and the report share one place on the page. */
export function Scanner({ intro }: { intro: ReactNode }) {
  const [view, setView] = useState<View>({ name: "input" });
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  async function start(content: string) {
    // Kept until the scan succeeds, so a failed one can simply be repeated.
    setText(content);
    const manifest = readText(content);
    if (!manifest.ok) return setError(manifest.error);

    setError(null);
    window.scrollTo({ top: 0, behavior: "instant" });
    setView({ name: "scanning", manifest: manifest.data });
    const controller = new AbortController();
    running.current = controller;
    try {
      const report = await scan(manifest.data, controller.signal);
      setView({ name: "report", report });
    } catch {
      if (controller.signal.aborted) return;
      setError("The OSV.dev database could not be reached, so nothing was checked. Please check your connection and try again.");
      setView({ name: "input" });
    }
  }

  function reset() {
    running.current?.abort();
    setText("");
    setView({ name: "input" });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  if (view.name === "report") {
    return <div className="arrive pt-8 sm:pt-12"><Report report={view.report} onReset={reset} /></div>;
  }

  if (view.name === "scanning") {
    const { packages } = view.manifest;
    return (
      <div className="min-h-[60vh] space-y-8 pt-8 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h1 role="status" className="text-4xl font-semibold tracking-tight sm:text-5xl">Checking {plural(packages.length, "package")}</h1>
          <button type="button" onClick={reset} className="action action-quiet">Cancel</button>
        </div>
        <PackageMap packages={packages} label="Scan in progress" />
      </div>
    );
  }

  return (
    <div className="relative isolate">
      <CellField className="cell-field" />
      <div className="grid items-center gap-x-14 gap-y-10 pt-8 pb-12 sm:pt-14 lg:grid-cols-[1fr_1.12fr] lg:pt-20 lg:pb-20">
        {intro}
        <InputPanel text={text} error={error} onText={setText} onScan={start} onError={setError} />
      </div>
    </div>
  );
}
