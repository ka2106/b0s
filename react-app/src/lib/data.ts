import type {
  B0SRow,
  CellValue,
  FilterKey,
  Filters,
  RawRow,
  SheetData,
  SortRule,
} from "../types/b0s";
import { FILTER_KEYS } from "./config";
import { canonicalSource, canonicalStatus } from "./status";
import { parseNumStrict } from "./utils";

export function yearBucket(date: Date): string {
  const year = date.getFullYear();
  const currentYear = new Date().getFullYear();
  if (year < 2024) return "Ранее";
  if (year > currentYear) return "Далее";
  return String(year);
}

export function processData(headers: string[], rows: RawRow[]): B0SRow[] {
  const headerByLower = new Map<string, string>();
  (headers || []).forEach((header) => {
    const key = String(header || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    if (key && !headerByLower.has(key)) headerByLower.set(key, header);
  });

  return rows
    .map((row) => {
      const getVal = (key: string): CellValue => {
        const actual = Object.prototype.hasOwnProperty.call(row, key)
          ? key
          : headerByLower.get(key.toLowerCase());
        return actual !== undefined && row[actual] !== undefined
          ? row[actual]
          : null;
      };
      const area = (key: string): number => {
        const n = parseNumStrict(getVal(key));
        return n === null || Number.isNaN(n) ? 0 : n;
      };

      const rvRaw = getVal("РВ");
      const rvText = rvRaw !== null && rvRaw !== undefined ? String(rvRaw) : "";
      const rvLinkValue =
        getVal("Ссылка РВ") ||
        getVal("РВ_link") ||
        getVal("Ссылка") ||
        getVal("URL") ||
        null;
      const rvLink = rvLinkValue ? String(rvLinkValue) : null;

      let cleanRvText = rvText;
      if (rvLink && rvText.includes(rvLink)) {
        cleanRvText = rvText.replace(rvLink, "").trim() || "Ссылка";
      }

      let date: Date | null = null;
      const dateMatch = cleanRvText.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
      if (dateMatch) {
        date = new Date(+dateMatch[3], +dateMatch[2] - 1, +dateMatch[1]);
      }

      const status = canonicalStatus(
        getVal("статус площадки") || getVal("статус") || "Не указан",
      );
      let category = String(
        getVal("категория") || getVal("категория объекта") || "",
      );
      if (category === "Вспомогательные объекты") category = "Прочее";

      const kmText = [
        getVal("статус площадки"),
        getVal("статус"),
        getVal("этап"),
        getVal("объект"),
        getVal("категория"),
      ]
        .map((value) => String(value ?? "").toLowerCase())
        .join(" ");
      if (kmText.includes("капремонт")) return null;

      const areaKeys = [
        "площадь блоков мезонина",
        "площадь оперзоны",
        "площадь заморозки",
        "площадь строительства",
      ];
      const badArea = areaKeys.some((key) => {
        const n = parseNumStrict(getVal(key));
        return n !== null && Number.isNaN(n);
      });

      const idRaw = getVal("id");
      const id = String(idRaw ?? "").trim() || "—";

      return {
        __row: row.__row,
        id,
        fo: String(getVal("ФО") || ""),
        obj: String(getVal("объект") || ""),
        stage: String(getVal("этап") || ""),
        status,
        category,
        areaMezzanine: area("площадь блоков мезонина"),
        areaOper: area("площадь оперзоны"),
        areaFreeze: area("площадь заморозки"),
        areaBuild: area("площадь строительства"),
        source: canonicalSource(getVal("источник данных площади")),
        damage: String(getVal("повреждения") || ""),
        rvText: cleanRvText,
        rvLink,
        rvDate: date,
        rvSort: date ? date.getTime() : 0,
        year: date ? yearBucket(date) : "Без даты",
        badArea,
        isBVS:
          String(getVal("категория") || "").includes("БВС") ||
          String(getVal("объект") || "").includes("БВС") ||
          String(getVal("этап") || "").includes("БВС"),
      } satisfies B0SRow;
    })
    .filter((row): row is B0SRow => Boolean(row));
}

export function stageLabel(row: B0SRow): string {
  let stage = row.stage || "";
  if (stage && row.obj) {
    const escapedObj = row.obj.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    stage = stage.replace(new RegExp(escapedObj, "i"), "");
  }
  stage = stage.replace(/^[\s-]+|[\s-]+$/g, "").trim();
  if (/^\([^()]+\)$/.test(stage)) stage = stage.slice(1, -1).trim();
  if (/^абч$/i.test(stage)) stage = "АБЧ";
  else if (/^бвс$/i.test(stage)) stage = "БВС";
  if (stage === row.obj) stage = "";
  return stage;
}

export const rowFilterValue = (row: B0SRow, key: FilterKey): string =>
  key === "year" ? row.year : String(row[key] ?? "");

export const rowSearchMain = (row: B0SRow): string =>
  [
    row.id,
    row.fo,
    row.obj,
    row.stage,
    row.category,
    row.status,
    row.rvText,
    row.source,
    row.damage,
  ]
    .join(" ")
    .toLowerCase();

export const YEAR_RANK = (value: string): number => {
  if (value === "Ранее") return Number.NEGATIVE_INFINITY;
  if (value === "Далее") return Number.MAX_SAFE_INTEGER - 1;
  if (value === "Без даты") return Number.MAX_SAFE_INTEGER;
  const n = Number(value);
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER - 2;
};

export function allValues(key: FilterKey, data: B0SRow[]): string[] {
  const values = [
    ...new Set(data.map((row) => rowFilterValue(row, key)).filter(Boolean)),
  ];
  if (key === "year")
    return values.sort((a, b) => YEAR_RANK(a) - YEAR_RANK(b));
  return values.sort((a, b) => String(a).localeCompare(String(b), "ru"));
}

export function emptyFilters(): Filters {
  return {
    fo: null,
    obj: null,
    category: null,
    status: null,
    year: null,
  };
}

export function allFilters(data: B0SRow[]): Filters {
  const filters = emptyFilters();
  for (const key of FILTER_KEYS) filters[key] = new Set(allValues(key, data));
  return filters;
}

/** Применение фильтров, поиска и сортировки — как в исходном приложении. */
export function applyFilters(
  data: B0SRow[],
  filters: Filters,
  search: string,
  sorts: SortRule[],
): B0SRow[] {
  const query = search.trim().toLowerCase();
  const result = data.filter(
    (row) =>
      FILTER_KEYS.every(
        (key) =>
          !filters[key] || filters[key]!.has(rowFilterValue(row, key)),
      ) && (!query || rowSearchMain(row).includes(query)),
  );

  if (sorts.length) {
    result.sort((a, b) => {
      for (const { col, dir } of sorts) {
        const valueA = col === "rvText" ? a.rvSort : a[col as keyof B0SRow];
        const valueB = col === "rvText" ? b.rvSort : b[col as keyof B0SRow];
        let va: string | number = valueA as string | number;
        let vb: string | number = valueB as string | number;
        if (va === null || va === undefined || va === "") va = "";
        if (vb === null || vb === undefined || vb === "") vb = "";
        const diff =
          typeof va === "number" && typeof vb === "number"
            ? va - vb
            : String(va).localeCompare(String(vb), "ru");
        if (diff) return diff > 0 ? dir : -dir;
      }
      return 0;
    });
  }

  return result;
}

/** Добавляет в фильтры значения, которых пользователь ещё не видел. */
export function syncFilters(
  data: B0SRow[],
  filters: Filters,
  seen: Record<FilterKey, Set<string>>,
  pinned: Set<FilterKey>,
): { filters: Filters; seen: Record<FilterKey, Set<string>> } {
  const nextFilters: Filters = { ...filters };
  const nextSeen: Record<FilterKey, Set<string>> = { ...seen };

  for (const key of FILTER_KEYS) {
    if (pinned.has(key)) continue;
    const values = allValues(key, data);
    if (!nextFilters[key]) nextFilters[key] = new Set(values);
    if (!nextSeen[key]) nextSeen[key] = new Set();
    const seenSet = new Set(nextSeen[key]);
    const selected = new Set(nextFilters[key] ?? []);
    for (const value of values) {
      if (!seenSet.has(value)) {
        seenSet.add(value);
        selected.add(value);
      }
    }
    nextSeen[key] = seenSet;
    nextFilters[key] = selected;
  }

  return { filters: nextFilters, seen: nextSeen };
}

export function dataFingerprint(headers: string[], rows: RawRow[]): string {
  const text = headers.join("|") + "|" + JSON.stringify(rows);
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return String(hash);
}

export type { SheetData };
