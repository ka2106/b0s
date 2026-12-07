export const NUM_FMT = new Intl.NumberFormat("ru-RU", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const fmt = (v: unknown): string => {
  if (typeof v === "number" && Number.isFinite(v)) return NUM_FMT.format(v);
  return v === null || v === undefined ? "" : String(v);
};

export const showNum = (v: unknown): string =>
  typeof v === "number" && v !== 0 ? fmt(v) : "";

export const plural = (n: number, forms: [string, string, string]): string => {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
};

/** Разбор чисел листа: «1 234,56», «1,234.56», «1 234.56» и т.п. */
export const parseNumStrict = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  if (v === null || v === undefined) return null;
  let s = String(v).replace(/[\s\u00A0]/g, "");
  if (s === "" || s === "-" || s === "—") return null;
  const commas = (s.match(/,/g) || []).length;
  const dots = (s.match(/\./g) || []).length;
  if (commas && dots) {
    s =
      s.lastIndexOf(",") > s.lastIndexOf(".")
        ? s.replace(/\./g, "").replace(",", ".")
        : s.replace(/,/g, "");
  } else if (commas > 1 || dots > 1) {
    s = s.replace(/[.,]/g, "");
  } else if (commas === 1) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

/** Только http(s)-ссылки; пустая строка, если URL некорректный. */
export const safeUrl = (u: unknown): string => {
  const raw = String(u ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw, window.location.href);
    return /^https?:$/.test(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};

export const escapeRegExp = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  ms: number,
): (...args: Parameters<T>) => void {
  let timer = 0;
  return (...args: Parameters<T>) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), ms);
  };
}

export function shortNum(v: number): string {
  if (v >= 1e6)
    return `${(v / 1e6).toLocaleString("ru-RU", {
      maximumFractionDigits: 2,
    })} млн`;
  if (v >= 1e3)
    return `${(v / 1e3).toLocaleString("ru-RU", {
      maximumFractionDigits: 1,
    })} тыс.`;
  return fmt(v);
}
