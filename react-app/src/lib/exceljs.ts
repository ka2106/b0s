/* global ExcelJS */
const EXCELJS_SRC =
  "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
const EXCELJS_SRI =
  "sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz";

let excelJsPromise: Promise<typeof ExcelJS> | null = null;

export function ensureExcelJs(): Promise<typeof ExcelJS> {
  if (typeof window !== "undefined" && "ExcelJS" in window) {
    return Promise.resolve(
      (window as unknown as { ExcelJS: typeof ExcelJS }).ExcelJS,
    );
  }
  if (excelJsPromise) return excelJsPromise;

  excelJsPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = EXCELJS_SRC;
    script.integrity = EXCELJS_SRI;
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "no-referrer";
    script.onload = () => {
      const lib = (window as unknown as { ExcelJS?: typeof ExcelJS }).ExcelJS;
      if (!lib) reject(new Error("ExcelJS не инициализировался"));
      else resolve(lib);
    };
    script.onerror = () => {
      excelJsPromise = null;
      script.remove();
      reject(new Error("не удалось загрузить ExcelJS (проверьте сеть)"));
    };
    document.head.appendChild(script);
  });

  return excelJsPromise;
}
