import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext";
import type { B0SRow, ColumnDef, FilterKey } from "../types/b0s";
import { FILTER_KEYS, FILTER_LABELS } from "../lib/config";
import { allValues, stageLabel } from "../lib/data";
import { isAbchRow, statusConf, STATUS_CONF } from "../lib/status";
import { fmt, plural, safeUrl, showNum, shortNum, escapeRegExp } from "../lib/utils";
import { exportSelection } from "../lib/excel";

function Highlight({ text }: { text: string }) {
  const { search } = useApp();
  const query = search.trim();
  if (!query) return <>{text}</>;
  const pattern = new RegExp(`(${escapeRegExp(query)})`, "gi");
  return (
    <>
      {text.split(pattern).map((part, index) =>
        part.toLowerCase() === query.toLowerCase() ? (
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
  children: React.ReactNode;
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

function ColumnsManager() {
  const { orderedDefs, visibleColumns, toggleColumn, reorderColumn } = useApp();
  const dragKey = useRef<string | null>(null);

  return (
    <div className="dnd-list" id="dnd-columns">
      {orderedDefs.map((col) => {
        const on = visibleColumns.has(col.key);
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
          </div>
        );
      })}
    </div>
  );
}

function SearchBox() {
  const { search, setSearch } = useApp();
  return (
    <input
      type="search"
      id="table-search"
      className="table-search"
      placeholder="Поиск по реестру…"
      aria-label="Поиск по реестру"
      autoComplete="off"
      value={search}
      onChange={(event) => setSearch(event.target.value)}
    />
  );
}

function Stats({ data }: { data: B0SRow[] }) {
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
      <div className="stat-line">
        <span className="stat-item">
          <b>{data.length}</b> {plural(data.length, ["строка", "строки", "строк"])}{" "}
          · <b>{objects}</b> {plural(objects, ["объект", "объекта", "объектов"])}{" "}
          · <b>{stages}</b> {plural(stages, ["этап", "этапа", "этапов"])} ·{" "}
          <b>{abch}</b> АБЧ
        </span>
      </div>
      <div className="stat-line">
        {order
          .filter((status) => statusCount.has(status))
          .map((status) => (
            <span className="stat-item" key={status}>
              <i
                className="stat-dot"
                style={{ background: statusConf(status).color }}
              />
              {status} <b>{statusCount.get(status)}</b>
            </span>
          ))}
      </div>
      <div className="stat-line">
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

function Cell({
  row,
  def,
}: {
  row: B0SRow;
  def: ColumnDef;
}) {
  const conf = statusConf(row.status);
  const value = row[def.key as keyof B0SRow];
  if (def.key === "obj") {
    const stage = stageLabel(row);
    return (
      <td data-label={def.label} className={def.className}>
        <div className="cell-stack">
          <div className="cell-title" title={row.obj}>
            <Highlight text={row.obj} />
          </div>
          <div className="cell-sub" title={stage}>
            <Highlight text={stage} />
          </div>
        </div>
      </td>
    );
  }
  if (def.key === "status") {
    return (
      <td data-label={def.label} className={def.className}>
        <span className={`status-badge ${conf.badge}`}>
          <Highlight text={row.status} />
        </span>
      </td>
    );
  }
  if (def.key === "rvText") {
    const href = row.rvLink ? safeUrl(row.rvLink) : "";
    return (
      <td data-label={def.label} className={def.className}>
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
  if (def.numeric) {
    return (
      <td
        data-label={def.label}
        className={def.className}
        style={{
          fontVariantNumeric: "tabular-nums",
          fontWeight: def.bold ? 600 : undefined,
        }}
      >
        {showNum(value)}
      </td>
    );
  }
  const muted = def.key === "source" || def.key === "damage" ? " cell-muted" : "";
  return (
    <td
      data-label={def.label}
      className={def.className + muted}
      title={String(value ?? "")}
    >
      <Highlight text={String(value ?? "")} />
    </td>
  );
}

export function TablePage() {
  const {
    rawData,
    filteredData,
    filters,
    setFilterValue,
    resetAllFilters,
    clearFilter,
    clearSearch,
    search,
    sort,
    sortTable,
    compact,
    setCompact,
    visibleDefs,
    describeFilters,
    showBVS,
    showToast,
  } = useApp();

  const [open, setOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Set<FilterKey | "columns">>(
    new Set(),
  );
  const [exporting, setExporting] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.body.classList.toggle("table-compact", compact);
    return () => document.body.classList.remove("table-compact");
  }, [compact]);

  useEffect(() => {
    document.body.classList.toggle("filters-open", open);
    return () => document.body.classList.remove("filters-open");
  }, [open]);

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

  const totalWidth = visibleDefs.reduce((sum, def) => sum + (def.w || 120), 0);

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

  const doExport = async () => {
    if (!filteredData.length) {
      showToast("Нет данных для экспорта", "warning");
      return;
    }
    setExporting(true);
    try {
      await exportSelection({
        filteredData,
        defs: visibleDefs,
        filtersDescription: describeFilters(),
        showBVS,
      });
      showToast("Экспорт готов", "success", 3000);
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
          const selected = filters[key];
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
                        checked={selected ? selected.has(value) : false}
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

        <div className={`filter-group${openGroups.has("columns") ? " open" : ""}`}>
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
            <ColumnsManager />
          </div>
        </div>
      </aside>

      <div className="table-container" id="main-table-container">
        <div className="table-header">
          <div className="table-title-block">
            <span className="table-title">
              Реестр объектов{" "}
              <span className="table-count" id="table-count">
                {filteredData.length} из {rawData.length}
              </span>
            </span>
            <Stats data={filteredData} />
          </div>
          <div className="table-actions">
            <SearchBox />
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
            <button
              className="btn btn-secondary btn-compact"
              id="btn-compact"
              type="button"
              aria-pressed={compact}
              title={
                compact
                  ? "Обычная высота строк"
                  : "Компактные строки: больше строк на экране"
              }
              onClick={() => setCompact(!compact)}
            >
              Компактно
            </button>
            <button
              className="btn btn-secondary"
              id="btn-export-excel"
              type="button"
              onClick={doExport}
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

        <div className="table-scroll">
          <table id="main-table" style={{ minWidth: `${totalWidth}px` }}>
            <colgroup id="main-table-cols">
              {visibleDefs.map((def) => (
                <col key={def.key} style={{ width: `${def.w || 120}px` }} />
              ))}
            </colgroup>
            <thead id="main-table-head">
              <tr>
                {visibleDefs.map((def) => {
                  const active = sort.col === def.key;
                  const ariaSort = active
                    ? sort.dir === 1
                      ? "ascending"
                      : "descending"
                    : "none";
                  const iconClass = active
                    ? sort.dir === 1
                      ? "sort-icon is-asc"
                      : "sort-icon is-desc"
                    : "sort-icon";
                  return (
                    <th
                      key={def.key}
                      className={`${def.className}${active ? " is-sorted" : ""}`}
                      data-sort={def.key}
                      tabIndex={0}
                      aria-sort={ariaSort}
                      onClick={() => sortTable(def.key)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        sortTable(def.key);
                      }}
                    >
                      <span className="th-label">{def.label}</span>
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
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody id="table-body">
              {filteredData.length ? (
                filteredData.map((row) => (
                  <tr key={`${row.__row}-${row.id}`}>
                    {visibleDefs.map((def) => (
                      <Cell key={def.key} row={row} def={def} />
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={Math.max(1, visibleDefs.length)}
                    className="empty-state"
                  >
                    Ничего не найдено. Измените фильтры.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot id="table-foot">
              {filteredData.length ? (
                <tr className="total-row">
                  {visibleDefs.map((def, index) => {
                    if (def.numeric) {
                      return (
                        <td key={def.key} className={def.className}>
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
