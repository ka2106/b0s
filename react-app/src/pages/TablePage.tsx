import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { useApp } from "../context/AppContext";
import type { B0SRow, ColumnDef, FilterKey, TableView } from "../types/b0s";
import { CONFIG, DENSITIES, FILTER_KEYS, FILTER_LABELS } from "../lib/config";
import { allValues, stageLabel } from "../lib/data";
import { isAbchRow, statusConf, STATUS_CONF } from "../lib/status";
import {
  escapeRegExp,
  fmt,
  plural,
  safeUrl,
  shortNum,
  showNum,
} from "../lib/utils";
import { exportSelection } from "../lib/excel";
import { loadViews, persistViews } from "../lib/storage";
import type { SavedView } from "../lib/storage";

const SELECT_COL_W = 36;

const regexCache = new Map<string, RegExp | null>();
function searchRegex(query: string): RegExp | null {
  if (!query) return null;
  if (regexCache.has(query)) return regexCache.get(query) ?? null;
  if (regexCache.size > 40) regexCache.clear();
  const regex = new RegExp(`(${escapeRegExp(query)})`, "gi");
  regexCache.set(query, regex);
  return regex;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const pattern = searchRegex(query);
  if (!pattern) return <>{text}</>;
  const lower = query.toLowerCase();
  return (
    <>
      {text.split(pattern).map((part, index) =>
        part.toLowerCase() === lower ? (
          <mark className="search-hit" key={index}>
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Linkify({ text }: { text: string }) {
  const parts = String(text ?? "").split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, index) => {
        if (!/^https?:\/\//.test(part)) return part;
        const href = safeUrl(part);
        return href ? (
          <a
            key={index}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="raw-link"
          >
            {part}
          </a>
        ) : (
          part
        );
      })}
    </>
  );
}

function FilterGroup({
  filterKey,
  title,
  open,
  onToggle,
  children,
}: {
  filterKey: FilterKey;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { setFilterAll } = useApp();
  return (
    <div className={`filter-group${open ? " open" : ""}`}>
      <div
        className="filter-header"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          onToggle();
        }}
      >
        <div className="filter-title-wrap">
          <span className="filter-title">{title}</span>
          <svg
            className="filter-arrow"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </div>
        <div className="filter-actions-wrap">
          <button
            type="button"
            className="filter-actions"
            data-target={filterKey}
            data-action="all"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setFilterAll(filterKey, true);
            }}
          >
            Все
          </button>
          <button
            type="button"
            className="filter-actions"
            data-target={filterKey}
            data-action="none"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setFilterAll(filterKey, false);
            }}
          >
            Ничего
          </button>
        </div>
      </div>
      <div className="filter-content">{children}</div>
    </div>
  );
}

function ColumnsManager({
  pinned,
  onTogglePin,
}: {
  pinned: string[];
  onTogglePin: (key: string) => void;
}) {
  const { orderedDefs, visibleColumns, toggleColumn, reorderColumn } = useApp();
  const dragKey = useRef<string | null>(null);

  return (
    <div className="dnd-list" id="dnd-columns">
      {orderedDefs.map((col) => {
        const on = visibleColumns.has(col.key);
        const isPinned = pinned.includes(col.key);
        return (
          <div
            key={col.key}
            className={`dnd-item${on ? " is-on" : ""}`}
            draggable
            data-key={col.key}
            onDragStart={(event) => {
              dragKey.current = col.key;
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", col.key);
              event.currentTarget.classList.add("dragging");
            }}
            onDragEnd={(event) => {
              dragKey.current = null;
              event.currentTarget.classList.remove("dragging");
            }}
            onDragOver={(event) => {
              if (!dragKey.current) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (!dragKey.current) return;
              reorderColumn(dragKey.current, col.key);
              dragKey.current = null;
            }}
          >
            <span className="dnd-handle" aria-hidden="true">
              ☰
            </span>
            <input
              type="checkbox"
              data-col-key={col.key}
              checked={on}
              aria-label={`Показывать столбец «${col.label}»`}
              onChange={(event) => toggleColumn(col.key, event.target.checked)}
            />
            <span className="dnd-label">{col.label}</span>
            <button
              type="button"
              className={`dnd-pin${isPinned ? " is-pinned" : ""}`}
              aria-pressed={isPinned}
              disabled={!on}
              title={
                isPinned
                  ? "Открепить столбец"
                  : "Закрепить столбец слева при прокрутке"
              }
              onClick={() => onTogglePin(col.key)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6z" />
                <path d="M12 15v5" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function SearchBox({ count, total }: { count: number; total: number }) {
  const { search, setSearch } = useApp();
  return (
    <div className="search-wrap">
      <input
        type="search"
        id="table-search"
        className="table-search"
        placeholder="Поиск по реестру… ( / )"
        aria-label="Поиск по реестру"
        autoComplete="off"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            setSearch("");
          }
        }}
      />
      {search.trim() ? (
        <span className="search-count" aria-live="polite">
          {count} из {total}
        </span>
      ) : null}
    </div>
  );
}

function SelectAllCheckbox({
  checked,
  indeterminate,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (value: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      aria-label="Выбрать все строки выборки"
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

function Stats({
  data,
  activeStatus,
  onToggleStatus,
}: {
  data: B0SRow[];
  activeStatus: string | null;
  onToggleStatus: (status: string) => void;
}) {
  if (!data.length) return <div className="table-stats" id="table-stats" />;
  const objects = new Set(data.map((row) => row.obj).filter(Boolean)).size;
  const abch = data.filter(isAbchRow).length;
  const stages = data.length - abch;
  const sum = (key: keyof B0SRow) =>
    data.reduce((acc, row) => acc + Number(row[key] || 0), 0);
  const area = sum("areaBuild");
  const areaTitle = `Площадь: ${fmt(area)} м² · Стройка ${fmt(
    sum("areaBuild"),
  )} · Мезонин ${fmt(sum("areaMezzanine"))} · Оперзона ${fmt(
    sum("areaOper"),
  )} · Заморозка ${fmt(sum("areaFreeze"))}`;

  const statusCount = new Map<string, number>();
  for (const row of data) {
    statusCount.set(row.status, (statusCount.get(row.status) || 0) + 1);
  }
  const order = [
    ...Object.keys(STATUS_CONF),
    ...[...statusCount.keys()].filter((status) => !STATUS_CONF[status]),
  ];
  const statuses = order.filter((status) => statusCount.has(status));

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let rvDone = 0;
  let rvPlan = 0;
  for (const row of data) {
    if (!row.rvDate) continue;
    if (row.rvDate < today) rvDone++;
    else rvPlan++;
  }

  return (
    <div className="table-stats" id="table-stats">
      <div className="stat-line stat-line-summary">
        <span className="stat-item">
          <b>{data.length}</b>{" "}
          {plural(data.length, ["строка", "строки", "строк"])} · <b>{objects}</b>{" "}
          {plural(objects, ["объект", "объекта", "объектов"])} · <b>{stages}</b>{" "}
          {plural(stages, ["этап", "этапа", "этапов"])} · <b>{abch}</b> АБЧ
        </span>
        <span className="stat-item stat-compact-total" title={areaTitle}>
          Площадь <b>{shortNum(area)}</b> м²
        </span>
      </div>
      <div className="stat-line stat-line-statuses">
        {statuses.map((status) => {
          const active = activeStatus === status;
          return (
            <button
              type="button"
              className={`stat-item stat-status${active ? " is-active" : ""}`}
              key={status}
              title={
                active
                  ? "Снять фильтр по статусу"
                  : `Показать только статус «${status}»`
              }
              aria-pressed={active}
              onClick={() => onToggleStatus(status)}
            >
              <i
                className="stat-dot"
                style={{ background: statusConf(status).color }}
              />
              {status} <b>{statusCount.get(status)}</b>
            </button>
          );
        })}
      </div>
      <div className="stat-line stat-line-extra">
        <span
          className="stat-item"
          title="РВ получено — дата в прошлом, к получению — в будущем"
        >
          РВ: получено <b>{rvDone}</b> · к получению <b>{rvPlan}</b>
        </span>
        <span className="stat-item" title={areaTitle}>
          Площадь <b>{shortNum(area)}</b> м²
        </span>
      </div>
    </div>
  );
}

interface CellProps {
  row: B0SRow;
  def: ColumnDef;
  query: string;
  max?: number;
  pinnedLeft?: number;
  rowIndex: number;
  colIndex: number;
}

function Cell({
  row,
  def,
  query,
  max,
  pinnedLeft,
  rowIndex,
  colIndex,
}: CellProps) {
  const pinned = pinnedLeft !== undefined;
  const className = `${def.className}${pinned ? " is-pinned" : ""}`;
  const style = pinned ? { left: pinnedLeft } : undefined;
  const grid = {
    "data-cell": "",
    "data-row": rowIndex,
    "data-col": colIndex,
    tabIndex: -1,
  } as const;

  if (def.key === "obj") {
    const stage = stageLabel(row);
    return (
      <td
        {...grid}
        data-label={def.label}
        className={className}
        style={style}
        title={row.obj}
      >
        <div className="cell-stack">
          <div className="cell-title" title={row.obj}>
            <Highlight text={row.obj} query={query} />
          </div>
          <div className="cell-sub" title={stage}>
            <Highlight text={stage} query={query} />
          </div>
        </div>
      </td>
    );
  }
  if (def.key === "status") {
    return (
      <td {...grid} data-label={def.label} className={className} style={style}>
        <span className={`status-badge ${statusConf(row.status).badge}`}>
          <Highlight text={row.status} query={query} />
        </span>
      </td>
    );
  }
  if (def.key === "rvText") {
    const href = row.rvLink ? safeUrl(row.rvLink) : "";
    return (
      <td {...grid} data-label={def.label} className={className} style={style}>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="raw-link"
          >
            {row.rvText || "Ссылка"}
          </a>
        ) : (
          <Linkify text={row.rvText} />
        )}
      </td>
    );
  }

  const value = row[def.key as keyof B0SRow];
  if (def.numeric) {
    const num = Number(value || 0);
    const pct = max ? Math.min(100, Math.max(0, (num / max) * 100)) : 0;
    return (
      <td
        {...grid}
        data-label={def.label}
        className={`${className} cell-num`}
        style={{
          ...(style || {}),
          fontVariantNumeric: "tabular-nums",
          fontWeight: def.bold ? 600 : undefined,
        }}
        title={num ? fmt(num) : ""}
      >
        <span className="num-wrap">
          {num ? (
            <span
              className="num-bar"
              style={{ width: `${pct}%` }}
              aria-hidden="true"
            />
          ) : null}
          <span className="num-value">{showNum(value)}</span>
        </span>
      </td>
    );
  }
  const muted =
    def.key === "source" || def.key === "damage" ? " cell-muted" : "";
  return (
    <td
      {...grid}
      data-label={def.label}
      className={className + muted}
      style={style}
      title={String(value ?? "")}
    >
      <Highlight text={String(value ?? "")} query={query} />
    </td>
  );
}

const rowKey = (row: B0SRow) => `${row.__row}-${row.id}`;

interface TableRowProps {
  row: B0SRow;
  defs: ColumnDef[];
  query: string;
  maxByKey: Record<string, number>;
  pinnedOffsets: Map<string, number>;
  rowIndex: number;
  selected: boolean;
  onToggleSelect: (key: string) => void;
}

const TableRow = memo(function TableRow({
  row,
  defs,
  query,
  maxByKey,
  pinnedOffsets,
  rowIndex,
  selected,
  onToggleSelect,
}: TableRowProps) {
  const key = rowKey(row);
  return (
    <tr className={selected ? "is-selected" : undefined}>
      <td className="col-select">
        <input
          type="checkbox"
          checked={selected}
          aria-label={`Выбрать строку «${row.obj}»`}
          onChange={() => onToggleSelect(key)}
        />
      </td>
      {defs.map((def, index) => (
        <Cell
          key={def.key}
          row={row}
          def={def}
          query={query}
          max={maxByKey[def.key]}
          pinnedLeft={pinnedOffsets.get(def.key)}
          rowIndex={rowIndex}
          colIndex={index}
        />
      ))}
    </tr>
  );
});

interface TableLayout {
  widths: Record<string, number>;
  pinned: string[];
  grouped: boolean;
}

const DEFAULT_LAYOUT: TableLayout = {
  widths: {},
  pinned: ["obj"],
  grouped: true,
};

function readLayout(): TableLayout {
  try {
    const raw = localStorage.getItem(CONFIG.layoutKey);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<TableLayout>;
    return {
      widths:
        parsed.widths && typeof parsed.widths === "object" ? parsed.widths : {},
      pinned: Array.isArray(parsed.pinned) ? parsed.pinned : ["obj"],
      grouped: parsed.grouped !== false,
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

interface Group {
  obj: string;
  rows: B0SRow[];
  area: number;
  statuses: { status: string; count: number }[];
}

function buildGroups(rows: B0SRow[]): Group[] {
  const map = new Map<string, B0SRow[]>();
  for (const row of rows) {
    const key = row.obj || "Без объекта";
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  }
  return [...map.entries()].map(([obj, list]) => {
    const counts = new Map<string, number>();
    let area = 0;
    for (const row of list) {
      counts.set(row.status, (counts.get(row.status) || 0) + 1);
      area += row.areaBuild;
    }
    return {
      obj,
      rows: list,
      area,
      statuses: [...counts.entries()].map(([status, count]) => ({
        status,
        count,
      })),
    };
  });
}

export function TablePage() {
  const {
    rawData,
    filteredData,
    filters,
    setFilterValue,
    setFilterAll,
    resetAllFilters,
    clearFilter,
    clearSearch,
    search,
    sorts,
    sortTable,
    clearSort,
    density,
    setDensity,
    visibleDefs,
    buildView,
    restoreView,
    describeFilters,
    showBVS,
    showToast,
  } = useApp();

  const [open, setOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Set<FilterKey | "columns">>(
    new Set(),
  );
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [layout, setLayout] = useState<TableLayout>(readLayout);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [scrolled, setScrolled] = useState(false);
  const [printExpand, setPrintExpand] = useState(false);
  const [views, setViews] = useState<SavedView[]>(loadViews);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const suppressSortRef = useRef(false);

  const query = search.trim();
  const { widths, pinned, grouped } = layout;

  useEffect(() => {
    const classes = ["density-compact", "density-normal", "density-spacious"];
    document.body.classList.remove("table-compact", ...classes);
    document.body.classList.add(`density-${density}`);
    return () => document.body.classList.remove(`density-${density}`);
  }, [density]);

  useEffect(() => {
    document.body.classList.toggle("filters-open", open);
    return () => document.body.classList.remove("filters-open");
  }, [open]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(CONFIG.layoutKey, JSON.stringify(layout));
      } catch {
        /* localStorage недоступен */
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [layout]);

  useEffect(() => {
    const onBefore = () => setPrintExpand(true);
    const onAfter = () => setPrintExpand(false);
    window.addEventListener("beforeprint", onBefore);
    window.addEventListener("afterprint", onAfter);
    return () => {
      window.removeEventListener("beforeprint", onBefore);
      window.removeEventListener("afterprint", onAfter);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
          target.isContentEditable);
      if (
        event.key === "/" &&
        !typing &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        document.getElementById("table-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const media = window.matchMedia("(min-width: 769px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    if (media.addEventListener) media.addEventListener("change", onChange);
    else media.addListener(onChange);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (media.removeEventListener) media.removeEventListener("change", onChange);
      else media.removeListener(onChange);
    };
  }, []);

  const values = useMemo(() => {
    const map = {} as Record<FilterKey, string[]>;
    for (const key of FILTER_KEYS) map[key] = allValues(key, rawData);
    return map;
  }, [rawData]);

  const toggleGroup = (key: FilterKey | "columns") => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const widthOf = useCallback(
    (def: ColumnDef) => widths[def.key] ?? def.w ?? 120,
    [widths],
  );

  const totalWidth = useMemo(
    () => SELECT_COL_W + visibleDefs.reduce((sum, def) => sum + widthOf(def), 0),
    [visibleDefs, widthOf],
  );

  const pinnedOffsets = useMemo(() => {
    const map = new Map<string, number>();
    let left = SELECT_COL_W;
    for (const def of visibleDefs) {
      if (!pinned.includes(def.key)) continue;
      map.set(def.key, left);
      left += widthOf(def);
    }
    return map;
  }, [visibleDefs, pinned, widthOf]);

  const sums = useMemo(() => {
    const map = new Map<string, number>();
    for (const def of visibleDefs) {
      if (!def.numeric) continue;
      map.set(
        def.key,
        filteredData.reduce(
          (sum, row) => sum + Number(row[def.key as keyof B0SRow] || 0),
          0,
        ),
      );
    }
    return map;
  }, [filteredData, visibleDefs]);

  const maxByKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const def of visibleDefs) {
      if (!def.numeric) continue;
      let max = 0;
      for (const row of filteredData) {
        max = Math.max(max, Number(row[def.key as keyof B0SRow] || 0));
      }
      map[def.key] = max;
    }
    return map;
  }, [filteredData, visibleDefs]);

  const groups = useMemo(() => buildGroups(filteredData), [filteredData]);
  const rowIndexByKey = useMemo(() => {
    const map = new Map<string, number>();
    filteredData.forEach((row, index) => map.set(rowKey(row), index));
    return map;
  }, [filteredData]);

  const forceOpen = Boolean(query) || printExpand;
  const validKeys = useMemo(
    () => new Set(filteredData.map(rowKey)),
    [filteredData],
  );
  // Строки, выпавшие из выборки, не учитываем — без setState в эффекте.
  const effectiveSelected = useMemo(() => {
    if (!selected.size) return selected;
    const next = new Set<string>();
    selected.forEach((key) => {
      if (validKeys.has(key)) next.add(key);
    });
    return next.size === selected.size ? selected : next;
  }, [selected, validKeys]);
  const allSelected =
    filteredData.length > 0 && effectiveSelected.size === filteredData.length;

  const toggleSelect = useCallback((key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleSelectAll = (checked: boolean) => {
    setSelected(checked ? new Set(filteredData.map(rowKey)) : new Set<string>());
  };

  const togglePin = (key: string) => {
    setLayout((prev) => ({
      ...prev,
      pinned: prev.pinned.includes(key)
        ? prev.pinned.filter((item) => item !== key)
        : [...prev.pinned, key],
    }));
  };

  const setGrouped = (value: boolean) => {
    setLayout((prev) => ({ ...prev, grouped: value }));
  };

  const toggleCollapse = (obj: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(obj)) next.delete(obj);
      else next.add(obj);
      return next;
    });
  };

  const startResize = (
    event: ReactPointerEvent<HTMLSpanElement>,
    def: ColumnDef,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startW = widthOf(def);
    suppressSortRef.current = true;
    const onMove = (moveEvent: PointerEvent) => {
      const width = Math.max(70, Math.round(startW + moveEvent.clientX - startX));
      setLayout((prev) => ({
        ...prev,
        widths: { ...prev.widths, [def.key]: width },
      }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("col-resizing");
      // Клик после перетаскивания не должен сортировать столбец.
      window.setTimeout(() => {
        suppressSortRef.current = false;
      }, 0);
    };
    document.body.classList.add("col-resizing");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const resetWidth = (def: ColumnDef) => {
    setLayout((prev) => {
      const next = { ...prev.widths };
      delete next[def.key];
      return { ...prev, widths: next };
    });
  };

  const activeStatus =
    filters.status && filters.status.size === 1 ? [...filters.status][0] : null;

  const toggleStatus = (status: string) => {
    if (activeStatus === status) {
      setFilterAll("status", true);
    } else {
      setFilterAll("status", false);
      setFilterValue("status", status, true);
    }
  };

  const doExport = async (rows = filteredData) => {
    if (!rows.length) {
      showToast("Нет данных для экспорта", "warning");
      return;
    }
    setExporting(true);
    try {
      await exportSelection({
        filteredData: rows,
        defs: visibleDefs,
        filtersDescription: describeFilters(),
        showBVS,
      });
      showToast(
        rows === filteredData
          ? "Экспорт готов"
          : `Экспорт готов: ${rows.length} ${plural(rows.length, ["строка", "строки", "строк"])}`,
        "success",
        3000,
      );
    } catch (error) {
      console.error(error);
      showToast(
        "Не удалось сформировать Excel: " +
          (error instanceof Error ? error.message : String(error)),
        "error",
        7000,
      );
    } finally {
      setExporting(false);
    }
  };

  const selectedRows = useMemo(
    () => filteredData.filter((row) => effectiveSelected.has(rowKey(row))),
    [filteredData, effectiveSelected],
  );

  const saveView = () => {
    const name = viewName.trim();
    if (!name) return;
    const entry: SavedView = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      view: buildView(),
    };
    const next = [entry, ...views.filter((view) => view.name !== name)].slice(
      0,
      20,
    );
    setViews(next);
    persistViews(next);
    setViewName("");
    showToast(`Выборка «${name}» сохранена`, "success", 2500);
  };

  const applyView = (view: TableView, name: string) => {
    restoreView(view);
    setViewsOpen(false);
    setSelected(new Set());
    showToast(`Применена выборка «${name}»`, "info", 2000);
  };

  const removeView = (id: string) => {
    const next = views.filter((view) => view.id !== id);
    setViews(next);
    persistViews(next);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Ссылка на выборку скопирована", "success", 2500);
    } catch {
      showToast("Браузер не разрешил доступ к буферу обмена", "warning", 4000);
    }
  };

  const onTableKeyDown = (event: ReactKeyboardEvent<HTMLTableElement>) => {
    const target = event.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName)) return;
    const table = tableRef.current;
    if (!table) return;
    const cells = [
      ...table.querySelectorAll<HTMLElement>("tbody td[data-cell]"),
    ];
    if (!cells.length) return;
    const current =
      target instanceof HTMLTableCellElement && target.hasAttribute("data-cell")
        ? target
        : null;

    if (!current) {
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        cells[0].focus();
      }
      return;
    }

    const row = Number(current.dataset.row);
    const col = Number(current.dataset.col);
    let next: HTMLElement | undefined;
    if (event.key === "ArrowDown")
      next = cells.find(
        (cell) =>
          Number(cell.dataset.row) === row + 1 &&
          Number(cell.dataset.col) === col,
      );
    else if (event.key === "ArrowUp")
      next = cells.find(
        (cell) =>
          Number(cell.dataset.row) === row - 1 &&
          Number(cell.dataset.col) === col,
      );
    else if (event.key === "ArrowRight")
      next = cells.find(
        (cell) =>
          Number(cell.dataset.row) === row && Number(cell.dataset.col) > col,
      );
    else if (event.key === "ArrowLeft")
      next = [...cells]
        .reverse()
        .find(
          (cell) =>
            Number(cell.dataset.row) === row && Number(cell.dataset.col) < col,
        );
    else if (event.key === "Home")
      next = cells.find(
        (cell) =>
          Number(cell.dataset.row) === row && Number(cell.dataset.col) === 0,
      );
    else if (event.key === "End")
      next = [...cells]
        .reverse()
        .find((cell) => Number(cell.dataset.row) === row);
    else if (event.key === "Enter") {
      event.preventDefault();
      const link = current.querySelector("a");
      if (link instanceof HTMLElement) link.click();
      return;
    } else if (event.key === "Escape") {
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    } else {
      return;
    }

    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  return (
    <div className="table-layout">
      <div
        className="sidebar-overlay"
        id="sidebar-overlay"
        hidden={!open}
        onClick={() => setOpen(false)}
      />
      <aside className={`sidebar${open ? " open" : ""}`} id="sidebar">
        <button
          className="btn btn-secondary sidebar-close"
          id="btn-filters-close"
          type="button"
          onClick={() => setOpen(false)}
        >
          Показать результаты
        </button>
        <button
          className="btn btn-secondary btn-block"
          id="btn-reset-filters"
          type="button"
          onClick={resetAllFilters}
        >
          Сбросить фильтры
        </button>

        {FILTER_KEYS.map((key) => {
          const selectedValues = filters[key];
          return (
            <FilterGroup
              key={key}
              filterKey={key}
              title={FILTER_LABELS[key]}
              open={openGroups.has(key)}
              onToggle={() => toggleGroup(key)}
            >
              <div className="checkbox-list" id={`filter-${key}`}>
                {values[key].length ? (
                  values[key].map((value) => (
                    <label className="checkbox-item" key={value}>
                      <input
                        type="checkbox"
                        data-filter={key}
                        value={value}
                        checked={
                          selectedValues ? selectedValues.has(value) : false
                        }
                        onChange={(event) =>
                          setFilterValue(key, value, event.target.checked)
                        }
                      />
                      <span>{value}</span>
                    </label>
                  ))
                ) : (
                  <div className="filter-empty">Нет значений</div>
                )}
              </div>
            </FilterGroup>
          );
        })}

        <div
          className={`filter-group${openGroups.has("columns") ? " open" : ""}`}
        >
          <div
            className="filter-header"
            role="button"
            tabIndex={0}
            aria-expanded={openGroups.has("columns")}
            title="Перетаскивайте пункты, чтобы изменить порядок столбцов"
            onClick={() => toggleGroup("columns")}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              toggleGroup("columns");
            }}
          >
            <div className="filter-title-wrap">
              <span className="filter-title">Столбцы</span>
              <svg
                className="filter-arrow"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>
          </div>
          <div className="filter-content">
            <ColumnsManager pinned={pinned} onTogglePin={togglePin} />
          </div>
        </div>
      </aside>

      <div
        className={`table-container${scrolled ? " is-scrolled" : ""}`}
        id="main-table-container"
      >
        <div className="table-header">
          <div className="table-title-block">
            <span className="table-title">
              Реестр объектов{" "}
              <span className="table-count" id="table-count">
                {filteredData.length} из {rawData.length}
              </span>
            </span>
            <Stats
              data={filteredData}
              activeStatus={activeStatus}
              onToggleStatus={toggleStatus}
            />
          </div>
          <div className="table-actions">
            <SearchBox count={filteredData.length} total={rawData.length} />
            <div
              className="density-switch"
              role="group"
              aria-label="Плотность строк"
            >
              {DENSITIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`density-btn${density === item.id ? " is-active" : ""}`}
                  title={item.title}
                  aria-pressed={density === item.id}
                  onClick={() => setDensity(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              className="btn btn-secondary btn-filters"
              id="btn-filters"
              type="button"
              aria-controls="sidebar"
              aria-expanded={open}
              ref={filtersButtonRef}
              onClick={() => setOpen((current) => !current)}
            >
              Фильтры
            </button>
            <details
              className="toolbar-menu"
              open={viewsOpen}
              onToggle={(event) => setViewsOpen(event.currentTarget.open)}
            >
              <summary
                className="btn btn-secondary"
                title="Сохранённые выборки"
              >
                Мои выборки
              </summary>
              <div className="toolbar-menu-list">
                <div className="view-save-row">
                  <input
                    type="text"
                    className="view-name-input"
                    placeholder="Название выборки"
                    value={viewName}
                    onChange={(event) => setViewName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        saveView();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!viewName.trim()}
                    onClick={saveView}
                  >
                    Сохранить
                  </button>
                </div>
                {views.length ? (
                  <div className="view-list">
                    {views.map((view) => (
                      <div className="view-item" key={view.id}>
                        <button
                          type="button"
                          className="view-apply"
                          onClick={() => applyView(view.view, view.name)}
                        >
                          {view.name}
                        </button>
                        <button
                          type="button"
                          className="view-delete"
                          aria-label={`Удалить выборку «${view.name}»`}
                          title="Удалить"
                          onClick={() => removeView(view.id)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="toolbar-menu-hint">
                    Фильтры, сортировка и столбцы сохранятся в этом браузере.
                  </div>
                )}
                <button type="button" className="view-copy" onClick={copyLink}>
                  Скопировать ссылку на текущий срез
                </button>
              </div>
            </details>
            <button
              className="btn btn-secondary"
              id="btn-export-excel"
              type="button"
              onClick={() => doExport()}
              disabled={exporting}
            >
              Экспорт в Excel
            </button>
          </div>
        </div>

        {hasContext(filters, search, rawData) ? (
          <div className="table-context" id="table-context">
            {renderContextChips({
              filters,
              search,
              rawData,
              clearFilter,
              clearSearch,
              resetAllFilters,
            })}
          </div>
        ) : null}

        {effectiveSelected.size ? (
          <div className="selection-bar" role="status">
            <span>
              Выбрано <b>{effectiveSelected.size}</b>{" "}
              {plural(effectiveSelected.size, ["строка", "строки", "строк"])}
            </span>
            <span className="selection-sum">
              {shortNum(
                selectedRows.reduce((sum, row) => sum + row.areaBuild, 0),
              )}{" "}
              м²
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => doExport(selectedRows)}
              disabled={exporting || !selectedRows.length}
            >
              Экспорт выбранных
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setSelected(new Set())}
            >
              Снять выбор
            </button>
          </div>
        ) : null}

        <div
          className="table-scroll"
          onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 8)}
        >
          <table
            id="main-table"
            ref={tableRef}
            tabIndex={0}
            style={{ minWidth: `${totalWidth}px` }}
            onKeyDown={onTableKeyDown}
            aria-label="Реестр объектов"
          >
            <colgroup id="main-table-cols">
              <col style={{ width: `${SELECT_COL_W}px` }} />
              {visibleDefs.map((def) => (
                <col key={def.key} style={{ width: `${widthOf(def)}px` }} />
              ))}
            </colgroup>
            <thead id="main-table-head">
              <tr>
                <th className="col-select">
                  <SelectAllCheckbox
                    checked={allSelected}
                    indeterminate={effectiveSelected.size > 0 && !allSelected}
                    onChange={toggleSelectAll}
                  />
                </th>
                {visibleDefs.map((def) => {
                  const sortIndex = sorts.findIndex(
                    (rule) => rule.col === def.key,
                  );
                  const active = sortIndex >= 0;
                  const rule = active ? sorts[sortIndex] : null;
                  const ariaSort = active
                    ? rule!.dir === 1
                      ? "ascending"
                      : "descending"
                    : "none";
                  const iconClass = active
                    ? rule!.dir === 1
                      ? "sort-icon is-asc"
                      : "sort-icon is-desc"
                    : "sort-icon";
                  const left = pinnedOffsets.get(def.key);
                  return (
                    <th
                      key={def.key}
                      className={`${def.className}${active ? " is-sorted" : ""}${
                        left !== undefined ? " is-pinned" : ""
                      }`}
                      data-sort={def.key}
                      style={left !== undefined ? { left } : undefined}
                      tabIndex={0}
                      aria-sort={ariaSort}
                      title="Клик — сортировка, Shift+клик — добавить ключ"
                      onClick={(event) => {
                        if (suppressSortRef.current) return;
                        sortTable(def.key, event.shiftKey);
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        sortTable(def.key, event.shiftKey);
                      }}
                    >
                      <span className="th-label">{def.label}</span>
                      <span className="sort-marks">
                        <svg
                          className={iconClass}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="6 15 12 9 18 15" />
                        </svg>
                        {sorts.length > 1 && active ? (
                          <span className="sort-order">{sortIndex + 1}</span>
                        ) : null}
                      </span>
                      <span
                        className="col-resizer"
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`Ширина столбца «${def.label}»`}
                        onPointerDown={(event) => startResize(event, def)}
                        onDoubleClick={(event) => {
                          event.stopPropagation();
                          resetWidth(def);
                        }}
                        onClick={(event) => event.stopPropagation()}
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody id="table-body">
              {filteredData.length ? (
                grouped ? (
                  groups.map((group) => {
                    const isCollapsed = collapsed.has(group.obj) && !forceOpen;
                    return (
                      <Fragment key={group.obj}>
                        <tr className="group-row">
                          <td className="col-select" />
                          <td colSpan={Math.max(1, visibleDefs.length)}>
                            <button
                              type="button"
                              className="group-toggle"
                              aria-expanded={!isCollapsed}
                              onClick={() => toggleCollapse(group.obj)}
                            >
                              <svg
                                className={`group-chevron${
                                  isCollapsed ? "" : " is-open"
                                }`}
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <polyline points="9 6 15 12 9 18" />
                              </svg>
                              <span className="group-name">{group.obj}</span>
                              <span className="group-meta">
                                {group.rows.length}{" "}
                                {plural(group.rows.length, [
                                  "строка",
                                  "строки",
                                  "строк",
                                ])}{" "}
                                · {shortNum(group.area)} м²
                              </span>
                              <span className="group-statuses">
                                {group.statuses.map(({ status, count }) => (
                                  <span
                                    key={status}
                                    className="group-status"
                                    title={`${status}: ${count}`}
                                  >
                                    <i
                                      className="stat-dot"
                                      style={{
                                        background: statusConf(status).color,
                                      }}
                                    />
                                    {count}
                                  </span>
                                ))}
                              </span>
                            </button>
                          </td>
                        </tr>
                        {isCollapsed
                          ? null
                          : group.rows.map((row) => (
                              <TableRow
                                key={rowKey(row)}
                                row={row}
                                defs={visibleDefs}
                                query={query}
                                maxByKey={maxByKey}
                                pinnedOffsets={pinnedOffsets}
                                rowIndex={rowIndexByKey.get(rowKey(row)) ?? 0}
                                selected={effectiveSelected.has(rowKey(row))}
                                onToggleSelect={toggleSelect}
                              />
                            ))}
                      </Fragment>
                    );
                  })
                ) : (
                  filteredData.map((row) => (
                    <TableRow
                      key={rowKey(row)}
                      row={row}
                      defs={visibleDefs}
                      query={query}
                      maxByKey={maxByKey}
                      pinnedOffsets={pinnedOffsets}
                      rowIndex={rowIndexByKey.get(rowKey(row)) ?? 0}
                      selected={effectiveSelected.has(rowKey(row))}
                      onToggleSelect={toggleSelect}
                    />
                  ))
                )
              ) : (
                <tr>
                  <td
                    colSpan={Math.max(1, visibleDefs.length + 1)}
                    className="empty-state"
                  >
                    <div className="empty-card">
                      <div className="empty-title">
                        Под фильтры ничего не подошло
                      </div>
                      <div className="empty-hint">
                        Снимите часть фильтров или очистите поиск — данные в
                        порядке.
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={resetAllFilters}
                      >
                        Сбросить фильтры
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot id="table-foot">
              {filteredData.length ? (
                <tr className="total-row">
                  <td className="col-select" />
                  {visibleDefs.map((def, index) => {
                    if (def.numeric) {
                      const left = pinnedOffsets.get(def.key);
                      return (
                        <td
                          key={def.key}
                          className={`${def.className}${
                            left !== undefined ? " is-pinned" : ""
                          }`}
                          style={left !== undefined ? { left } : undefined}
                        >
                          {showNum(sums.get(def.key))}
                        </td>
                      );
                    }
                    if (index === 0) {
                      return (
                        <th key={def.key} className={def.className} scope="row">
                          Итого · {filteredData.length}{" "}
                          {plural(filteredData.length, [
                            "строка",
                            "строки",
                            "строк",
                          ])}
                        </th>
                      );
                    }
                    return <td key={def.key} className={def.className} />;
                  })}
                </tr>
              ) : null}
            </tfoot>
          </table>
        </div>
        <div className="table-footer-bar">
          <label className="group-toggle-wrap">
            <input
              type="checkbox"
              checked={grouped}
              onChange={(event) => setGrouped(event.target.checked)}
            />
            Группировать по объекту
          </label>
          {sorts.length ? (
            <button
              type="button"
              className="link-btn"
              onClick={clearSort}
              title="Сбросить все ключи сортировки"
            >
              Сбросить сортировку ({sorts.length})
            </button>
          ) : null}
          {grouped && filteredData.length ? (
            <button
              type="button"
              className="link-btn"
              onClick={() =>
                setCollapsed(
                  collapsed.size
                    ? new Set()
                    : new Set(groups.map((group) => group.obj)),
                )
              }
            >
              {collapsed.size ? "Раскрыть все" : "Свернуть все"}
            </button>
          ) : null}
          <span className="table-footer-hint">
            Клавиатура: Tab → стрелки, Enter — ссылка, / — поиск
          </span>
        </div>
      </div>
    </div>
  );
}

function hasContext(
  filters: ReturnType<typeof useApp>["filters"],
  search: string,
  rawData: B0SRow[],
): boolean {
  if (search.trim()) return true;
  return FILTER_KEYS.some((key) => {
    const total = allValues(key, rawData).length;
    const selected = filters[key];
    return selected ? selected.size < total : false;
  });
}

function renderContextChips({
  filters,
  search,
  rawData,
  clearFilter,
  clearSearch,
  resetAllFilters,
}: {
  filters: ReturnType<typeof useApp>["filters"];
  search: string;
  rawData: B0SRow[];
  clearFilter: (key: FilterKey) => void;
  clearSearch: () => void;
  resetAllFilters: () => void;
}) {
  const chips = [];
  for (const key of FILTER_KEYS) {
    const all = allValues(key, rawData);
    const selected = filters[key];
    if (!selected || selected.size >= all.length) continue;
    const names = [...selected];
    const label =
      names.length <= 2 ? names.join(", ") : `${names.length} из ${all.length}`;
    chips.push(
      <button
        type="button"
        className="filter-chip"
        key={key}
        title={`Убрать фильтр «${FILTER_LABELS[key]}»`}
        onClick={() => clearFilter(key)}
      >
        {FILTER_LABELS[key]}: {label} <span aria-hidden="true">×</span>
      </button>,
    );
  }
  const query = search.trim();
  if (query) {
    chips.push(
      <button
        type="button"
        className="filter-chip"
        key="search"
        title="Очистить поиск"
        onClick={clearSearch}
      >
        Поиск: «{query}» <span aria-hidden="true">×</span>
      </button>,
    );
  }
  return (
    <>
      <span className="table-context-label">Выборка:</span>
      {chips}
      <button
        type="button"
        className="filter-chip filter-chip-reset"
        onClick={resetAllFilters}
      >
        Сбросить всё
      </button>
    </>
  );
}
