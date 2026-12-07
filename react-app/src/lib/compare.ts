import type {
  CellValue,
  CompareChange,
  CompareField,
  CompareInspect,
  CompareResult,
  CompareSource,
  RawRow,
} from "../types/b0s";
import { parseNumStrict } from "./utils";

export const COMPARE_FIELDS: CompareField[] = [
  { key: "этап", label: "Этап", excelPrefix: "Наименование этапа" },
  { key: "статус", label: "Статус площади", excelPrefix: "Статус площади" },
  { key: "общая площадь", label: "Общая площадь", excelPrefix: "Общая площадь" },
  {
    key: "площадь строительства",
    label: "Площадь объекта строительства",
    excelPrefix: "Площадь объекта строительства",
  },
  {
    key: "площадь блоков мезонина",
    label: "Площадь блоков мезонина",
    excelPrefix: "Площадь блоков мезонина",
  },
  {
    key: "площадь оперзоны",
    label: "Площадь оперзоны",
    excelPrefix: "Площадь оперзоны",
  },
  {
    key: "площадь заморозки",
    label: "Площадь заморозки",
    excelPrefix: "Площадь заморозки",
  },
  { key: "статус площадки", label: "Статус площадки", excelPrefix: "Статус площадки" },
  { key: "РВ", label: "Дата получения РВ", excelPrefix: "Дата получения РВ" },
  {
    key: "категория",
    label: "Категория объекта",
    excelPrefix: "Категория объекта",
    exact: true,
  },
  { key: "источник", label: "Источник данных", excelPrefix: "Источник данных площади" },
  {
    key: "повреждения",
    label: "Повреждение блока",
    excelPrefix: "Повреждение блока",
    exact: true,
  },
];

const COMPARE_ALIASES: Record<string, string[]> = {
  этап: ["этап", "наименование этапа"],
  статус: ["статус", "статус площади"],
  категория: ["категория", "категория объекта"],
  источник: ["источник данных площади", "источник"],
  повреждения: ["повреждения", "повреждение блока"],
  РВ: ["РВ", "дата получения РВ"],
};

function pickHeader(row: RawRow, names: string[]): CellValue | undefined {
  for (const name of names) {
    if (row[name] !== undefined) return row[name];
    const key = Object.keys(row).find(
      (k) => k.toLowerCase() === String(name).toLowerCase(),
    );
    if (key !== undefined) return row[key];
  }
  return undefined;
}

function findLatestSuffix(headers: string[]): string | null {
  const matches = [...headers.join(" | ").matchAll(/\((\d{2})\.(\d{2})\.(\d{4})\)/g)];
  if (!matches.length) return null;
  return matches
    .map((match) => ({
      full: match[0],
      ts: new Date(`${match[3]}-${match[2]}-${match[1]}`).getTime(),
    }))
    .sort((a, b) => b.ts - a.ts)[0].full;
}

export function buildExcelMapping(
  headers: string[],
): Record<string, string | null> {
  const suffix = findLatestSuffix(headers);
  const findCol = (prefix: string): string | null => {
    const lower = prefix.toLowerCase();
    const starts = headers.filter((header) =>
      String(header).toLowerCase().startsWith(lower),
    );
    if (!starts.length) return null;
    if (suffix) {
      const withSuffix = starts.find((header) => header.includes(suffix));
      if (withSuffix) return withSuffix;
    }
    return starts[0];
  };
  const exact = (name: string): string | null =>
    headers.find((header) => String(header).toLowerCase() === name.toLowerCase()) ||
    null;

  const mapping: Record<string, string | null> = {
    id: exact("id"),
    ФО: exact("ФО"),
    объект: exact("объект"),
  };
  for (const field of COMPARE_FIELDS) {
    const candidates = [
      field.excelPrefix,
      field.key,
      ...(COMPARE_ALIASES[field.key] || []),
    ];
    let column: string | null = null;
    for (const candidate of candidates) {
      column =
        field.exact || candidate === field.key
          ? exact(candidate)
          : findCol(candidate);
      if (column) break;
    }
    mapping[field.key] = column;
  }
  return mapping;
}

export function inspectSource(data: CompareSource | null): CompareInspect {
  if (!data) {
    return {
      ok: false,
      missingRequired: ["данные не загружены"],
      missingOptional: [],
      fields: [],
      mapping: null,
    };
  }
  if (data.type === "google") {
    const headers = data.headers.map((header) => String(header).toLowerCase());
    const has = (names: string[]) =>
      names.some((name) => headers.includes(name.toLowerCase()));
    const missingRequired: string[] = [];
    if (!has(["ФО"])) missingRequired.push("ФО");
    if (!has(["объект"])) missingRequired.push("объект");
    if (!has(["этап", "наименование этапа"])) missingRequired.push("этап");
    const fields = COMPARE_FIELDS.filter((field) =>
      has([field.key, ...(COMPARE_ALIASES[field.key] || [])]),
    );
    return {
      ok: missingRequired.length === 0,
      missingRequired,
      missingOptional: COMPARE_FIELDS.filter((field) => !fields.includes(field)).map(
        (field) => field.label,
      ),
      fields: fields.map((field) => field.key),
      mapping: null,
    };
  }
  const mapping = buildExcelMapping(data.headers);
  const missingRequired = ["ФО", "объект", "этап"].filter((key) => !mapping[key]);
  const fields = COMPARE_FIELDS.filter((field) => mapping[field.key]);
  return {
    ok: missingRequired.length === 0,
    missingRequired,
    missingOptional: COMPARE_FIELDS.filter((field) => !mapping[field.key]).map(
      (field) => field.label,
    ),
    fields: fields.map((field) => field.key),
    mapping,
  };
}

function normalizeValueComp(value: unknown): CellValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return `${String(value.getDate()).padStart(2, "0")}.${String(
      value.getMonth() + 1,
    ).padStart(2, "0")}.${value.getFullYear()}`;
  }
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const s = value.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
    const d = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (d) return `${d[3]}.${d[2]}.${d[1]}`;
    const gviz = s.match(/^Date\((\d+),(\d+),(\d+)/);
    if (gviz) {
      return `${String(gviz[3]).padStart(2, "0")}.${String(+gviz[2] + 1).padStart(
        2,
        "0",
      )}.${gviz[1]}`;
    }
    return s;
  }
  return String(value);
}

function normalizeIdComp(value: unknown): string {
  if (value == null) return "нет ID";
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : String(Math.trunc(value));
  }
  const s = String(value).trim();
  if (s === "" || s.toLowerCase() === "нет id") return "нет ID";
  return s;
}

function normalizeObjectComp(value: unknown): string {
  if (value == null) return "";
  return String(value)
    .trim()
    .replace(/^БВС\s+/i, "")
    .replace(/\s+БВС$/i, "")
    .toLowerCase();
}

function normalizeStageComp(value: unknown): string {
  if (value == null) return "";
  return String(value)
    .trim()
    .replace(/[()]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function valuesEqualComp(a: CellValue, b: CellValue): boolean {
  const numberA = parseNumStrict(a);
  const numberB = parseNumStrict(b);
  const aIsNum = numberA !== null && !Number.isNaN(numberA);
  const bIsNum = numberB !== null && !Number.isNaN(numberB);
  if (aIsNum && bIsNum) return Math.abs(numberA - numberB) < 0.01;
  const norm = (value: CellValue): string => {
    if (value === null || value === undefined) return "";
    const s = String(value).trim();
    return s === "-" || s === "—" ? "" : s;
  };
  return norm(a) === norm(b);
}

type NormalizedRow = Record<string, CellValue | undefined> & {
  __row: number;
  id: string;
  объект_norm: string;
  этап_norm: string;
};

function extractNormalizedRowsComp(data: CompareSource): NormalizedRow[] {
  const inspect = data.inspect || (data.inspect = inspectSource(data));
  const mapping = inspect.mapping || {};
  const valueOf = (row: RawRow, field: CompareField): CellValue => {
    if (data.type === "google") {
      return normalizeValueComp(
        pickHeader(row, [field.key, ...(COMPARE_ALIASES[field.key] || [])]),
      );
    }
    return normalizeValueComp(row[mapping[field.key] ?? ""]);
  };
  const baseValue = (row: RawRow, key: string, aliases: string[]): CellValue => {
    if (data.type === "google") return normalizeValueComp(pickHeader(row, aliases));
    return normalizeValueComp(row[mapping[key] ?? ""]);
  };

  return data.rows.map((row) => {
    const normalized: NormalizedRow = {
      __row: row.__row,
      id: normalizeIdComp(
        data.type === "google"
          ? pickHeader(row, ["id"])
          : row[mapping["id"] ?? ""],
      ),
      ФО: baseValue(row, "ФО", ["ФО"]),
      объект: baseValue(row, "объект", ["объект"]),
      этап: baseValue(row, "этап", ["этап", "наименование этапа"]),
      объект_norm: "",
      этап_norm: "",
    };
    normalized.объект_norm = normalizeObjectComp(normalized["объект"]);
    normalized.этап_norm = normalizeStageComp(normalized["этап"]);
    for (const field of COMPARE_FIELDS) normalized[field.key] = valueOf(row, field);
    return normalized;
  });
}

export function compareSources(
  left: CompareSource,
  right: CompareSource,
): { result?: CompareResult; missing?: string[] } {
  const leftInspect = left.inspect || (left.inspect = inspectSource(left));
  const rightInspect = right.inspect || (right.inspect = inspectSource(right));
  if (!leftInspect.ok || !rightInspect.ok) {
    const missing = [
      ...new Set([
        ...leftInspect.missingRequired,
        ...rightInspect.missingRequired,
      ]),
    ];
    return { missing };
  }

  const fields = COMPARE_FIELDS.filter(
    (field) =>
      leftInspect.fields.includes(field.key) &&
      rightInspect.fields.includes(field.key),
  );
  const skipped = COMPARE_FIELDS.filter((field) => !fields.includes(field)).map(
    (field) => field.label,
  );

  const gRows = extractNormalizedRowsComp(left);
  const xRows = extractNormalizedRowsComp(right);

  const isNoId = (id: string) => !id || id === "нет ID";
  const pkey = (row: NormalizedRow) =>
    isNoId(row.id) ? `noid|${row["ФО"] || ""}|${row.объект_norm}` : `id|${row.id}`;
  const skey = (row: NormalizedRow) =>
    `${row.этап_norm}|${normalizeStageComp(row["категория"])}`;

  const gGroups = new Map<string, NormalizedRow[]>();
  const xGroups = new Map<string, NormalizedRow[]>();
  gRows.forEach((row) => {
    const key = pkey(row);
    if (!gGroups.has(key)) gGroups.set(key, []);
    gGroups.get(key)!.push(row);
  });
  xRows.forEach((row) => {
    const key = pkey(row);
    if (!xGroups.has(key)) xGroups.set(key, []);
    xGroups.get(key)!.push(row);
  });

  const pairs: [NormalizedRow, NormalizedRow, "exact" | "fuzzy"][] = [];
  const onlyG: NormalizedRow[] = [];
  const onlyX: NormalizedRow[] = [];
  const allKeys = new Set([...gGroups.keys(), ...xGroups.keys()]);

  for (const key of allKeys) {
    const g = gGroups.get(key) || [];
    const x = xGroups.get(key) || [];
    const usedG = new Set<number>();
    const usedX = new Set<number>();

    for (let i = 0; i < g.length; i++) {
      for (let j = 0; j < x.length; j++) {
        if (usedX.has(j)) continue;
        if (skey(g[i]) === skey(x[j])) {
          pairs.push([g[i], x[j], "exact"]);
          usedG.add(i);
          usedX.add(j);
          break;
        }
      }
    }
    const restG = g.filter((_, index) => !usedG.has(index));
    const restX = x.filter((_, index) => !usedX.has(index));
    const minLen = Math.min(restG.length, restX.length);
    for (let i = 0; i < minLen; i++) pairs.push([restG[i], restX[i], "fuzzy"]);
    onlyG.push(...restG.slice(minLen));
    onlyX.push(...restX.slice(minLen));
  }

  const changes: CompareChange[] = [];
  for (const [gr, xr, match] of pairs) {
    for (const field of fields) {
      const oldValue = gr[field.key] ?? null;
      const newValue = xr[field.key] ?? null;
      const differs =
        field.key === "этап"
          ? normalizeStageComp(oldValue) !== normalizeStageComp(newValue)
          : !valuesEqualComp(oldValue, newValue);
      if (!differs) continue;
      const change: CompareChange = {
        id: gr.id,
        fo: gr["ФО"] ?? null,
        obj: gr["объект"] ?? null,
        stage_old: gr["этап"] ?? null,
        stage_new: xr["этап"] ?? null,
        field: field.label,
        old: oldValue,
        new: newValue,
        match,
        __search: "",
      };
      change.__search =
        `${change.id} ${change.fo} ${change.obj} ${change.stage_old} ${
          change.stage_new
        } ${change.field} ${change.old ?? ""} ${change.new ?? ""}`.toLowerCase();
      changes.push(change);
    }
  }

  return {
    result: {
      gRows: gRows as unknown as Record<string, CellValue | undefined>[],
      xRows: xRows as unknown as Record<string, CellValue | undefined>[],
      changes,
      fuzzy: pairs.filter((pair) => pair[2] === "fuzzy") as unknown as CompareResult["fuzzy"],
      onlyG: onlyG as unknown as Record<string, CellValue | undefined>[],
      onlyX: onlyX as unknown as Record<string, CellValue | undefined>[],
      skipped,
    },
  };
}

export const compareModeLabels = (mode: "g_vs_x" | "x_vs_x") => {
  const google = mode === "g_vs_x";
  return {
    left: google ? "Google" : "Excel (старый)",
    right: google ? "Excel" : "Excel (новый)",
  };
};

export const rowSearch = (row: Record<string, CellValue | undefined>): string =>
  `${row.id} ${row["ФО"]} ${row["объект"]} ${row["этап"]} ${row["статус"]} ${
    row["общая площадь"] ?? ""
  }`.toLowerCase();
