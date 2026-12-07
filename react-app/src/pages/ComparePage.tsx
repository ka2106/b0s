import { useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext";
import { CONFIG } from "../lib/config";
import { loadGoogleSheet } from "../lib/gviz";
import { readXlsx, downloadCompareXlsx } from "../lib/excel";
import {
  compareModeLabels,
  compareSources,
  inspectSource,
  rowSearch,
} from "../lib/compare";
import type {
  CellValue,
  CompareResult,
  CompareSource,
} from "../types/b0s";
import { fmt, plural } from "../lib/utils";

type CompareMode = "g_vs_x" | "x_vs_x";
type StatusType = "muted" | "success" | "warning" | "error";
type PanelKey = "changes" | "only_x" | "only_g" | "fuzzy";

interface StatusState {
  text: string;
  type: StatusType;
}

function statusColor(type: StatusType): string {
  if (type === "error") return "var(--danger)";
  if (type === "warning") return "var(--warning)";
  if (type === "success") return "var(--success)";
  return "var(--text-muted)";
}

const asText = (value: CellValue | undefined): string =>
  value === null || value === undefined ? "" : String(value);

function Show({
  value,
  className,
}: {
  value: CellValue | undefined;
  className?: string;
}) {
  if (value === null || value === undefined || value === "") {
    return <span className={className}>—</span>;
  }
  return <span className={className}>{String(value)}</span>;
}

export function ComparePage() {
  const { showToast } = useApp();
  const [mode, setMode] = useState<CompareMode>("g_vs_x");
  const [left, setLeft] = useState<CompareSource | null>(null);
  const [right, setRight] = useState<CompareSource | null>(null);
  const [result, setResult] = useState<CompareResult | null>(null);
  const [showReport, setShowReport] = useState(false);

  const [sheetId, setSheetId] = useState(CONFIG.sheetId);
  const [sheetName, setSheetName] = useState(CONFIG.sheetName);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [leftReading, setLeftReading] = useState(false);
  const [rightReading, setRightReading] = useState(false);
  const [leftFileName, setLeftFileName] = useState("");
  const [rightFileName, setRightFileName] = useState("");
  const [leftStatus, setLeftStatus] = useState<StatusState | null>(null);
  const [rightStatus, setRightStatus] = useState<StatusState | null>(null);

  const [activePanel, setActivePanel] = useState<PanelKey>("changes");
  const [queries, setQueries] = useState<Record<string, string>>({});

  const leftInputRef = useRef<HTMLInputElement>(null);
  const rightInputRef = useRef<HTMLInputElement>(null);

  const labels = compareModeLabels(mode);
  const google = mode === "g_vs_x";

  const resetMode = (next: CompareMode) => {
    setMode(next);
    setLeft(null);
    setRight(null);
    setResult(null);
    setShowReport(false);
    setLeftStatus(null);
    setRightStatus(null);
    setLeftFileName("");
    setRightFileName("");
    setQueries({});
    setActivePanel("changes");
    if (leftInputRef.current) leftInputRef.current.value = "";
    if (rightInputRef.current) rightInputRef.current.value = "";
  };

  const applySource = (
    side: "left" | "right",
    source: CompareSource,
    setStatus: (status: StatusState | null) => void,
  ) => {
    const inspect = inspectSource(source);
    const next = { ...source, inspect };
    if (side === "left") setLeft(next);
    else setRight(next);

    if (!inspect.ok) {
      setStatus({
        text: `✕ Не хватает колонок: ${inspect.missingRequired.join(", ")}`,
        type: "error",
      });
    } else if (inspect.missingOptional.length) {
      setStatus({
        text: `✓ строк: ${source.rows.length}. Не сравниваются: ${inspect.missingOptional.join(
          ", ",
        )}`,
        type: "warning",
      });
    } else {
      setStatus({ text: `✓ строк: ${source.rows.length}`, type: "success" });
    }
  };

  const runReady =
    Boolean(left?.inspect?.ok) && Boolean(right?.inspect?.ok);

  const run = () => {
    if (!left || !right) return;
    const outcome = compareSources(left, right);
    if (outcome.missing) {
      showToast(
        "Не хватает обязательных колонок: " + outcome.missing.join(", "),
        "error",
        8000,
      );
      return;
    }
    if (!outcome.result) return;
    setResult(outcome.result);
    setShowReport(true);
    setActivePanel("changes");
    setQueries({});
  };

  const loadGoogle = async () => {
    const id = sheetId.trim();
    const name = sheetName.trim() || "data";
    if (!id) {
      showToast("Укажите ID таблицы", "warning");
      return;
    }
    setGoogleLoading(true);
    setLeftStatus({ text: "Загрузка...", type: "muted" });
    try {
      const data = await loadGoogleSheet(id, name);
      applySource("left", { ...data, type: "google" }, setLeftStatus);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(error);
      setLeft(null);
      setLeftStatus({ text: "Ошибка: " + message, type: "error" });
      showToast("Не удалось загрузить Google Sheets: " + message, "error", 7000);
    } finally {
      setGoogleLoading(false);
    }
  };

  const readFile = async (
    side: "left" | "right",
    file: File,
    setStatus: (status: StatusState | null) => void,
  ) => {
    if (side === "left") {
      setLeftFileName(file.name);
      setLeftReading(true);
    } else {
      setRightFileName(file.name);
      setRightReading(true);
    }
    setStatus({ text: "Чтение файла...", type: "muted" });
    try {
      const data = await readXlsx(file, ["data", "Data", "Данные"]);
      applySource(side, { ...data, type: "excel" }, setStatus);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(error);
      if (side === "left") setLeft(null);
      else setRight(null);
      setStatus({ text: "Ошибка чтения файла: " + message, type: "error" });
      showToast("Не удалось прочитать Excel: " + message, "error", 7000);
    } finally {
      if (side === "left") setLeftReading(false);
      else setRightReading(false);
    }
  };

  const downloadReport = async () => {
    if (!result) return;
    try {
      await downloadCompareXlsx(result, labels.left, labels.right);
      showToast("Отчёт сохранён", "success", 3000);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(error);
      showToast("Не удалось сформировать отчёт: " + message, "error", 7000);
    }
  };

  const meta = useMemo(() => {
    if (!result) return "";
    const parts = [
      `Режим: ${labels.left} ↔ ${labels.right}`,
      `строк: ${result.gRows.length} / ${result.xRows.length}`,
    ];
    if (result.skipped.length) parts.push(`не сравнивались: ${result.skipped.join(", ")}`);
    return parts.join(" · ");
  }, [labels.left, labels.right, result]);

  const tabs = useMemo(() => {
    if (!result) return [];
    const list: { key: PanelKey; label: string; count: number }[] = [
      { key: "changes", label: "Изменения", count: result.changes.length },
      { key: "only_x", label: `Только в ${labels.right}`, count: result.onlyX.length },
      { key: "only_g", label: `Только в ${labels.left}`, count: result.onlyG.length },
    ];
    if (result.fuzzy.length) {
      list.push({
        key: "fuzzy",
        label: "Приблизительные пары",
        count: result.fuzzy.length,
      });
    }
    return list;
  }, [labels.left, labels.right, result]);

  return (
    <>
      <div className="mode-selector">
        <div
          className="mode-slider"
          id="mode-slider"
          style={{
            transform: `translateX(${google ? 0 : 100}%)`,
          }}
        />
        <label>
          <input
            type="radio"
            name="compare-mode"
            value="g_vs_x"
            checked={google}
            onChange={() => resetMode("g_vs_x")}
          />
          <span>Google ↔ Excel</span>
        </label>
        <label>
          <input
            type="radio"
            name="compare-mode"
            value="x_vs_x"
            checked={!google}
            onChange={() => resetMode("x_vs_x")}
          />
          <span>Excel ↔ Excel</span>
        </label>
      </div>

      <div id="compare-upload-screen" hidden={showReport}>
        <div className="upload-grid">
          <div className="card" id="card-left">
            <div className="card-header">
              <div className={`card-icon ${google ? "g" : "x"}`} id="left-icon">
                {google ? "G" : "X"}
              </div>
              <div className="card-title" id="left-title">
                {google ? "Google Sheets" : "Excel-файл (старый)"}
              </div>
            </div>

            {google ? (
              <div id="google-fields">
                <div className="field">
                  <label className="field-label">Sheet ID</label>
                  <input
                    type="text"
                    id="gsheet-id-comp"
                    value={sheetId}
                    onChange={(event) => setSheetId(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field-label">Имя листа</label>
                  <input
                    type="text"
                    id="gsheet-name-comp"
                    value={sheetName}
                    onChange={(event) => setSheetName(event.target.value)}
                  />
                </div>
                <button
                  className="btn btn-primary btn-full"
                  id="btn-load-g-comp"
                  type="button"
                  style={{ marginBottom: 10 }}
                  onClick={loadGoogle}
                  disabled={googleLoading}
                >
                  Загрузить из Google Sheets
                </button>
                {leftStatus ? (
                  <div
                    id="status-g-comp"
                    style={{
                      fontSize: 12,
                      color: statusColor(leftStatus.type),
                      minHeight: 18,
                      marginBottom: 10,
                    }}
                  >
                    {leftStatus.text}
                  </div>
                ) : null}
                <div className="divider">или загрузите файл</div>
              </div>
            ) : null}

            <label
              className="drop-zone"
              id="dz-left-comp"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const file = event.dataTransfer.files?.[0];
                if (file) void readFile("left", file, setLeftStatus);
              }}
            >
              <input
                type="file"
                id="file-left-comp"
                accept=".xlsx"
                ref={leftInputRef}
                disabled={leftReading}
                onClick={(event) => {
                  event.currentTarget.value = "";
                }}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readFile("left", file, setLeftStatus);
                }}
              />
              <div style={{ fontSize: 24, marginBottom: 8 }}>📄</div>
              <div className="drop-text">
                Перетащите <strong>.xlsx</strong> или нажмите
              </div>
              <div className="drop-filename" id="fn-left-comp">
                {leftFileName}
              </div>
            </label>

            {!google && leftStatus ? (
              <div
                id="status-g-comp"
                style={{
                  fontSize: 12,
                  color: statusColor(leftStatus.type),
                  minHeight: 18,
                  marginTop: 10,
                }}
              >
                {leftStatus.text}
              </div>
            ) : null}
          </div>

          <div className="card" id="card-right">
            <div className="card-header">
              <div className="card-icon x" id="right-icon">
                X
              </div>
              <div className="card-title" id="right-title">
                {google ? "Excel-файл" : "Excel-файл (новый)"}
              </div>
            </div>
            <label
              className="drop-zone"
              id="dz-right-comp"
              style={{ marginTop: 2 }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const file = event.dataTransfer.files?.[0];
                if (file) void readFile("right", file, setRightStatus);
              }}
            >
              <input
                type="file"
                id="file-right-comp"
                accept=".xlsx"
                ref={rightInputRef}
                disabled={rightReading}
                onClick={(event) => {
                  event.currentTarget.value = "";
                }}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readFile("right", file, setRightStatus);
                }}
              />
              <div style={{ fontSize: 24, marginBottom: 8 }}>📄</div>
              <div className="drop-text">
                Перетащите <strong>.xlsx</strong> или нажмите
              </div>
              <div className="drop-filename" id="fn-right-comp">
                {rightFileName}
              </div>
            </label>
            {rightStatus ? (
              <div
                id="status-x-comp"
                style={{
                  fontSize: 12,
                  color: statusColor(rightStatus.type),
                  minHeight: 18,
                  marginTop: 10,
                }}
              >
                {rightStatus.text}
              </div>
            ) : null}
          </div>
        </div>

        <div style={{ textAlign: "center", padding: "8px 0" }}>
          <button
            className="btn btn-primary btn-lg"
            id="btn-run-comp"
            type="button"
            disabled={!runReady}
            onClick={run}
          >
            Сравнить данные
          </button>
        </div>
      </div>

      <div id="compare-report-screen" hidden={!showReport}>
        {result ? (
          <>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: 24,
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>
                  Результат сравнения
                </h2>
                <p
                  style={{
                    color: "var(--text-muted)",
                    fontSize: 13,
                    margin: "6px 0 0",
                  }}
                  id="compare-meta"
                >
                  {meta}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="btn btn-secondary"
                  id="btn-back-comp"
                  type="button"
                  onClick={() => setShowReport(false)}
                >
                  ← Назад
                </button>
                <button
                  className="btn btn-primary"
                  id="btn-dl-comp"
                  type="button"
                  onClick={downloadReport}
                >
                  Скачать Excel
                </button>
              </div>
            </div>

            <div className="summary">
              <div className="stat">
                <div className="stat-label">{labels.left}</div>
                <div className="stat-value">{result.gRows.length}</div>
                <div className="stat-detail">строк</div>
              </div>
              <div className="stat">
                <div className="stat-label">{labels.right}</div>
                <div className="stat-value">{result.xRows.length}</div>
                <div className="stat-detail">строк</div>
              </div>
              <div className="stat yellow">
                <div className="stat-label">Изменений</div>
                <div className="stat-value">{result.changes.length}</div>
                <div className="stat-detail">
                  {plural(result.changes.length, ["ячейка", "ячейки", "ячеек"])}
                </div>
              </div>
              <div className="stat blue">
                <div className="stat-label">Приблизительных пар</div>
                <div className="stat-value">{result.fuzzy.length}</div>
                <div className="stat-detail">сопоставлено по порядку</div>
              </div>
              <div className="stat green">
                <div className="stat-label">Только в {labels.right}</div>
                <div className="stat-value">{result.onlyX.length}</div>
                <div className="stat-detail">добавлено</div>
              </div>
              <div className="stat red">
                <div className="stat-label">Только в {labels.left}</div>
                <div className="stat-value">{result.onlyG.length}</div>
                <div className="stat-detail">удалено</div>
              </div>
            </div>

            <div className="tabs" id="compare-tabs" role="tablist">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  className={`tab${activePanel === tab.key ? " active" : ""}`}
                  role="tab"
                  aria-selected={activePanel === tab.key}
                  data-tab={tab.key}
                  type="button"
                  onClick={() => setActivePanel(tab.key)}
                >
                  {tab.label}
                  <span className="tab-count">{tab.count}</span>
                </button>
              ))}
            </div>

            {tabs.map((tab) => (
              <ComparePanel
                key={tab.key}
                panel={tab.key}
                result={result}
                query={queries[tab.key] || ""}
                onQuery={(value) =>
                  setQueries((prev) => ({ ...prev, [tab.key]: value }))
                }
                hidden={activePanel !== tab.key}
              />
            ))}
          </>
        ) : null}
      </div>
    </>
  );
}

function ComparePanel({
  panel,
  result,
  query,
  onQuery,
  hidden,
}: {
  panel: PanelKey;
  result: CompareResult;
  query: string;
  onQuery: (value: string) => void;
  hidden: boolean;
}) {
  const headers: Record<PanelKey, string[]> = {
    changes: ["ID", "ФО", "Объект", "Этап", "Поле", "Было", "Стало"],
    only_x: ["ID", "ФО", "Объект", "Этап", "Статус", "Общая", "Строит."],
    only_g: ["ID", "ФО", "Объект", "Этап", "Статус", "Общая", "Строит."],
    fuzzy: [
      "ID",
      "ФО",
      "Объект",
      "Этап слева",
      "Этап справа",
      "Статус слева",
      "Статус справа",
    ],
  };

  const q = query.trim().toLowerCase();

  if (panel === "changes") {
    const list = result.changes.filter(
      (row) => !q || row.__search.includes(q),
    );
    let prevKey: string | null = null;
    return (
      <div className={`panel${hidden ? " hidden" : ""}`} id={`panel-${panel}`} role="tabpanel">
        <div className="toolbar">
          <input
            className="filter"
            id={`f-${panel}`}
            placeholder="Поиск..."
            aria-label="Поиск по таблице"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
          <span className="row-count" id={`c-${panel}`}>
            {list.length} из {result.changes.length}
          </span>
        </div>
        <div className="table-wrap">
          <table id={`t-${panel}`}>
            <thead>
              <tr>
                {headers.changes.map((header) => (
                  <th key={header}>{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.length ? (
                list.map((row, index) => {
                  const key = `${row.id}|${asText(row.obj)}|${asText(row.stage_new)}`;
                  const grouped = key === prevKey;
                  prevKey = key;
                  const muted = grouped ? "muted-text" : "";
                  return (
                    <tr key={`${row.id}-${row.field}-${index}`}>
                      <td className={muted}>{asText(row.id)}</td>
                      <td className={muted}>{asText(row.fo)}</td>
                      <td className={muted}>
                        {asText(row.obj)}
                        {row.match === "fuzzy" ? (
                          <span
                            className="match-badge"
                            title="Сопоставлено приблизительно"
                          >
                            ≈
                          </span>
                        ) : null}
                      </td>
                      <td className={muted}>
                        {row.field === "Этап" ? (
                          <>
                            <span className="old-val">
                              {asText(row.stage_old)}
                            </span>{" "}
                            →{" "}
                            <span className="new-val">
                              {asText(row.stage_new)}
                            </span>
                          </>
                        ) : grouped ? null : (
                          asText(row.stage_new) || asText(row.stage_old)
                        )}
                      </td>
                      <td>
                        <strong>{row.field}</strong>
                      </td>
                      <td>
                        <Show value={row.old} className="old-val" />
                      </td>
                      <td>
                        <Show value={row.new} className="new-val" />
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="empty-state">
                    Изменений не найдено
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (panel === "fuzzy") {
    const list = result.fuzzy.filter(
      ([g, x]) =>
        !q || (rowSearch(g) + " " + rowSearch(x)).includes(q),
    );
    return (
      <div className={`panel${hidden ? " hidden" : ""}`} id={`panel-${panel}`} role="tabpanel">
        <div className="toolbar">
          <input
            className="filter"
            id={`f-${panel}`}
            placeholder="Поиск..."
            aria-label="Поиск по таблице"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
          <span className="row-count" id={`c-${panel}`}>
            {list.length} из {result.fuzzy.length}
          </span>
        </div>
        <div className="table-wrap">
          <table id={`t-${panel}`}>
            <thead>
              <tr>
                {headers.fuzzy.map((header) => (
                  <th key={header}>{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.length ? (
                list.map(([g, x], index) => (
                  <tr key={index}>
                    <td>{asText(g.id)}</td>
                    <td>{asText(g["ФО"])}</td>
                    <td>{asText(g["объект"])}</td>
                    <td>
                      <span className="old-val">{asText(g["этап"])}</span>
                    </td>
                    <td>
                      <span className="new-val">{asText(x["этап"])}</span>
                    </td>
                    <td>{asText(g["статус"])}</td>
                    <td>{asText(x["статус"])}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="empty-state">
                    Нет строк
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const rows = panel === "only_x" ? result.onlyX : result.onlyG;
  const list = q ? rows.filter((row) => rowSearch(row).includes(q)) : rows;
  return (
    <div className={`panel${hidden ? " hidden" : ""}`} id={`panel-${panel}`} role="tabpanel">
      <div className="toolbar">
        <input
          className="filter"
          id={`f-${panel}`}
          placeholder="Поиск..."
          aria-label="Поиск по таблице"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
        <span className="row-count" id={`c-${panel}`}>
          {list.length} из {rows.length}
        </span>
      </div>
      <div className="table-wrap">
        <table id={`t-${panel}`}>
          <thead>
            <tr>
              {headers.only_x.map((header) => (
                <th key={header}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.length ? (
              list.map((row, index) => (
                <tr key={index}>
                  <td>{asText(row.id)}</td>
                  <td>{asText(row["ФО"])}</td>
                  <td>{asText(row["объект"])}</td>
                  <td>{asText(row["этап"])}</td>
                  <td>{asText(row["статус"])}</td>
                  <td>{fmt(row["общая площадь"])}</td>
                  <td>{fmt(row["площадь строительства"])}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={7} className="empty-state">
                  Нет строк
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

