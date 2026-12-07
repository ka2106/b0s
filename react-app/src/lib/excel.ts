import { ensureExcelJs } from "./exceljs";
import type {
  B0SRow,
  ColumnDef,
  CompareResult,
  RawRow,
} from "../types/b0s";
import { CONFIG } from "./config";
import { stageLabel } from "./data";
import { plural, safeUrl } from "./utils";

/* global ExcelJS */

function downloadBlob(buffer: ExcelJS.Buffer, filename: string): void {
  const blob = new Blob([buffer as unknown as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileStamp = (): string =>
  new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");

function addSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  headers: string[],
  widths?: number[],
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(name);
  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.height = 20;
  headerRow.eachCell((cell: ExcelJS.Cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
    cell.alignment = { vertical: "middle" };
  });
  if (widths) sheet.columns = widths.map((width) => ({ width }));
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length },
  };
  return sheet;
}

/** Чтение .xlsx: первый лист из preferred или первый в книге. */
export async function readXlsx(
  file: File,
  preferredSheets: string[],
): Promise<{ headers: string[]; rows: RawRow[] }> {
  const ExcelJS = await ensureExcelJs();
  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);

  let sheet: ExcelJS.Worksheet | undefined;
  for (const name of preferredSheets) {
    sheet = workbook.getWorksheet(name);
    if (sheet) break;
  }
  if (!sheet) sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("в файле нет листов");

  const headers: string[] = [];
  const headerRow = sheet.getRow(1);
  const lastCol = Math.max(sheet.columnCount || 0, 1);
  for (let col = 1; col <= lastCol; col++) {
    const cell = headerRow.getCell(col);
    let value: unknown = cell ? cell.value : null;
    if (value && typeof value === "object" && !(value instanceof Date)) {
      const rich = value as { richText?: { text: string }[]; text?: string; result?: unknown };
      if (rich.richText) value = rich.richText.map((part) => part.text).join("");
      else if (rich.text !== undefined) value = rich.text;
      else if (rich.result !== undefined) value = rich.result;
    }
    headers[col] =
      value == null ? "" : String(value).replace(/\s+/g, " ").trim();
  }

  const rows: RawRow[] = [];
  sheet.eachRow((row: ExcelJS.Row, rowNumber: number) => {
    if (rowNumber === 1) return;
    const obj = { __row: rowNumber } as RawRow;
    let hasValue = false;
    row.eachCell({ includeEmpty: false }, (cell: ExcelJS.Cell, col: number) => {
      let value: unknown = cell.value;
      let link: string | null = null;
      if (value && typeof value === "object" && !(value instanceof Date)) {
        const rich = value as {
          hyperlink?: string;
          richText?: { text: string }[];
          text?: string;
          result?: unknown;
        };
        if (rich.hyperlink) link = rich.hyperlink;
        if (rich.richText) value = rich.richText.map((part) => part.text).join("");
        else if (rich.text !== undefined) value = rich.text;
        else if (rich.result !== undefined) value = rich.result;
      } else if (value instanceof Date) {
        value = `${String(value.getDate()).padStart(2, "0")}.${String(
          value.getMonth() + 1,
        ).padStart(2, "0")}.${value.getFullYear()}`;
      }
      const header = headers[col];
      if (header) {
        obj[header] =
          value === undefined || value === null ? null : (value as string | number);
        if (link) obj[`${header}_link`] = link;
        if (value !== null && value !== undefined && value !== "") hasValue = true;
      }
    });
    if (hasValue) rows.push(obj);
  });

  return { headers: headers.filter(Boolean), rows };
}

interface ExportSelectionOptions {
  filteredData: B0SRow[];
  defs: ColumnDef[];
  filtersDescription: string;
  showBVS: boolean;
}

export async function exportSelection({
  filteredData,
  defs,
  filtersDescription,
  showBVS,
}: ExportSelectionOptions): Promise<void> {
  const ExcelJS = await ensureExcelJs();
  const workbook = new ExcelJS.Workbook();

  const objects = new Set(filteredData.map((row) => row.obj).filter(Boolean)).size;
  const totalArea = filteredData.reduce((sum, row) => sum + row.areaBuild, 0);

  const summary = addSheet(workbook, "Сводка", ["Показатель", "Значение"], [38, 46]);
  summary.addRow(["Дата выгрузки", new Date().toLocaleString("ru-RU")]);
  summary.addRow(["Источник", `Google Sheets · ${CONFIG.sheetName}`]);
  summary.addRow(["Строк в выборке", filteredData.length]);
  summary.addRow(["Объектов", objects]);
  const areaRow = summary.addRow(["Площадь стройки, м²", totalArea]);
  areaRow.getCell(2).numFmt = "# ##0.00";
  summary.addRow(["Фильтры", filtersDescription]);
  summary.addRow(["БВС", showBVS ? "показываются" : "скрыты"]);

  const byStatus = new Map<string, { count: number; area: number }>();
  filteredData.forEach((row) => {
    const item = byStatus.get(row.status) || { count: 0, area: 0 };
    item.count += 1;
    item.area += row.status === "Отказ" ? row.areaFreeze : row.areaBuild;
    byStatus.set(row.status, item);
  });
  summary.addRow([]);
  [...byStatus.entries()]
    .sort((a, b) => String(a[0]).localeCompare(String(b[0]), "ru"))
    .forEach(([status, item]) => {
      summary.addRow([
        "Статус: " + status,
        `${item.count} ${plural(item.count, ["строка", "строки", "строк"])} · ${item.area.toLocaleString(
          "ru-RU",
          { minimumFractionDigits: 2, maximumFractionDigits: 2 },
        )} м²`,
      ]);
    });

  const sheet = addSheet(
    workbook,
    "Выборка",
    defs.map((def) => def.label),
    defs.map((def) => def.width || 16),
  );
  const rvIndex = defs.findIndex((def) => def.key === "rvText");
  filteredData.forEach((row) => {
    const excelRow = sheet.addRow(
      defs.map((def) => {
        if (def.key === "obj") {
          const stage = stageLabel(row);
          return stage ? `${row.obj} / ${stage}` : row.obj;
        }
        const value = row[def.key as keyof B0SRow];
        return value === null || value === undefined ? "" : value;
      }),
    );
    if (rvIndex >= 0 && row.rvLink) {
      const url = safeUrl(row.rvLink);
      if (url) {
        const cell = excelRow.getCell(rvIndex + 1);
        cell.value = { text: row.rvText || "Ссылка", hyperlink: url, tooltip: url };
        cell.font = { color: { argb: "FF2563EB" }, underline: true };
      }
    }
  });
  defs.forEach((def, index) => {
    if (def.numeric) sheet.getColumn(index + 1).numFmt = "# ##0.00";
  });

  downloadBlob(await workbook.xlsx.writeBuffer(), `Выборка_${fileStamp()}.xlsx`);
}

export async function downloadCompareXlsx(
  result: CompareResult,
  left: string,
  right: string,
): Promise<void> {
  const ExcelJS = await ensureExcelJs();
  const workbook = new ExcelJS.Workbook();
  const summary = addSheet(workbook, "Сводка", ["Параметр", "Значение"], [30, 40]);
  (
    [
      ["Режим сравнения", `${left} ↔ ${right}`],
      ["Строк слева", result.gRows.length],
      ["Строк справа", result.xRows.length],
      ["Изменений", result.changes.length],
      ["Приблизительных пар", result.fuzzy.length],
      [`Только в ${right}`, result.onlyX.length],
      [`Только в ${left}`, result.onlyG.length],
      ["Не сравнивались поля", result.skipped.join(", ") || "—"],
    ] as [string, string | number][]
  ).forEach((row) => summary.addRow(row));

  const changes = addSheet(
    workbook,
    "Изменения",
    ["ID", "ФО", "Объект", "Этап", "Поле", "Было", "Стало", "Сопоставление"],
    [12, 15, 20, 30, 24, 20, 20, 16],
  );
  result.changes.forEach((change) => {
    const stageDisplay =
      change.field === "Этап"
        ? `${change.old ?? ""} → ${change.new ?? ""}`
        : change.stage_new || change.stage_old || "";
    const row = changes.addRow([
      change.id,
      change.fo,
      change.obj,
      stageDisplay,
      change.field,
      change.old ?? "",
      change.new ?? "",
      change.match === "fuzzy" ? "приблизительно" : "точно",
    ]);
    row.getCell(6).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFEF2F2" },
    };
    row.getCell(7).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF0FDF4" },
    };
  });

  const onlyHeaders = ["ID", "ФО", "Объект", "Этап", "Статус", "Общая", "Строит."];
  const widths = [12, 15, 20, 30, 18, 16, 16];
  const onlyX = addSheet(workbook, `Только в ${right}`.slice(0, 31), onlyHeaders, widths);
  result.onlyX.forEach((r) => {
    const row = onlyX.addRow([
      r.id,
      r["ФО"],
      r["объект"],
      r["этап"],
      r["статус"],
      r["общая площадь"] ?? "",
      r["площадь строительства"] ?? "",
    ]);
    row.eachCell((cell: ExcelJS.Cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
    });
  });

  const onlyG = addSheet(workbook, `Только в ${left}`.slice(0, 31), onlyHeaders, widths);
  result.onlyG.forEach((r) => {
    const row = onlyG.addRow([
      r.id,
      r["ФО"],
      r["объект"],
      r["этап"],
      r["статус"],
      r["общая площадь"] ?? "",
      r["площадь строительства"] ?? "",
    ]);
    row.eachCell((cell: ExcelJS.Cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF2F2" } };
    });
  });

  if (result.fuzzy.length) {
    const fuzzy = addSheet(
      workbook,
      "Приблизительные пары",
      ["ID", "ФО", "Объект", "Этап слева", "Этап справа", "Статус слева", "Статус справа"],
      [12, 15, 20, 28, 28, 18, 18],
    );
    result.fuzzy.forEach(([g, x]) =>
      fuzzy.addRow([g.id, g["ФО"], g["объект"], g["этап"], x["этап"], g["статус"], x["статус"]]),
    );
  }

  downloadBlob(await workbook.xlsx.writeBuffer(), `report_${fileStamp()}.xlsx`);
}
