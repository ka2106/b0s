import {
  createContext,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import type {
  B0SRow,
  ColumnDef,
  FilterKey,
  Filters,
  SheetData,
  SortState,
  ToastType,
} from "../types/b0s";
import {
  COLUMN_DEFS,
  CONFIG,
  DEFAULT_COLUMNS,
  FILTER_KEYS,
  FILTER_LABELS,
  MAP_KEY_STORAGE,
} from "../lib/config";
import {
  allFilters,
  allValues,
  applyFilters,
  dataFingerprint,
  processData,
  syncFilters,
} from "../lib/data";
import { loadGoogleSheet } from "../lib/gviz";
import {
  clearCache,
  deserializeFilters,
  loadPersistedState,
  persistState,
  readCache,
  readSnapshot,
  writeCache,
  writeSnapshot,
} from "../lib/storage";
import { plural } from "../lib/utils";

export type ThemeMode = "system" | "light" | "dark";
export type TabId = "dashboard" | "table" | "map" | "compare";
export type PrintMode = "all" | "dashboard" | "table";

interface Toast {
  id: number;
  message: string;
  type: ToastType;
}

interface AppContextValue {
  allData: B0SRow[];
  rawData: B0SRow[];
  filteredData: B0SRow[];
  dataTs: number | null;
  dataLabel: string;
  loading: boolean;
  loadError: string | null;
  refresh: () => void;
  filters: Filters;
  search: string;
  sort: SortState;
  setSearch: (value: string) => void;
  setFilterValue: (key: FilterKey, value: string, checked: boolean) => void;
  setFilterAll: (key: FilterKey, all: boolean) => void;
  resetAllFilters: () => void;
  clearFilter: (key: FilterKey) => void;
  clearSearch: () => void;
  applyObjectDeepLink: (obj: string) => void;
  filterChips: { key: FilterKey; label: string }[];
  showBVS: boolean;
  setShowBVS: (value: boolean) => void;
  compact: boolean;
  setCompact: (value: boolean) => void;
  selectedYear: number;
  setSelectedYear: (value: number) => void;
  columnOrder: string[];
  visibleColumns: Set<string>;
  orderedDefs: ColumnDef[];
  visibleDefs: ColumnDef[];
  toggleColumn: (key: string, checked: boolean) => void;
  reorderColumn: (src: string, target: string) => void;
  sortTable: (key: string) => void;
  themeMode: ThemeMode;
  themeIcon: string;
  themeTitle: string;
  toggleTheme: () => void;
  showToast: (message: string, type?: ToastType, timeout?: number) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  mapsApiKey: string;
  setMapsApiKey: (key: string) => void;
  printReport: (mode: PrintMode) => void;
  describeFilters: () => string;
  activeTab: TabId;
  navigate: (tab: TabId) => void;
  drillDown: (type: "delivered" | "remaining" | "all") => void;
  drillDownYear: (bucket: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_MODES: ThemeMode[] = ["system", "light", "dark"];
const THEME_TITLES: Record<ThemeMode, string> = {
  system: "как в системе",
  light: "светлая",
  dark: "тёмная",
};
const THEME_ICONS: Record<ThemeMode, string> = {
  system: "◐",
  light: "☀",
  dark: "☾",
};

const PRINT_TITLES: Record<PrintMode, string> = {
  all: "сводный отчёт",
  dashboard: "дашборд",
  table: "реестр объектов",
};
const PRINT_CLASSES = [
  "printing-report",
  "print-mode-all",
  "print-mode-dashboard",
  "print-mode-table",
];

function readTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem("bos_theme");
    return THEME_MODES.includes(saved as ThemeMode)
      ? (saved as ThemeMode)
      : "system";
  } catch {
    return "system";
  }
}

function parseHash(): { tab: TabId; obj: string | null } {
  const raw = window.location.hash.replace(/^#/, "");
  const [route, queryString] = raw.split("?");
  const tabs: TabId[] = ["dashboard", "table", "map", "compare"];
  const tab = (tabs.includes(route as TabId) ? route : "dashboard") as TabId;
  const params = new URLSearchParams(queryString || "");
  return { tab, obj: params.get("obj") };
}

const setsEqual = (a: Set<string> | null, b: Set<string> | null): boolean => {
  if (!a || !b) return a === b;
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [persisted] = useState(() => loadPersistedState());

  const [allData, setAllData] = useState<B0SRow[]>([]);
  const [dataTs, setDataTs] = useState<number | null>(null);
  const [dataLabel, setDataLabel] = useState("обновлено");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [showBVS, setShowBVSState] = useState(
    persisted?.showBVS ?? true,
  );
  const [compact, setCompactState] = useState(
    persisted?.compact ?? true,
  );
  const [selectedYear, setSelectedYearState] = useState(
    persisted?.selectedYear ?? new Date().getFullYear(),
  );

  const [columnOrder, setColumnOrder] = useState<string[]>(() => {
    const saved = persisted?.columns;
    const known = COLUMN_DEFS.map((def) => def.key);
    const ordered = Array.isArray(saved)
      ? saved.filter((key) => known.includes(key))
      : [];
    return [...ordered, ...known.filter((key) => !ordered.includes(key))];
  });
  const [visibleColumns, setVisibleColumns] = useState<Set<string>>(() => {
    const saved = persisted?.visible;
    if (Array.isArray(saved)) {
      return new Set(saved.filter((key) => key && typeof key === "string"));
    }
    return new Set(DEFAULT_COLUMNS);
  });

  const [filterState, setFilterState] = useState<{
    filters: Filters;
    seen: Record<FilterKey, Set<string>>;
  }>(() => {
    const saved = persisted;
    const filters = saved?.filters
      ? deserializeFilters(saved.filters)
      : {
          fo: null,
          obj: null,
          category: null,
          status: null,
          year: null,
        };
    const seen = {
      fo: new Set<string>(),
      obj: new Set<string>(),
      category: new Set<string>(),
      status: new Set<string>(),
      year: new Set<string>(),
    } as Record<FilterKey, Set<string>>;
    if (saved?.seen) {
      for (const key of FILTER_KEYS) {
        if (Array.isArray(saved.seen[key])) seen[key] = new Set(saved.seen[key]);
      }
    }
    return { filters, seen };
  });

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState>({ col: null, dir: 1 });
  const pinnedRef = useRef<Set<FilterKey>>(new Set());

  const [themeMode, setThemeMode] = useState<ThemeMode>(readTheme);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(0);
  const toastTimers = useRef(new Map<number, number>());

  const [mapsApiKey, setMapsApiKeyState] = useState(CONFIG.mapsApiKey);

  const [activeTab, setActiveTab] = useState<TabId>(() => parseHash().tab);

  const showToast = useCallback(
    (message: string, type: ToastType = "info", timeout = 5000) => {
      const id = ++toastSeq.current;
      setToasts((current) => [...current, { id, message, type }]);
      if (timeout > 0) {
        const timer = window.setTimeout(() => {
          setToasts((current) => current.filter((toast) => toast.id !== id));
          toastTimers.current.delete(id);
        }, timeout);
        toastTimers.current.set(id, timer);
      }
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = toastTimers.current.get(id);
    if (timer) window.clearTimeout(timer);
    toastTimers.current.delete(id);
  }, []);

  const rawData = useMemo(
    () => (showBVS ? allData : allData.filter((row) => !row.isBVS)),
    [allData, showBVS],
  );

  // Новые значения листа автоматически попадают в фильтры (как в исходнике).
  useEffect(() => {
    if (!rawData.length) return;
    setFilterState((prev) => {
      const next = syncFilters(rawData, prev.filters, prev.seen, pinnedRef.current);
      const changed = FILTER_KEYS.some(
        (key) =>
          !setsEqual(prev.filters[key], next.filters[key]) ||
          !setsEqual(prev.seen[key] ?? null, next.seen[key] ?? null),
      );
      return changed ? next : prev;
    });
  }, [rawData]);

  const deferredSearch = useDeferredValue(search);
  const filteredData = useMemo(
    () => applyFilters(rawData, filterState.filters, deferredSearch, sort),
    [rawData, filterState.filters, deferredSearch, sort],
  );

  const fingerprintRef = useRef<string | null>(null);

  const applyData = useCallback(
    (
      headers: string[],
      rows: SheetData["rows"],
      meta: { ts?: number; label?: string; fromCache?: boolean; auto?: boolean },
    ) => {
      const fingerprint = dataFingerprint(headers, rows);
      const changed =
        fingerprintRef.current !== null && fingerprint !== fingerprintRef.current;
      fingerprintRef.current = fingerprint;

      const processed = processData(headers, rows);
      setAllData(processed);
      if (meta.ts) setDataTs(meta.ts);
      setDataLabel(meta.label ?? "обновлено");
      setLoadError(null);

      const badAreaRows = processed.filter((row) => row.badArea).length;
      if (badAreaRows) {
        showToast(
          `Площадь не распознана в ${badAreaRows} ${plural(badAreaRows, [
            "строке",
            "строках",
            "строках",
          ])} — учтена как 0`,
          "warning",
          8000,
        );
      }
      if (meta.fromCache) showToast("Показаны данные из кэша", "info", 3000);
      if (meta.auto && changed) showToast("Данные обновлены", "info", 2500);
    },
    [showToast],
  );

  const loadingRef = useRef(false);
  const startedRef = useRef(false);

  const loadData = useCallback(
    async (options: { force?: boolean; silent?: boolean; auto?: boolean } = {}) => {
      const { force = false, silent = false, auto = false } = options;
      if (loadingRef.current) return;
      const cached = force || auto ? null : readCache();
      if (cached) {
        writeSnapshot(cached.headers, cached.rows);
        applyData(cached.headers, cached.rows, {
          ts: cached.ts,
          fromCache: true,
        });
        return;
      }

      loadingRef.current = true;
      if (!silent) setLoading(true);
      try {
        const { headers, rows } = await loadGoogleSheet();
        if (!headers.length) throw new Error("лист не содержит заголовков");
        writeCache({ headers, rows });
        writeSnapshot(headers, rows);
        applyData(headers, rows, { ts: Date.now(), auto });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(error);
        if (auto) {
          showToast("Не удалось обновить данные автоматически", "warning", 4000);
          return;
        }
        const fallback = readCache(true) || readSnapshot();
        if (fallback) {
          applyData(fallback.headers, fallback.rows, {
            ts: fallback.ts,
            label: "офлайн-копия от",
          });
          showToast(
            `Не удалось обновить: ${message}. Показана сохранённая копия от ${new Date(
              fallback.ts,
            ).toLocaleString("ru-RU")}.`,
            "warning",
            10000,
          );
        } else {
          setLoadError(message);
          showToast("Не удалось загрузить данные: " + message, "error", 0);
        }
      } finally {
        loadingRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [applyData, showToast],
  );

  const refresh = useCallback(() => {
    clearCache();
    void loadData({ force: true });
  }, [loadData]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!CONFIG.autoRefreshMs) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible" || loadingRef.current) return;
      const element = document.activeElement;
      if (element && /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)) return;
      void loadData({ force: true, silent: true, auto: true });
    }, CONFIG.autoRefreshMs);
    return () => window.clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      persistState({
        showBVS,
        compact,
        columns: columnOrder,
        visible: [...visibleColumns],
        filters: Object.fromEntries(
          FILTER_KEYS.map((key) => [
            key,
            filterState.filters[key] ? [...filterState.filters[key]!] : null,
          ]),
        ),
        seen: Object.fromEntries(
          FILTER_KEYS.map((key) => [key, [...filterState.seen[key]]]),
        ),
        selectedYear,
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [showBVS, compact, columnOrder, visibleColumns, filterState, selectedYear]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(media.matches);
    if (media.addEventListener) media.addEventListener("change", onChange);
    else media.addListener(onChange);
    return () => {
      if (media.removeEventListener) media.removeEventListener("change", onChange);
      else media.removeListener(onChange);
    };
  }, []);

  useEffect(() => {
    const dark = themeMode === "dark" || (themeMode === "system" && systemDark);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    try {
      if (themeMode === "system") localStorage.removeItem("bos_theme");
      else localStorage.setItem("bos_theme", themeMode);
    } catch {
      /* localStorage недоступен */
    }
  }, [themeMode, systemDark]);

  const toggleTheme = useCallback(() => {
    setThemeMode(
      (current) =>
        THEME_MODES[(THEME_MODES.indexOf(current) + 1) % THEME_MODES.length],
    );
  }, []);

  const orderedDefs = useMemo(() => {
    const byKey = new Map(COLUMN_DEFS.map((def) => [def.key, def]));
    const keys = [
      ...columnOrder,
      ...COLUMN_DEFS.map((def) => def.key).filter(
        (key) => !columnOrder.includes(key),
      ),
    ];
    return keys
      .map((key) => byKey.get(key))
      .filter((def): def is ColumnDef => Boolean(def));
  }, [columnOrder]);

  const visibleDefs = useMemo(
    () => orderedDefs.filter((def) => visibleColumns.has(def.key)),
    [orderedDefs, visibleColumns],
  );

  const setShowBVS = useCallback((value: boolean) => setShowBVSState(value), []);
  const setCompact = useCallback((value: boolean) => setCompactState(value), []);
  const setSelectedYear = useCallback(
    (value: number) => setSelectedYearState(value),
    [],
  );

  const setFilterValue = useCallback(
    (key: FilterKey, value: string, checked: boolean) => {
      setFilterState((prev) => {
        const selected = new Set(prev.filters[key] ?? []);
        if (checked) selected.add(value);
        else selected.delete(value);
        const seenSet = new Set(prev.seen[key]);
        seenSet.add(value);
        return {
          filters: { ...prev.filters, [key]: selected },
          seen: { ...prev.seen, [key]: seenSet },
        };
      });
    },
    [],
  );

  const setFilterAll = useCallback(
    (key: FilterKey, all: boolean) => {
      pinnedRef.current.delete(key);
      setFilterState((prev) => ({
        ...prev,
        filters: {
          ...prev.filters,
          [key]: all ? new Set(allValues(key, rawData)) : new Set(),
        },
      }));
    },
    [rawData],
  );

  const resetAllFilters = useCallback(() => {
    pinnedRef.current.clear();
    setSearch("");
    setFilterState((prev) => ({ filters: allFilters(rawData), seen: prev.seen }));
  }, [rawData]);

  const clearFilter = useCallback(
    (key: FilterKey) => setFilterAll(key, true),
    [setFilterAll],
  );

  const clearSearch = useCallback(() => setSearch(""), []);

  const applyObjectDeepLink = useCallback((obj: string) => {
    pinnedRef.current.add("obj");
    setFilterState((prev) => {
      const seenSet = new Set(prev.seen.obj);
      seenSet.add(obj);
      return {
        filters: { ...prev.filters, obj: new Set([obj]) },
        seen: { ...prev.seen, obj: seenSet },
      };
    });
  }, []);

  const toggleColumn = useCallback((key: string, checked: boolean) => {
    setVisibleColumns((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
    setColumnOrder((prev) => (prev.includes(key) ? prev : [...prev, key]));
  }, []);

  const reorderColumn = useCallback((srcKey: string, targetKey: string) => {
    setColumnOrder((prev) => {
      const from = prev.indexOf(srcKey);
      const to = prev.indexOf(targetKey);
      if (from < 0 || to < 0 || from === to) return prev;
      const next = [...prev];
      next.splice(from, 1);
      next.splice(from < to ? to - 1 : to, 0, srcKey);
      return next;
    });
  }, []);

  const sortTable = useCallback((key: string) => {
    setSort((prev) =>
      prev.col === key
        ? { col: key, dir: prev.dir === 1 ? -1 : 1 }
        : { col: key, dir: 1 },
    );
  }, []);

  const describeFilters = useCallback(() => {
    const parts: string[] = [];
    for (const key of FILTER_KEYS) {
      const total = allValues(key, rawData).length;
      const selected = filterState.filters[key];
      if (selected && selected.size !== total) {
        parts.push(`${FILTER_LABELS[key]}: ${selected.size} из ${total}`);
      }
    }
    if (!showBVS) parts.push("БВС скрыты");
    return parts.length ? parts.join("; ") : "Все данные";
  }, [filterState.filters, rawData, showBVS]);

  const filterChips = useMemo(() => {
    const chips: { key: FilterKey; label: string }[] = [];
    for (const key of FILTER_KEYS) {
      const total = allValues(key, rawData);
      const selected = filterState.filters[key];
      if (!selected || selected.size >= total.length) continue;
      const names = [...selected];
      const label =
        names.length <= 2 ? names.join(", ") : `${names.length} из ${total.length}`;
      chips.push({ key, label: `${FILTER_LABELS[key]}: ${label}` });
    }
    return chips;
  }, [filterState.filters, rawData]);

  const navigate = useCallback((tab: TabId) => {
    if (window.location.hash !== `#${tab}`) window.location.hash = tab;
    else setActiveTab(tab);
  }, []);

  const drillDown = useCallback(
    (type: "delivered" | "remaining" | "all") => {
      navigate("table");
      pinnedRef.current.clear();
      const base = allFilters(rawData);
      const currentYear = String(new Date().getFullYear());
      if (type === "delivered") {
        base.status = new Set(["Завершено"]);
        base.year = new Set([currentYear]);
      } else if (type === "remaining") {
        base.status = new Set(["В работе"]);
        base.year = new Set([currentYear]);
      }
      setFilterState((prev) => ({ filters: base, seen: prev.seen }));
    },
    [navigate, rawData],
  );

  const drillDownYear = useCallback(
    (bucket: string) => {
      navigate("table");
      pinnedRef.current.clear();
      setFilterState((prev) => {
        const base = allFilters(rawData);
        base.year = new Set([bucket]);
        return { filters: base, seen: prev.seen };
      });
    },
    [navigate, rawData],
  );

  useEffect(() => {
    const onHash = () => {
      const parsed = parseHash();
      setActiveTab(parsed.tab);
      if (parsed.tab === "table" && parsed.obj) applyObjectDeepLink(parsed.obj);
      const main = document.getElementById("main-content");
      if (main) main.scrollTo({ top: 0, behavior: "smooth" });
    };
    window.addEventListener("hashchange", onHash);
    onHash();
    return () => window.removeEventListener("hashchange", onHash);
  }, [applyObjectDeepLink]);

  const printReport = useCallback((mode: PrintMode) => {
    const kind = PRINT_TITLES[mode] ? mode : "all";
    document.body.classList.add("printing-report", "print-mode-" + kind);
    const done = () => document.body.classList.remove(...PRINT_CLASSES);
    window.addEventListener("afterprint", done, { once: true });
    window.setTimeout(() => window.print(), 50);
  }, []);

  useEffect(() => {
    const onBeforePrint = () => {
      const body = document.body;
      let mode: PrintMode | null = null;
      if (body.classList.contains("printing-report")) {
        if (body.classList.contains("print-mode-dashboard")) mode = "dashboard";
        else if (body.classList.contains("print-mode-table")) mode = "table";
        else mode = "all";
      }
      const activeNav = document.querySelector(".nav-btn.active");
      const title = document.getElementById("print-title");
      const date = document.getElementById("print-date");
      const count = document.getElementById("print-count");
      const filters = document.getElementById("print-filters");
      const dataDate = document.getElementById("print-data-date");
      if (title) {
        title.textContent = `БОС · Аналитика — ${
          mode
            ? PRINT_TITLES[mode]
            : activeNav
              ? activeNav.textContent?.trim() || "Реестр объектов"
              : "Реестр объектов"
        }`;
      }
      if (date) date.textContent = new Date().toLocaleString("ru-RU");
      if (count) {
        count.textContent = `${filteredData.length} ${plural(
          filteredData.length,
          ["строка", "строки", "строк"],
        )} из ${rawData.length}`;
      }
      if (filters) filters.textContent = describeFilters();
      if (dataDate) {
        dataDate.textContent = dataTs
          ? new Date(dataTs).toLocaleString("ru-RU")
          : "—";
      }
    };
    window.addEventListener("beforeprint", onBeforePrint);
    return () => window.removeEventListener("beforeprint", onBeforePrint);
  }, [filteredData.length, rawData.length, describeFilters, dataTs]);

  const setMapsApiKey = useCallback((key: string) => {
    try {
      localStorage.setItem(MAP_KEY_STORAGE, key);
    } catch {
      /* localStorage недоступен */
    }
    setMapsApiKeyState(key);
  }, []);

  const value: AppContextValue = {
    allData,
    rawData,
    filteredData,
    dataTs,
    dataLabel,
    loading,
    loadError,
    refresh,
    filters: filterState.filters,
    search,
    sort,
    setSearch,
    setFilterValue,
    setFilterAll,
    resetAllFilters,
    clearFilter,
    clearSearch,
    applyObjectDeepLink,
    filterChips,
    showBVS,
    setShowBVS,
    compact,
    setCompact,
    selectedYear,
    setSelectedYear,
    columnOrder,
    visibleColumns,
    orderedDefs,
    visibleDefs,
    toggleColumn,
    reorderColumn,
    sortTable,
    themeMode,
    themeIcon: THEME_ICONS[themeMode],
    themeTitle: `Тема: ${THEME_TITLES[themeMode]} — нажмите, чтобы переключить`,
    toggleTheme,
    showToast,
    toasts,
    dismissToast,
    mapsApiKey,
    setMapsApiKey,
    printReport,
    describeFilters,
    activeTab,
    navigate,
    drillDown,
    drillDownYear,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp должен использоваться внутри AppProvider");
  return context;
}
