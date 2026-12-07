import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Ошибка интерфейса", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="main-content">
        <div className="container">
          <div className="chart-card">
            <h3 className="chart-title">Не удалось отрисовать раздел</h3>
            <div className="load-error">{this.state.error.message}</div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: 12 }}
              onClick={() => window.location.reload()}
            >
              Перезагрузить
            </button>
          </div>
        </div>
      </div>
    );
  }
}
