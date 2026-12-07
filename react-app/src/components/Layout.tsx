import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useApp } from "../context/AppContext";
import type { TabId } from "../context/AppContext";

const TABS: { id: TabId; label: string }[] = [
  { id: "dashboard", label: "Дашборд" },
  { id: "table", label: "Таблица" },
  { id: "map", label: "Карта" },
  { id: "compare", label: "Сравнение" },
];

function updatedText(
  ts: number | null,
  label: string,
): { text: string; title: string } {
  if (!ts) return { text: "", title: "" };
  const date = new Date(ts);
  const time = date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const sameDay = date.toDateString() === new Date().toDateString();
  const day = date.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
  });
  return {
    text: sameDay ? `${label} ${time}` : `${label} ${day}, ${time}`,
    title: date.toLocaleString("ru-RU"),
  };
}

function ToastItem({
  message,
  type,
  onDismiss,
}: {
  message: string;
  type: string;
  onDismiss: () => void;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div
      className={`toast toast-${type}${shown ? " show" : ""}`}
      role={type === "error" ? "alert" : "status"}
      onClick={onDismiss}
    >
      {message}
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const {
    activeTab,
    navigate,
    refresh,
    loading,
    dataTs,
    dataLabel,
    themeMode,
    themeIcon,
    themeTitle,
    toggleTheme,
    showBVS,
    setShowBVS,
    printReport,
    toasts,
    dismissToast,
  } = useApp();

  const [reportOpen, setReportOpen] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const navRefs = useRef(new Map<TabId, HTMLButtonElement>());
  const updated = updatedText(dataTs, dataLabel);

  useEffect(() => {
    if (!reportOpen) return;
    const onDocumentClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setReportOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReportOpen(false);
    };
    document.addEventListener("click", onDocumentClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDocumentClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [reportOpen]);

  const onNavKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next =
      TABS[
        (index + (event.key === "ArrowRight" ? 1 : -1) + TABS.length) %
          TABS.length
      ];
    navRefs.current.get(next.id)?.focus();
    navigate(next.id);
  };

  const report = (mode: "all" | "dashboard" | "table") => {
    setReportOpen(false);
    printReport(mode);
  };

  return (
    <>
      <div className="app">
        <header>
          <div className="logo-wrap">
            <div className="logo-mark">Б</div>
            <div className="logo-text">БОС · Аналитика</div>
          </div>

          <div className="header-controls">
            <button
              className="btn btn-secondary btn-refresh"
              type="button"
              title="Обновить данные из Google Sheets"
              onClick={refresh}
              disabled={loading}
            >
              ⟳ Обновить
            </button>
            <span className="updated-at" id="updated-at" title={updated.title}>
              {updated.text}
            </span>
            <button
              className="btn btn-secondary btn-icon"
              id="btn-theme"
              type="button"
              aria-pressed={themeMode === "dark"}
              title={themeTitle}
              aria-label={themeTitle}
              onClick={toggleTheme}
            >
              {themeIcon}
            </button>
            <details
              className="report-menu"
              id="report-menu"
              ref={menuRef}
              open={reportOpen}
              onToggle={(event) => setReportOpen(event.currentTarget.open)}
            >
              <summary
                className="btn btn-secondary"
                title="Печать или сохранение в PDF"
              >
                Отчёт PDF
              </summary>
              <div className="report-menu-list">
                <button
                  type="button"
                  className="report-menu-item"
                  data-print-mode="all"
                  onClick={() => report("all")}
                >
                  Сводный отчёт
                </button>
                <button
                  type="button"
                  className="report-menu-item"
                  data-print-mode="dashboard"
                  onClick={() => report("dashboard")}
                >
                  Только дашборд
                </button>
                <button
                  type="button"
                  className="report-menu-item"
                  data-print-mode="table"
                  onClick={() => report("table")}
                >
                  Только реестр
                </button>
                <div className="report-menu-hint">
                  В диалоге печати: A4 · альбомная · масштаб 100 % · фоновая
                  графика
                </div>
              </div>
            </details>
            <label className="switch-wrap">
              <div className="switch">
                <input
                  type="checkbox"
                  id="toggle-bvs"
                  checked={showBVS}
                  onChange={(event) => setShowBVS(event.target.checked)}
                />
                <span className="slider" />
              </div>
              Показывать БВС
            </label>
            <nav
              className="nav-tabs"
              role="tablist"
              aria-label="Разделы дашборда"
            >
              {TABS.map((tab, index) => (
                <button
                  key={tab.id}
                  ref={(element) => {
                    if (element) navRefs.current.set(tab.id, element);
                    else navRefs.current.delete(tab.id);
                  }}
                  className={`nav-btn${activeTab === tab.id ? " active" : ""}`}
                  id={`btn-tab-${tab.id}`}
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  aria-controls={`tab-${tab.id}`}
                  tabIndex={activeTab === tab.id ? 0 : -1}
                  data-tab={tab.id}
                  type="button"
                  onClick={() => navigate(tab.id)}
                  onKeyDown={(event) => onNavKeyDown(event, index)}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>
        </header>

        <div className="loading-bar" id="loading-bar" hidden={!loading} />

        <div className="main-content" id="main-content">
          <div className="container">
            <div className="print-only print-header">
              <h1 id="print-title">БОС · Аналитика — Реестр объектов</h1>
              <div className="print-meta">
                <span id="print-date" /> · <span id="print-count" />
              </div>
              <div className="print-meta">
                Выборка: <span id="print-filters" />
              </div>
              <div className="print-meta">
                Источник: Google Sheets · данные на{" "}
                <span id="print-data-date" />
              </div>
            </div>
            {children}
          </div>
        </div>
      </div>

      <div className="toast-container" id="toast-container" aria-live="polite">
        {toasts.map((toast) => (
          <ToastItem
            key={toast.id}
            message={toast.message}
            type={toast.type}
            onDismiss={() => dismissToast(toast.id)}
          />
        ))}
      </div>
    </>
  );
}
