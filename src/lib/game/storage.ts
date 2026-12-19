import { EMPTY_PROGRESS, type Progress } from "./scoring";

export const STORAGE_KEY = "kowloon-minigolf-3d:progress:v1";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const memory: { value: string | null } = { value: null };
const memoryStorage: StorageLike = {
  getItem: () => memory.value,
  setItem: (_k: string, next: string) => {
    memory.value = next;
  },
};

function resolveStorage(): StorageLike {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  } catch {
    // Safari private mode / locked-down webviews throw on access.
  }
  return memoryStorage;
}

function sanitize(raw: unknown): Progress {
  if (!raw || typeof raw !== "object") return { ...EMPTY_PROGRESS, bestHole: {}, stars: {} };
  const r = raw as Record<string, unknown>;
  const bestHole: Record<number, number> = {};
  const stars: Record<number, number> = {};
  if (r.bestHole && typeof r.bestHole === "object") {
    for (const [k, v] of Object.entries(r.bestHole as Record<string, unknown>)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && id <= 9 && typeof v === "number" && v >= 1 && v < 999) bestHole[id] = Math.floor(v);
    }
  }
  if (r.stars && typeof r.stars === "object") {
    for (const [k, v] of Object.entries(r.stars as Record<string, unknown>)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && id <= 9 && typeof v === "number" && v >= 0 && v <= 3) stars[id] = Math.floor(v);
    }
  }
  const bestTotal = typeof r.bestTotal === "number" && r.bestTotal >= 9 && r.bestTotal < 999 ? Math.floor(r.bestTotal) : null;
  return { bestTotal, bestHole, stars, muted: r.muted === true };
}

export function readProgress(): Progress {
  try {
    const raw = resolveStorage().getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_PROGRESS, bestHole: {}, stars: {} };
    return sanitize(JSON.parse(raw));
  } catch {
    return { ...EMPTY_PROGRESS, bestHole: {}, stars: {} };
  }
}

export function writeProgress(p: Progress): void {
  try {
    resolveStorage().setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Quota / privacy failures are non-fatal — progress stays in memory for this session.
  }
}
