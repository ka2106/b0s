import { useEffect, useMemo, useState } from "react";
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
}

export function MonthMatrixTable({
  data,
  selectedYear,
  onYearChange,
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

  const toggleTip = (key: string) => {
    setOpenTip((current) => (current === key ? null : key));
  };

  useEffect(() => {
    if (!openTip) return;
    const close = () => setOpenTip(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [openTip]);

  return (
    <div className="chart-card" style={{ marginBottom: 24 }}>
      <div className="year-controls">
        <h3 className="chart-title" style={{ margin: 0 }}>
          Сдача площадей по месяцам
        </h3>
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
      <div className="year-table-wrap">
        <table className="year-table" id="year-table">
          {rows.length ? (
            <>
              <thead>
                <tr>
                  <th className="text-left">Сдача площадей, {year} год</th>
                  {MONTHS_RU.map((month) => (
                    <th key={month} className="text-center">
                      {month}
                    </th>
                  ))}
                  <th className="text-right">всего:</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.obj}>
                    <td>{row.obj}</td>
                    {row.months.map((value, month) => {
                      if (!value) return <td key={month} />;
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
                      return (
                        <td key={month}>
                          <div
                            className={`tooltip-wrap${
                              openTip === tipKey ? " tip-open" : ""
                            }`}
                            tabIndex={0}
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
                            <div className="tooltip-text">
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
                            </div>
                          </div>
                        </td>
                      );
                    })}
                    <td className="text-right">{fmt(row.total)}</td>
                  </tr>
                ))}
              </tbody>
            </>
          ) : (
            <tbody>
              <tr>
                <td className="empty-state">Нет данных за {year} год</td>
              </tr>
            </tbody>
          )}
        </table>
      </div>
    </div>
  );
}
