import type { ColumnDef, Density, FilterKey } from "../types/b0s";

export const MAP_KEY_STORAGE = "bos_maps_key";
// Публичный ключ из репозитория b0s (ограничен по HTTP Referer:
// ka2106.github.io, paragulgov.ru, localhost, 127.0.0.1).
const MAPS_KEY_FALLBACK = "6011d60b-d078-4eaf-ba39-01807acac16d";

function resolveMapsKey(): string {
  const params = new URLSearchParams(window.location.search);
  const queryKey = (params.get("mapsKey") || params.get("key") || "").trim();
  if (queryKey) {
    try {
      localStorage.setItem(MAP_KEY_STORAGE, queryKey);
    } catch {
      /* localStorage недоступен */
    }
    try {
      const clean = new URL(window.location.href);
      clean.searchParams.delete("mapsKey");
      clean.searchParams.delete("key");
      window.history.replaceState({}, "", clean);
    } catch {
      /* history недоступен */
    }
    return queryKey;
  }
  return MAPS_KEY_FALLBACK || localStorage.getItem(MAP_KEY_STORAGE) || "";
}

export const CONFIG = {
  sheetId: "1mDdg8Z1KpH8iDbf9PMnqnEA0dp_FZY1T1ab0RpY0etM",
  sheetName: "data",
  mapsApiKey: resolveMapsKey(),
  mapsDailyLimit: 100,
  stateKey: "bos_analytics_state",
  viewsKey: "bos_react_views",
  layoutKey: "bos_react_table_layout",
  cacheKey: "bos_analytics_cache",
  snapshotKey: "bos_analytics_snapshot",
  cacheTtlMs: 10 * 60 * 1000,
  autoRefreshMs: 5 * 60 * 1000,
  sheetTimeoutMs: 20000,
};

export const FILTER_KEYS: FilterKey[] = [
  "fo",
  "obj",
  "category",
  "status",
  "year",
];

export const FILTER_LABELS: Record<FilterKey, string> = {
  fo: "ФО",
  obj: "Объект",
  category: "Категория",
  status: "Статус",
  year: "Год РВ",
};

export const COLUMN_DEFS: ColumnDef[] = [
  { key: "obj", label: "Объект / Этап", className: "text-left", width: 34, w: 240 },
  { key: "category", label: "Категория", className: "text-left", width: 20, w: 150 },
  { key: "status", label: "Статус", className: "text-center", width: 16, w: 110 },
  { key: "areaBuild", label: "Стройка", className: "text-right", numeric: true, bold: true, width: 16, w: 105 },
  { key: "areaMezzanine", label: "Мезонин", className: "text-right", numeric: true, width: 16, w: 105 },
  { key: "areaOper", label: "Оперзона", className: "text-right", numeric: true, width: 16, w: 105 },
  { key: "areaFreeze", label: "Заморозка", className: "text-right", numeric: true, bold: true, width: 16, w: 105 },
  { key: "rvText", label: "РВ (Дата)", className: "text-center", width: 18, w: 120 },
  { key: "source", label: "Источник данных", className: "text-left", width: 24, w: 210 },
  { key: "damage", label: "Повреждения", className: "text-left", width: 22, w: 220 },
];

export const DEFAULT_DENSITY: Density = "compact";
export const DENSITIES: { id: Density; label: string; title: string }[] = [
  { id: "compact", label: "Плотно", title: "Максимум строк на экране" },
  { id: "normal", label: "Обычно", title: "Стандартная высота строк" },
  { id: "spacious", label: "Просторно", title: "Больше воздуха между строками" },
];

export const DEFAULT_COLUMNS = [
  "obj",
  "category",
  "status",
  "areaBuild",
  "areaMezzanine",
  "areaOper",
  "areaFreeze",
  "rvText",
];
