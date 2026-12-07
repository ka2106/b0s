import type { B0SRow } from "../types/b0s";

export const STATUS_ORDER = [
  "Завершено",
  "В работе",
  "Утрачен",
  "Поврежден",
  "Отказ",
];

export const STATUS_CONF: Record<
  string,
  { color: string; hex: string; badge: string }
> = {
  Завершено: { color: "var(--success)", hex: "#10b981", badge: "delivered" },
  "В работе": { color: "var(--info)", hex: "#0ea5e9", badge: "planned" },
  Утрачен: { color: "var(--danger)", hex: "#ef4444", badge: "danger" },
  Поврежден: { color: "var(--warning)", hex: "#f59e0b", badge: "warning" },
  Отказ: { color: "#64748b", hex: "#64748b", badge: "gray" },
};

const STATUS_ALIASES: Record<string, string> = {
  завершен: "Завершено",
  завершено: "Завершено",
  сдан: "Завершено",
  сдано: "Завершено",
  "в работе": "В работе",
  строится: "В работе",
  утрачен: "Утрачен",
  утрачено: "Утрачен",
  поврежден: "Поврежден",
  "поврежден частично": "Поврежден",
  повреждено: "Поврежден",
  отказ: "Отказ",
  "отказ от строительства": "Отказ",
};

export const canonicalStatus = (v: unknown): string => {
  const s = String(v ?? "").trim();
  if (!s) return "Не указан";
  return STATUS_ALIASES[s.toLowerCase()] || s;
};

export const statusConf = (s: string) =>
  STATUS_CONF[s] || { color: "#94a3b8", hex: "#94a3b8", badge: "gray" };

const SOURCE_ALIASES: Record<string, string> = {
  "предварительная экспертная оценка планируемой площади строительства":
    "Экспертная оценка",
};

export const canonicalSource = (v: unknown): string => {
  const s = String(v ?? "").trim();
  if (!s) return "";
  return SOURCE_ALIASES[s.toLowerCase()] || s;
};

/** Этап = строка, где категория/этап не содержит «АБЧ». */
export const isAbchRow = (r: B0SRow): boolean =>
  /АБЧ/i.test(r.category) || /АБЧ/i.test(r.stage);
