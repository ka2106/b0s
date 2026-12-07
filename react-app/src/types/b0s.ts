// Типы данных листа Google Sheets (gviz) и нормализованного реестра.

export type CellValue = string | number | null;

export interface GvizCell {
  v?: string | number | boolean | null;
  f?: string;
  p?: { html?: string };
  hyperlink?: string;
}

export interface GvizRow {
  c?: (GvizCell | null)[];
}

export interface GvizResponse {
  table: {
    cols: { label?: string; id?: string }[];
    rows?: GvizRow[];
  };
}

export interface SheetData {
  headers: string[];
  rows: RawRow[];
}

export type RawRow = Record<string, CellValue> & { __row: number };

/** Строка реестра после нормализации. */
export interface B0SRow {
  __row: number;
  id: string;
  fo: string;
  obj: string;
  stage: string;
  status: string;
  category: string;
  areaMezzanine: number;
  areaOper: number;
  areaFreeze: number;
  areaBuild: number;
  source: string;
  damage: string;
  rvText: string;
  rvLink: string | null;
  rvDate: Date | null;
  rvSort: number;
  year: string;
  badArea: boolean;
  isBVS: boolean;
}

export type FilterKey = "fo" | "obj" | "category" | "status" | "year";

export type Filters = Record<FilterKey, Set<string> | null>;

export interface ColumnDef {
  key: string;
  label: string;
  className: string;
  numeric?: boolean;
  bold?: boolean;
  width: number;
  w: number;
}

export interface SortRule {
  col: string;
  dir: 1 | -1;
}

/** Плотность строк реестра. */
export type Density = "compact" | "normal" | "spacious";

/** Сохранённая выборка: фильтры, поиск, сортировка, столбцы и плотность. */
export interface TableView {
  filters: Record<string, string[] | null>;
  search: string;
  sorts: SortRule[];
  columns: string[];
  visible: string[];
  density: Density;
  showBVS: boolean;
}

export interface CompareField {
  key: string;
  label: string;
  excelPrefix: string;
  exact?: boolean;
}

export interface CompareSource {
  type: "google" | "excel";
  headers: string[];
  rows: RawRow[];
  inspect?: CompareInspect;
}

export interface CompareInspect {
  ok: boolean;
  missingRequired: string[];
  missingOptional: string[];
  fields: string[];
  mapping: Record<string, string | null> | null;
}

export interface CompareChange {
  id: string;
  fo: CellValue;
  obj: CellValue;
  stage_old: CellValue;
  stage_new: CellValue;
  field: string;
  old: CellValue;
  new: CellValue;
  match: "exact" | "fuzzy";
  __search: string;
}

export interface CompareResult {
  gRows: Record<string, CellValue | undefined>[];
  xRows: Record<string, CellValue | undefined>[];
  changes: CompareChange[];
  fuzzy: [
    Record<string, CellValue | undefined>,
    Record<string, CellValue | undefined>,
  ][];
  onlyG: Record<string, CellValue | undefined>[];
  onlyX: Record<string, CellValue | undefined>[];
  skipped: string[];
}

export type ToastType = "info" | "success" | "warning" | "error";
