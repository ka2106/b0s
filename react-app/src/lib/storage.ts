import { CONFIG } from "./config";
import type {
  Density,
  FilterKey,
  Filters,
  RawRow,
  SheetData,
  SortRule,
  TableView,
} from "../types/b0s";

export interface PersistedState {
  showBVS: boolean;
  /** Устаревший флаг: оставлен для чтения старых сохранений. */
  compact?: boolean;
  density?: Density;
  sorts?: SortRule[];
  columns: string[];
  visible: string[];
  filters: Record<string, string[] | null>;
  seen: Record<string, string[]>;
  selectedYear: number;
}

export interface SavedView {
  id: string;
  name: string;
  view: TableView;
}

export interface CachedSheet extends SheetData {
  ts: number;
}

export function loadPersistedState(): Partial<PersistedState> | null {
  try {
    const saved = localStorage.getItem(CONFIG.stateKey);
    if (!saved) return null;
    return JSON.parse(saved) as Partial<PersistedState>;
  } catch {
    try {
      localStorage.removeItem(CONFIG.stateKey);
    } catch {
      /* localStorage недоступен */
    }
    return null;
  }
}

export function persistState(state: PersistedState): void {
  try {
    localStorage.setItem(CONFIG.stateKey, JSON.stringify(state));
  } catch {
    /* превышена квота — работаем без сохранения */
  }
}

export function readCache(ignoreTtl = false): CachedSheet | null {
  try {
    const raw = sessionStorage.getItem(CONFIG.cacheKey);
    if (!raw) return null;
    const cached = JSON.parse(raw) as CachedSheet;
    if (!cached || !Array.isArray(cached.rows) || !Array.isArray(cached.headers))
      return null;
    if (!ignoreTtl && Date.now() - cached.ts > CONFIG.cacheTtlMs) return null;
    return cached;
  } catch {
    return null;
  }
}

export function writeCache(payload: SheetData): void {
  try {
    sessionStorage.setItem(
      CONFIG.cacheKey,
      JSON.stringify({ ts: Date.now(), ...payload }),
    );
  } catch {
    /* превышена квота — просто работаем без кэша */
  }
}

export function clearCache(): void {
  try {
    sessionStorage.removeItem(CONFIG.cacheKey);
  } catch {
    /* ignore */
  }
}

export function readSnapshot(): CachedSheet | null {
  try {
    const raw = localStorage.getItem(CONFIG.snapshotKey);
    if (!raw) return null;
    const snapshot = JSON.parse(raw) as CachedSheet;
    if (!snapshot || !Array.isArray(snapshot.headers) || !snapshot.headers.length)
      return null;
    if (!Array.isArray(snapshot.rows) || !snapshot.rows.length) return null;
    return snapshot;
  } catch {
    return null;
  }
}

export function writeSnapshot(headers: string[], rows: RawRow[]): void {
  if (!Array.isArray(rows) || !rows.length) return;
  try {
    localStorage.setItem(
      CONFIG.snapshotKey,
      JSON.stringify({ ts: Date.now(), headers, rows }),
    );
  } catch {
    /* квота localStorage — работаем без офлайн-копии */
  }
}

export function serializeFilters(filters: Filters): Record<string, string[] | null> {
  const result: Record<string, string[] | null> = {};
  for (const key of Object.keys(filters) as FilterKey[]) {
    result[key] = filters[key] ? [...filters[key]!] : null;
  }
  return result;
}

export function deserializeFilters(
  raw: Record<string, string[] | null> | undefined,
): Filters {
  const filters: Filters = {
    fo: null,
    obj: null,
    category: null,
    status: null,
    year: null,
  };
  if (!raw) return filters;
  for (const key of Object.keys(filters) as FilterKey[]) {
    const value = raw[key];
    filters[key] = Array.isArray(value) ? new Set(value) : null;
  }
  return filters;
}

export function loadViews(): SavedView[] {
  try {
    const raw = localStorage.getItem(CONFIG.viewsKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedView[];
    return Array.isArray(parsed)
      ? parsed.filter(
          (item) =>
            item && typeof item.name === "string" && item.view && item.id,
        )
      : [];
  } catch {
    return [];
  }
}

export function persistViews(views: SavedView[]): void {
  try {
    localStorage.setItem(CONFIG.viewsKey, JSON.stringify(views));
  } catch {
    /* квота localStorage — работаем без сохранения выборок */
  }
}
