import { CONFIG } from "./config";
import type {
  CellValue,
  GvizCell,
  GvizResponse,
  RawRow,
  SheetData,
} from "../types/b0s";

let gvizSeq = 0;

/** Загрузка листа через JSONP: gviz не отдаёт CORS-заголовки для обычного fetch. */
export function loadGoogleSheet(
  id = CONFIG.sheetId,
  name = CONFIG.sheetName,
): Promise<SheetData> {
  return new Promise((resolve, reject) => {
    const cbName = `__bosGviz_${++gvizSeq}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const script = document.createElement("script");
    const win = window as unknown as Record<string, unknown>;
    let settled = false;

    const finish = <T,>(fn: (value: T) => void, value: T) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      script.remove();
      try {
        delete win[cbName];
      } catch {
        win[cbName] = undefined;
      }
      fn(value);
    };

    const timer = window.setTimeout(
      () => finish(reject, new Error("Таймаут загрузки Google Sheets")),
      CONFIG.sheetTimeoutMs,
    );

    win[cbName] = (data: GvizResponse) => {
      if (!data || !data.table) {
        finish(reject, new Error("Пустой ответ Google Sheets"));
        return;
      }
      try {
        finish(resolve, parseGviz(data));
      } catch (error) {
        finish(reject, error instanceof Error ? error : new Error(String(error)));
      }
    };

    script.src =
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/gviz/tq` +
      `?tqx=responseHandler:${cbName}&sheet=${encodeURIComponent(name)}&headers=1`;
    script.onerror = () =>
      finish(
        reject,
        new Error("Сеть недоступна или лист закрыт для чтения"),
      );
    document.head.appendChild(script);
  });
}

export function parseGviz(data: GvizResponse): SheetData {
  const table = data.table;
  const headers = table.cols.map((col) =>
    (col.label || col.id || "").replace(/\s+/g, " ").trim(),
  );

  const rows: RawRow[] = [];
  (table.rows || []).forEach((row, index) => {
    const obj = { __row: index + 2 } as RawRow;
    let hasValue = false;
    (row.c || []).forEach((cell, i) => {
      if (i >= headers.length || !headers[i]) return;
      if (Object.prototype.hasOwnProperty.call(obj, headers[i])) return;

      let value: CellValue = null;
      let link: string | null = null;
      if (cell) {
        link = extractLink(cell);
        if (cell.v !== undefined && cell.v !== null && cell.v !== "") {
          const raw = cell.v;
          if (typeof raw === "string" && raw.startsWith("Date(")) {
            const match = raw.match(/Date\((\d+),(\d+),(\d+)/);
            if (match) {
              value = `${String(parseInt(match[3], 10)).padStart(2, "0")}.${String(
                parseInt(match[2], 10) + 1,
              ).padStart(2, "0")}.${match[1]}`;
            }
          } else {
            value = raw as CellValue;
          }
        } else if (cell.f) {
          value = String(cell.f)
            .replace(/<[^>]+>/g, "")
            .trim();
        }
        if (!link && typeof value === "string" && /^https?:\/\//.test(value)) {
          link = value;
        }
      }

      obj[headers[i]] = value;
      if (link) obj[`${headers[i]}_link`] = link;
      if (value !== null && value !== "") hasValue = true;
    });
    if (hasValue) rows.push(obj);
  });

  return { headers: headers.filter(Boolean), rows };
}

function extractLink(cell: GvizCell): string | null {
  if (cell.p && cell.p.html) {
    const match = cell.p.html.match(/href="([^"]+)"/);
    if (match) return match[1].replace(/&amp;/g, "&");
  }
  if (cell.hyperlink) return cell.hyperlink;
  if (typeof cell.f === "string") {
    const match = cell.f.match(/href="([^"]+)"/);
    if (match) return match[1].replace(/&amp;/g, "&");
  }
  if (typeof cell.v === "string" && /^https?:\/\//.test(cell.v.trim())) {
    return cell.v.trim();
  }
  return null;
}
