import type { CSSProperties } from "react";
import { packageKey } from "@/lib/packages";
import type { ManifestPackage, PackageResult } from "@/lib/types";
import { SEVERITY } from "./severity";

type Cell = ManifestPackage | PackageResult;

/** One cell per package, in the order of the file. */
export function PackageMap({ packages, label, onSelect }: {
  packages: Cell[];
  label: string;
  onSelect?: (key: string) => void;
}) {
  const [cell, gap] = packages.length > 700 ? [8, 3] : packages.length > 150 ? [12, 4] : [18, 6];

  return (
    <div
      role="img"
      aria-label={label}
      className="package-map max-h-96 overflow-x-hidden overflow-y-auto p-1"
      style={{ "--cell": `${cell}px`, "--cell-gap": `${gap}px` } as CSSProperties}
      onClick={(event) => {
        const key = (event.target as HTMLElement).dataset.key;
        if (key) onSelect?.(key);
      }}
    >
      {packages.map((pkg, index) => {
        const key = packageKey(pkg);
        const checked = "vulnerabilities" in pkg;
        const severity = checked ? pkg.highestSeverity : null;
        return (
          <span
            key={key}
            data-key={severity ? key : undefined}
            title={severity ? `${key}: ${SEVERITY[severity].label.toLowerCase()}` : key}
            className={`cell ${severity ? `cell-hit ${SEVERITY[severity].fill}` : checked ? "" : "cell-waiting"}`}
            style={{ "--i": index % 400 } as CSSProperties}
          />
        );
      })}
    </div>
  );
}
