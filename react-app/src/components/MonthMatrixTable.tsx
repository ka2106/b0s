import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { B0SRow } from "../types/b0s";
import { stageLabel } from "../lib/data";
import { fmt, safeUrl } from "../lib/utils";

const MONTHS_RU = [
  "январь",
  "февраль",
  "март",
  "апрель",
  "май",
  "июнь",
  "июль",
  "август",
  "сентябрь",
  "октябрь",
  "ноябрь",
  "декабрь",
];

interface MonthMatrixTableProps {
  data: B0SRow[];
  selectedYear: number;
  onYearChange: (year: number) => void;
  onObjectClick?: (obj: string) => void;
}

export function MonthMatrixTable({
  data,
  selectedYear,
  onYearChange,
  onObjectClick,
}: MonthMatrixTableProps) {
  const [openTip, setOpenTip] = useState<string | null>(null);

  const years = useMemo(() => {
    const set = new Set<number>();
    data.forEach((row) => {
      if (row.rvDate) set.add(row.rvDate.getFullYear());
    });
    set.add(new Date().getFullYear());
    return [...set].sort((a, b) => b - a);
  }, [data]);

  const year = useMemo(() => {
    const fallback = new Date().getFullYear();
    return years.includes(selectedYear)
      ? selectedYear
      : years.includes(fallback)
        ? fallback
        : years[0];
  }, [selectedYear, years]);

  useEffect(() => {
    if (year !== selectedYear) onYearChange(year);
  }, [year, selectedYear, onYearChange]);

  const rows = useMemo(() => {
    const yearData = data.filter(
      (row) => row.rvDate && row.rvDate.getFullYear() === year,
    );
    const byObject = new Map<
      string,
      { obj: string; months: number[]; total: number; items: B0SRow[] }
    >();
    yearData.forEach((row) => {
      if (!byObject.has(row.obj)) {
        byObject.set(row.obj, {
          obj: row.obj,
          months: Array(12).fill(0),
          total: 0,
          items: [],
        });
      }
      const entry = byObject.get(row.obj)!;
      entry.months[row.rvDate!.getMonth()] += row.areaBuild;
      entry.total += row.areaBuild;
      entry.items.push(row);
    });
    return [...byObject.values()].sort((a, b) =>
      a.obj.localeCompare(b.obj, "ru"),
    );
  }, [data, year]);

  const maxCell = useMemo(() => {
    let max = 0;
    rows.forEach((row) =>
      row.months.forEach((value) => {
        if (value > max) max = value;
      }),
    );
    return max;
  }, [rows]);

  const monthTotals = useMemo(
    () =>
      Array.from({ length: 12 }, (_, month) =>
        rows.reduce((sum, row) => sum + row.months[month], 0),
      ),
    [rows],
  );
  const grandTotal = useMemo(
    () => monthTotals.reduce((sum, value) => sum + value, 0),
    [monthTotals],
  );

  const toggleTip = (key: string) => {
    setOpenTip((current) => (current === key ? null : key));
  };

  useEffect(() => {
    if (!openTip) return;
    const close = () => setOpenTip(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenTip(null);
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [openTip]);

  const openObject = (obj: string) => {
    setOpenTip(null);
    onObjectClick?.(obj);
  };

  return (
    <div className="chart-card month-matrix" style={{ marginBottom: 24 }}>
      <div className="year-controls">
        <h3 className="chart-title" style={{ margin: 0 }}>
          Сдача площадей по месяцам
        </h3>
        <div className="year-controls-right">
          <span className="month-matrix-hint">
            цвет ячейки — доля от максимума, клик — состав сдачи
          </span>
          <select
            className="year-select"
            id="year-select"
            aria-label="Год сдачи площадей"
            value={year}
            onChange={(event) => onYearChange(Number(event.target.value))}
          >
            {years.map((value) => (
              <option key={value} value={value}>
                {value} год
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="year-table-wrap">
        <table className="year-table" id="year-table">
          {rows.length ? (
            <>
              <thead>
                <tr>
                  <th className="text-left obj-col">
                    Сдача площадей, {year} год
                  </th>
                  {MONTHS_RU.map((month, index) => (
                    <th
                      key={month}
                      className={`text-center${index % 3 === 2 ? " q-end" : ""}`}
                    >
                      {month}
                    </th>
                  ))}
                  <th className="text-right total-col">всего:</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.obj}>
                    <td className="obj-col">
                      {onObjectClick ? (
                        <button
                          type="button"
                          className="obj-drill"
                          title="Показать объект в реестре"
                          onClick={() => openObject(row.obj)}
                        >
                          {row.obj}
                        </button>
                      ) : (
                        row.obj
                      )}
                    </td>
                    {row.months.map((value, month) => {
                      const quarterEnd = month % 3 === 2;
                      if (!value) {
                        return (
                          <td
                            key={month}
                            className={quarterEnd ? "q-end" : undefined}
                          />
                        );
                      }
                      const items = row.items.filter(
                        (item) => item.rvDate!.getMonth() === month,
                      );
                      const unique: B0SRow[] = [];
                      const seen = new Set<string>();
                      items.forEach((item) => {
                        const key = `${item.stage}|${item.rvText}|${item.rvLink}`;
                        if (!seen.has(key)) {
                          seen.add(key);
                          unique.push(item);
                        }
                      });
                      const isDelivered = items.every((item) =>
                        ["Завершено", "Утрачен", "Поврежден"].includes(
                          item.status,
                        ),
                      );
                      const firstHref = items[0].rvLink
                        ? safeUrl(items[0].rvLink)
                        : "";
                      const tipKey = `${row.obj}|${month}`;
                      const heat = maxCell ? value / maxCell : 0;
                      return (
                        <td
                          key={month}
                          className={`is-filled${quarterEnd ? " q-end" : ""}`}
                          style={{ "--heat": heat } as CSSProperties}
                        >
                          <div
                            className={`tooltip-wrap${
                              openTip === tipKey ? " tip-open" : ""
                            }`}
                            role="button"
                            tabIndex={0}
                            aria-expanded={openTip === tipKey}
                            aria-haspopup="dialog"
                            aria-label={`${row.obj}, ${MONTHS_RU[month]}: ${fmt(value)} м²`}
                            onClick={(event) => {
                              if ((event.target as HTMLElement).closest("a"))
                                return;
                              event.stopPropagation();
                              toggleTip(tipKey);
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ")
                                return;
                              event.preventDefault();
                              toggleTip(tipKey);
                            }}
                          >
                            <span
                              className={
                                isDelivered ? "text-delivered" : "text-planned"
                              }
                            >
                              {firstHref ? (
                                <a
                                  href={firstHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="cell-link"
                                >
                                  {fmt(value)}
                                </a>
                              ) : (
                                fmt(value)
                              )}
                            </span>
                            <div className="tooltip-text" role="dialog">
                              {unique.map((item) => {
                                const href = item.rvLink
                                  ? safeUrl(item.rvLink)
                                  : "";
                                return (
                                  <div
                                    key={`${item.stage}|${item.rvText}|${item.rvLink}`}
                                  >
                                    {stageLabel(item) ||
                                      item.stage ||
                                      "—"}{" "}
                                    | РВ: {item.rvText || "—"}
                                    {href ? (
                                      <>
                                        {" "}
                                        <a
                                          href={href}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="tooltip-link"
                                        >
                                          Ссылка
                                        </a>
                                      </>
                                    ) : null}
                                  </div>
                                );
                              })}
                              {onObjectClick ? (
                                <button
                                  type="button"
                                  className="tooltip-drill"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    openObject(row.obj);
                                  }}
                                >
                                  Показать объект в реестре →
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                    <td className="text-right total-col">{fmt(row.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="year-total-row">
                  <th scope="row" className="obj-col">
                    Итого за {year}
                  </th>
                  {monthTotals.map((value, month) => (
                    <td
                      key={month}
                      className={`text-right${month % 3 === 2 ? " q-end" : ""}`}
                    >
                      {value ? fmt(value) : ""}
                    </td>
                  ))}
                  <td className="text-right total-col">{fmt(grandTotal)}</td>
                </tr>
              </tfoot>
            </>
          ) : (
            <tbody>
              <tr>
                <td colSpan={14} className="empty-state">
                  <div className="empty-card empty-card-inline">
                    <div className="empty-title">Нет сдачи в {year} году</div>
                    <div className="empty-hint">
                      Выберите другой год — в остальные годы данные есть.
                    </div>
                  </div>
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </div>
    </div>
  );
}
