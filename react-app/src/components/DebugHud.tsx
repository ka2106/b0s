import { useEffect } from "react";

interface Metrics {
  frames: number;
  since: number;
  fps: number;
  worstFrame: number;
  lastFrame: number;
  longTasks: number;
  longTaskMax: number;
  hides: number;
  tiles: number;
  tileSum: number;
  tileMax: number;
  tileSlow: number;
}

/** Диагностический оверлей ?debug=1 — как в исходном приложении. */
export function DebugHud() {
  useEffect(() => {
    if (!/[?&]debug=1(?:&|$)/.test(window.location.search)) return;

    const hud = document.createElement("div");
    hud.className = "perf-hud";
    hud.setAttribute("role", "status");
    hud.setAttribute("aria-live", "off");
    document.body.appendChild(hud);

    const metrics: Metrics = {
      frames: 0,
      since: performance.now(),
      fps: 0,
      worstFrame: 0,
      lastFrame: performance.now(),
      longTasks: 0,
      longTaskMax: 0,
      hides: 0,
      tiles: 0,
      tileSum: 0,
      tileMax: 0,
      tileSlow: 0,
    };

    let frameId = 0;
    const frameTick = (now: number) => {
      metrics.frames += 1;
      metrics.worstFrame = Math.max(metrics.worstFrame, now - metrics.lastFrame);
      metrics.lastFrame = now;
      if (now - metrics.since >= 1000) {
        metrics.fps = Math.round((metrics.frames * 1000) / (now - metrics.since));
        metrics.frames = 0;
        metrics.since = now;
      }
      frameId = requestAnimationFrame(frameTick);
    };
    frameId = requestAnimationFrame(frameTick);

    const observers: PerformanceObserver[] = [];
    try {
      const observer = new PerformanceObserver((list) => {
        list.getEntries().forEach((entry) => {
          metrics.longTasks += 1;
          metrics.longTaskMax = Math.max(metrics.longTaskMax, entry.duration);
        });
      });
      observer.observe({ entryTypes: ["longtask"] });
      observers.push(observer);
    } catch {
      /* API нет */
    }

    try {
      const observer = new PerformanceObserver((list) => {
        list.getEntries().forEach((entry) => {
          if (!/tiles/.test(entry.name)) return;
          metrics.tiles += 1;
          metrics.tileSum += entry.duration;
          metrics.tileMax = Math.max(metrics.tileMax, entry.duration);
          if (entry.duration > 500) metrics.tileSlow += 1;
        });
      });
      observer.observe({ type: "resource", buffered: true });
      observers.push(observer);
    } catch {
      /* API нет */
    }

    const onVisibility = () => {
      if (document.hidden) metrics.hides += 1;
    };
    document.addEventListener("visibilitychange", onVisibility);

    const paint = () => {
      const tileAvg = metrics.tiles
        ? Math.round(metrics.tileSum / metrics.tiles)
        : 0;
      const memory = (
        performance as Performance & {
          memory?: { usedJSHeapSize: number };
        }
      ).memory;
      const heap = memory
        ? `${Math.round(memory.usedJSHeapSize / 1048576)} МБ`
        : "—";
      const canvas = document.querySelector<HTMLCanvasElement>("#map canvas");
      const href =
        Array.from(document.querySelectorAll<HTMLAnchorElement>("#map a"))
          .map((a) => a.href)
          .find((value) => /[?&]ll=/.test(value)) || "";
      const position = href.match(/ll=([\d.-]+),([\d.-]+)&z=(\d+)/);
      hud.textContent = [
        `fps ${metrics.fps} · худший кадр ${Math.round(metrics.worstFrame)} мс`,
        `длинных задач ${metrics.longTasks} (макс ${Math.round(metrics.longTaskMax)} мс)`,
        `тайлы ${metrics.tiles} · сред ${tileAvg} мс · макс ${Math.round(
          metrics.tileMax,
        )} мс · >500 мс ${metrics.tileSlow}`,
        `heap ${heap} · узлов ${
          document.querySelectorAll("*").length
        } · dpr ${window.devicePixelRatio}`,
        `экран ${screen.width}×${screen.height} · окно ${innerWidth}×${innerHeight} · уходов в фон ${metrics.hides}`,
        canvas
          ? `canvas ${canvas.width}×${canvas.height}`
          : "карта не инициализирована",
        `маркеров ${
          document.querySelectorAll("#map ymaps.ymaps-2-1-79-image").length
        }` + (position ? ` · zoom ${position[3]}` : ""),
        navigator.onLine ? "сеть: online" : "сеть: offline",
      ].join("\n");
    };
    paint();
    const timer = window.setInterval(paint, 500);

    return () => {
      cancelAnimationFrame(frameId);
      window.clearInterval(timer);
      observers.forEach((observer) => observer.disconnect());
      document.removeEventListener("visibilitychange", onVisibility);
      hud.remove();
    };
  }, []);

  return null;
}
