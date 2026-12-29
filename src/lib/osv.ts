// Client for https://google.github.io/osv.dev/api/, which allows requests from any website.

import type { OsvRecord } from "./advisory.ts";

const API = "https://api.osv.dev/v1";
const BATCH_SIZE = 1000; // more is rejected by OSV
const MAX_PAGES = 10;
const PARALLEL_DETAILS = 40;
const TIMEOUT_MS = 12_000;
const ATTEMPTS = 3;

export interface Coordinate {
  name: string;
  version: string;
}

export interface AdvisoryRef {
  id: string;
  modified?: string;
}

interface BatchQuery {
  package: { name: string; ecosystem: "npm" };
  version: string;
  page_token?: string;
}

interface BatchResponse {
  results?: Array<{ vulns?: AdvisoryRef[]; next_page_token?: string }>;
}

/** Records are cached under id and change date, so an updated advisory is loaded again. */
const cache = new Map<string, OsvRecord>();

async function requestJson<T>(path: string, signal?: AbortSignal, body?: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    let failure: string;
    let canRetry = true;
    try {
      const timeout = AbortSignal.timeout(TIMEOUT_MS);
      // No extra headers: they would double the number of requests, because browsers ask for permission first.
      const response = await fetch(`${API}${path}`, {
        ...(body ? { method: "POST", body } : {}),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        credentials: "omit",
      });
      if (response.ok) return (await response.json()) as T;
      failure = `status ${response.status}`;
      canRetry = response.status >= 500 || response.status === 429;
    } catch (error) {
      signal?.throwIfAborted();
      failure = error instanceof Error ? error.name : "network error";
    }
    if (!canRetry || attempt === ATTEMPTS) throw new Error(`OSV ${path.split("/")[1]}: ${failure}`);
    await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
  }
}

/** Advisory ids per package, in the order of the input. Throws if any part of the answer is missing. */
export async function findAdvisories(coordinates: Coordinate[], signal?: AbortSignal): Promise<AdvisoryRef[][]> {
  const found = coordinates.map(() => new Map<string, AdvisoryRef>());
  let open = coordinates.map(({ name, version }, index) => ({
    index,
    query: { package: { name, ecosystem: "npm" }, version } as BatchQuery,
  }));

  for (let page = 0; open.length > 0; page++) {
    if (page === MAX_PAGES) throw new Error("OSV querybatch: too many pages");
    const batches = Array.from({ length: Math.ceil(open.length / BATCH_SIZE) }, (_, i) =>
      open.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE),
    );
    const following = await Promise.all(
      batches.map(async (batch) => {
        const body = JSON.stringify({ queries: batch.map(({ query }) => query) });
        const { results = [] } = await requestJson<BatchResponse>("/querybatch", signal, body);
        if (results.length !== batch.length) throw new Error("OSV querybatch: incomplete answer");
        return batch.flatMap(({ index, query }, position) => {
          const result = results[position]!;
          for (const ref of result.vulns ?? []) found[index]!.set(ref.id, ref);
          return result.next_page_token ? [{ index, query: { ...query, page_token: result.next_page_token } }] : [];
        });
      }),
    );
    open = following.flat();
  }
  return found.map((refs) => [...refs.values()]);
}

/** Loads the full records. An id maps to null if its record could not be loaded. */
export async function loadRecords(refs: AdvisoryRef[], signal?: AbortSignal): Promise<Map<string, OsvRecord | null>> {
  const records = new Map<string, OsvRecord | null>();
  const queue = [...new Map(refs.map((ref) => [ref.id, ref])).values()];

  async function worker(): Promise<void> {
    for (let ref = queue.pop(); ref; ref = queue.pop()) {
      const key = `${ref.id}@${ref.modified ?? ""}`;
      let record = cache.get(key) ?? null;
      if (!record) {
        record = await requestJson<OsvRecord>(`/vulns/${encodeURIComponent(ref.id)}`, signal).catch(() => null);
        if (record) cache.set(key, record);
      }
      records.set(ref.id, record);
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL_DETAILS, queue.length) }, worker));
  signal?.throwIfAborted();
  return records;
}
