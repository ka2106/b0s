import { useMemo } from "react";
import { useApp } from "../context/AppContext";
import { BarChart } from "../components/BarChart";
import { MonthMatrixTable } from "../components/MonthMatrixTable";
import { stageLabel } from "../lib/data";
import { isAbchRow, STATUS_ORDER, statusConf } from "../lib/status";
import { fmt, plural, safeUrl } from "../lib/utils";
import type { B0SRow } from "../types/b0s";

function onActivate(handler: () => void) {
  return {
    onClick: handler,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      handler();
    },
  };
}

export function DashboardPage() {
  const {
    rawData: data,
    loading,
    loadError,
    drillDown,
    drillDownYear,
    navigate,
    applyObjectDeepLink,
    selectedYear,
    setSelectedYear,
  } = useApp();

  const model = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const currentYear = today.getFullYear();

    const objects = new Set(data.map((row) => row.obj).filter(Boolean));
    const abchCount = data.filter(isAbchRow).length;
    const stageCount = data.length - abchCount;

    const statusCounts = new Map<string, number>();
    data.forEach((row) => {
      const status = row.status || "Не указан";
      statusCounts.set(status, (statusCounts.get(status) || 0) + 1);
    });
    const statusRows = [...statusCounts.entries()].sort((a, b) => {
      const ia = STATUS_ORDER.indexOf(a[0]);
      const ib = STATUS_ORDER.indexOf(b[0]);
      if (ia === -1 && ib === -1) return b[1] - a[1];
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });

    const delivered = data.filter(
      (row) =>
        row.status === "Завершено" &&
        row.rvDate &&
        row.rvDate.getFullYear() === currentYear,
    );
    const deliveredArea = delivered.reduce((sum, row) => sum + row.areaBuild, 0);
    const deliveredObjects = new Set(delivered.map((row) => row.obj)).size;

    const remaining = data.filter(
      (row) =>
        row.status === "В работе" &&
        row.rvDate &&
        row.rvDate.getFullYear() === currentYear,
    );
    const remainingArea = remaining.reduce((sum, row) => sum + row.areaBuild, 0);
    const remainingObjects = new Set(remaining.map((row) => row.obj)).size;

    const upcoming = data
      .filter((row) => row.status === "В работе" && row.rvDate && row.rvDate >= today)
      .sort((a, b) => a.rvDate!.getTime() - b.rvDate!.getTime());

    let nearestText = "Нет запланированных";
    if (upcoming.length) {
      const nearest = upcoming[0];
      const days = Math.round((nearest.rvDate!.getTime() - today.getTime()) / 86400000);
      const when =
        days === 0
          ? "сегодня"
          : days === 1
            ? "завтра"
            : `через ${days} ${plural(days, ["день", "дня", "дней"])}`;
      nearestText = `${nearest.rvText || "—"} · ${
        stageLabel(nearest) || "этап"
      } · ${fmt(nearest.areaBuild)} м² · ${when}`;
    }

    const statusMap = new Map<string, number>();
    data.forEach((row) => {
      const add = row.status === "Отказ" ? row.areaFreeze : row.areaBuild;
      statusMap.set(row.status, (statusMap.get(row.status) || 0) + add);
    });
    const statuses = [...statusMap.keys()]
      .filter((status) => (statusMap.get(status) || 0) > 0)
      .sort((a, b) => {
        const ia = STATUS_ORDER.indexOf(a);
        const ib = STATUS_ORDER.indexOf(b);
        if (ia !== -1 || ib !== -1) {
          if (ia === -1) return 1;
          if (ib === -1) return -1;
          return ia - ib;
        }
        return String(a).localeCompare(String(b), "ru");
      });
    const maxStatusArea = Math.max(1, ...statuses.map((s) => statusMap.get(s) || 0));

    const yearMap: Record<string, number> = { Ранее: 0, Далее: 0 };
    data.forEach((row) => {
      if (!row.rvDate) return;
      const year = row.rvDate.getFullYear();
      if (year < 2024) yearMap["Ранее"] += row.areaBuild;
      else if (year <= currentYear)
        yearMap[year] = (yearMap[year] || 0) + row.areaBuild;
      else yearMap["Далее"] += row.areaBuild;
    });
    const sortedYears = Object.keys(yearMap).sort((a, b) => {
      if (a === "Ранее") return -1;
      if (b === "Ранее") return 1;
      if (a === "Далее") return 1;
      if (b === "Далее") return -1;
      return Number(a) - Number(b);
    });
    const maxYearArea = Math.max(1, ...sortedYears.map((year) => yearMap[year]));

    const sortedByDate = data
      .filter((row) => row.rvDate)
      .sort((a, b) => a.rvDate!.getTime() - b.rvDate!.getTime());
    const recent = sortedByDate
      .filter((row) => row.status === "Завершено" && row.rvDate! <= today)
      .sort((a, b) => b.rvDate!.getTime() - a.rvDate!.getTime())
      .slice(0, 5);

    return {
      currentYear,
      objects: objects.size,
      abchCount,
      stageCount,
      statusRows,
      deliveredArea,
      deliveredObjects,
      remainingArea,
      remainingObjects,
      upcoming,
      nearest: upcoming[0] || null,
      nearestText,
      statuses,
      statusMap,
      maxStatusArea,
      sortedYears,
      yearMap,
      maxYearArea,
      recent,
    };
  }, [data]);

  if (!data.length && loading) {
    return (
      <div
        id="dashboard-loading"
        role="status"
        aria-live="polite"
        style={{
          textAlign: "center",
          padding: 60,
          fontSize: 16,
          color: "var(--text-muted)",
        }}
      >
        Загружаю данные...
      </div>
    );
  }

  if (!data.length && loadError) {
    return (
      <div className="chart-card">
        <span className="load-error">
          Не удалось загрузить данные: {loadError}
        </span>
      </div>
    );
  }

  const statusTotal = model.statusRows.reduce((sum, [, count]) => sum + count, 0) || 1;
  const deliveredObjectsText = `${model.deliveredObjects} ${plural(
    model.deliveredObjects,
    ["объект", "объекта", "объектов"],
  )}`;
  const remainingObjectsText = `${model.remainingObjects} ${plural(
    model.remainingObjects,
    ["объект", "объекта", "объектов"],
  )}`;

  const allObjectsTitle =
    `Объектов: ${model.objects}, этапов: ${model.stageCount}, АБЧ: ${model.abchCount}` +
    ` · статусы этапов — ${model.statusRows
      .map(([status, count]) => `${status}: ${count}`)
      .join(", ")}`;

  const deliveryItem = (row: B0SRow, type: "future" | "past") => {
    const href = row.rvLink ? safeUrl(row.rvLink) : "";
    return (
      <div className={`delivery-item ${type}`} key={`${row.__row}-${row.stage}`}>
        <div className="delivery-date">
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="delivery-link"
            >
              {row.rvText || "Ссылка"}
            </a>
          ) : (
            row.rvText || "—"
          )}
        </div>
        <div className="delivery-obj">
          <div className="delivery-org">{row.obj}</div>
          <div className="delivery-stage">{stageLabel(row) || "—"}</div>
        </div>
        <div className="delivery-area">{fmt(row.areaBuild)}</div>
      </div>
    );
  };

  return (
    <>
      <div className="dashboard-grid">
        <div
          className="kpi-card blue"
          data-drill="all"
          role="button"
          tabIndex={0}
          title={allObjectsTitle}
          {...onActivate(() => drillDown("all"))}
        >
          <div className="kpi-label">Всего объектов</div>
          <div className="kpi-value">{model.objects}</div>
          <div className="kpi-stages">
            <span>
              <b>{model.stageCount}</b>{" "}
              {plural(model.stageCount, ["этап", "этапа", "этапов"])}
            </span>
            <span>
              <b>{model.abchCount}</b> АБЧ
            </span>
          </div>
          <div
            className="kpi-status-bar"
            role="img"
            aria-label="Распределение этапов по статусам"
          >
            {model.statusRows.map(([status, count]) => (
              <span
                key={status}
                style={{
                  width: `${(count / statusTotal) * 100}%`,
                  background: statusConf(status).color,
                }}
                title={`${status}: ${count}`}
              />
            ))}
          </div>
          <ul className="kpi-status-list" aria-label="Этапы по статусам">
            {model.statusRows.map(([status, count]) => (
              <li key={status}>
                <i style={{ background: statusConf(status).color }} />
                <span>{status}</span>
                <b>{count}</b>
              </li>
            ))}
          </ul>
        </div>

        <div
          className="kpi-card green"
          data-drill="delivered"
          role="button"
          tabIndex={0}
          {...onActivate(() => drillDown("delivered"))}
        >
          <div className="kpi-label">
            Сдано в {model.currentYear} г.
          </div>
          <div className="kpi-value">{fmt(model.deliveredArea)}</div>
          <div className="kpi-sub">{deliveredObjectsText}</div>
        </div>

        <div
          className="kpi-card orange"
          data-drill="remaining"
          role="button"
          tabIndex={0}
          {...onActivate(() => drillDown("remaining"))}
        >
          <div className="kpi-label">
            Осталось сдать в {model.currentYear} г.
          </div>
          <div className="kpi-value">{fmt(model.remainingArea)}</div>
          <div className="kpi-sub">{remainingObjectsText}</div>
        </div>

        <div className="kpi-card purple">
          <div className="kpi-label">Ближайший к сдаче</div>
          <div
            className="kpi-value"
            style={{
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {model.nearest ? model.nearest.obj || "—" : "—"}
          </div>
          <div className="kpi-sub">{model.nearestText}</div>
        </div>
      </div>

      <div className="charts-row">
        <div className="chart-card">
          <h3 className="chart-title">Распределение площадей по статусам</h3>
          <BarChart
            items={model.statuses.map((status) => {
              const area = model.statusMap.get(status) || 0;
              return {
                label: status,
                value: area,
                percent: (area / model.maxStatusArea) * 100,
                color: statusConf(status).color,
              };
            })}
          />
        </div>
        <div className="chart-card">
          <h3 className="chart-title">Сдача площадей</h3>
          <BarChart
            items={model.sortedYears.map((year) => {
              const area = model.yearMap[year];
              return {
                label: year,
                value: area,
                percent: (area / model.maxYearArea) * 100,
                color: "var(--accent)",
                onClick: () => drillDownYear(year),
              };
            })}
          />
        </div>
      </div>

      <MonthMatrixTable
        data={data}
        selectedYear={selectedYear}
        onYearChange={setSelectedYear}
        onObjectClick={(obj) => {
          navigate("table");
          applyObjectDeepLink(obj);
        }}
      />

      <div className="charts-row">
        <div className="chart-card">
          <h3 className="chart-title">Ближайшие к сдаче объекты</h3>
          <div className="delivery-list">
            {model.upcoming.length
              ? model.upcoming.slice(0, 5).map((row) => deliveryItem(row, "future"))
              : <div className="empty-state">Нет данных</div>}
          </div>
        </div>
        <div className="chart-card">
          <h3 className="chart-title">Последние сданные объекты</h3>
          <div className="delivery-list">
            {model.recent.length
              ? model.recent.map((row) => deliveryItem(row, "past"))
              : <div className="empty-state">Нет данных</div>}
          </div>
        </div>
      </div>
    </>
  );
}
