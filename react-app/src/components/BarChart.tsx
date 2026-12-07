interface BarItem {
  label: string;
  value: number;
  percent: number;
  color?: string;
  onClick?: () => void;
}

export function BarChart({ items }: { items: BarItem[] }) {
  if (!items.length) return <div className="empty-state">Нет данных</div>;
  return (
    <div className="bar-chart">
      {items.map((item) => {
        const clickable = Boolean(item.onClick);
        return (
          <div
            key={item.label}
            className={`bar-item${clickable ? " clickable" : ""}`}
            role={clickable ? "button" : undefined}
            tabIndex={clickable ? 0 : undefined}
            aria-label={
              clickable ? `Показать объекты: ${item.label}` : undefined
            }
            onClick={item.onClick}
            onKeyDown={(event) => {
              if (!clickable) return;
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              item.onClick?.();
            }}
          >
            <div className="bar-label">{item.label}</div>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{
                  width: `${Math.min(100, Math.max(0, item.percent))}%`,
                  background: item.color,
                }}
              />
            </div>
            <div className="bar-value">
              {item.value.toLocaleString("ru-RU", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
