/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useApp } from "../context/AppContext";
import { CONFIG } from "../lib/config";
import { coordsFor } from "../lib/coords";
import { isAbchRow, statusConf } from "../lib/status";
import { fmt, plural } from "../lib/utils";

const MAP_USAGE_KEY = "bos_map_usage";

let mapsPromise: Promise<void> | null = null;

function loadYandexMaps(apiKey: string): Promise<void> {
  if (mapsPromise) return mapsPromise;
  mapsPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://api-maps.yandex.ru/2.1/?lang=ru_RU&apikey=${encodeURIComponent(
      apiKey,
    )}`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      mapsPromise = null;
      script.remove();
      reject(new Error("не удалось загрузить API (сеть или блокировка)"));
    };
    document.head.appendChild(script);
  });
  return mapsPromise;
}

function mapUsageToday(): { date: string; count: number } {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(now.getDate()).padStart(2, "0")}`;
  try {
    const raw = localStorage.getItem(MAP_USAGE_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (!data || data.date !== today || typeof data.count !== "number") {
      return { date: today, count: 0 };
    }
    return data;
  } catch {
    return { date: today, count: 0 };
  }
}

function bumpMapUsage(): { date: string; count: number } {
  const usage = mapUsageToday();
  usage.count += 1;
  try {
    localStorage.setItem(MAP_USAGE_KEY, JSON.stringify(usage));
  } catch {
    /* localStorage недоступен */
  }
  return usage;
}

function pieImageUrl(statusAreas: Record<string, number>): string {
  const entries = Object.entries(statusAreas).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, area]) => sum + area, 0);
  const radius = 10;
  let angle = -Math.PI / 2;
  const slices = entries
    .map(([status, area]) => {
      const sweep = total ? (area / total) * Math.PI * 2 : 0;
      const x1 = 12 + radius * Math.cos(angle);
      const y1 = 12 + radius * Math.sin(angle);
      angle += sweep;
      const x2 = 12 + radius * Math.cos(angle);
      const y2 = 12 + radius * Math.sin(angle);
      const large = sweep > Math.PI ? 1 : 0;
      const d = `M12 12 L${x1.toFixed(2)} ${y1.toFixed(2)} A${radius} ${radius} 0 ${large} 1 ${x2.toFixed(
        2,
      )} ${y2.toFixed(2)} Z`;
      return `<path d="${d}" fill="${statusConf(status).hex}"/>`;
    })
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
    `<circle cx="12" cy="12" r="11.5" fill="#ffffff"/>` +
    `<circle cx="12" cy="12" r="10" fill="#e2e8f0"/>${slices}</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

interface GroupedObject {
  coords: [number, number];
  area: number;
  stages: number;
  abch: number;
  statusAreas: Record<string, number>;
}

export function MapPage() {
  const { activeTab, rawData, mapsApiKey, setMapsApiKey, showToast } = useApp();

  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const loadingRef = useRef<Promise<void> | null>(null);
  const signatureRef = useRef<string | null>(null);
  const forceLoadRef = useRef(false);
  const tileTimerRef = useRef<number | null>(null);
  const ensureMapRef = useRef<(keyOverride?: string) => void>(() => {});

  const [notice, setNotice] = useState<ReactNode | null>(null);
  const [noticeVisible, setNoticeVisible] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [usage, setUsage] = useState(() => mapUsageToday());

  const grouped = useMemo(() => {
    const map = new Map<string, GroupedObject>();
    const missing = new Set<string>();
    rawData.forEach((row) => {
      const coords = coordsFor(row.obj);
      if (!coords) {
        if (row.obj) missing.add(row.obj);
        return;
      }
      if (!map.has(row.obj)) {
        map.set(row.obj, {
          coords,
          area: 0,
          stages: 0,
          abch: 0,
          statusAreas: {},
        });
      }
      const group = map.get(row.obj)!;
      group.area += row.areaBuild;
      if (isAbchRow(row)) group.abch++;
      else group.stages++;
      const status = row.status || "Не указан";
      group.statusAreas[status] =
        (group.statusAreas[status] || 0) + (row.areaBuild || 1);
    });
    return { map, missing };
  }, [rawData]);

  const showMapNotice = useCallback((content: ReactNode) => {
    setNotice(content);
    setNoticeVisible(true);
  }, []);

  const hideMapNotice = useCallback(() => {
    setNoticeVisible(false);
  }, []);

  const updateMap = useCallback(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    const signature = [...grouped.map.entries()]
      .map(
        ([city, data]) =>
          `${city}:${data.coords.join(",")}:${Math.round(data.area)}:${
            data.stages
          }:${data.abch}:` +
          Object.entries(data.statusAreas)
            .map(([status, area]) => status + Math.round(area))
            .join("|"),
      )
      .join(";");
    if (signature === signatureRef.current) return;
    signatureRef.current = signature;

    layer.removeAll();
    grouped.map.forEach((data, city) => {
      const stageLines = [
        data.stages ? `Этапов: ${data.stages}` : "",
        data.abch ? `АБЧ: ${data.abch}` : "",
      ].filter(Boolean);
      const placemark = new (window as any).ymaps.Placemark(
        data.coords,
        {
          hintContent: city,
          balloonContentHeader: `<b class="map-balloon-title">${escapeHtml(
            city,
          )}</b>`,
          balloonContentBody: `
        <div class="map-balloon">
          ${stageLines.join("<br>") || "Этапов: 0"}<br>
          Площадь: ${fmt(data.area)} м²<br>
          <a href="#table?obj=${encodeURIComponent(
            city,
          )}">Показать в таблице</a>
        </div>`,
        },
        {
          iconLayout: "default#image",
          iconImageHref: pieImageUrl(data.statusAreas),
          iconImageSize: [24, 24],
          iconImageOffset: [-12, -12],
        },
      );
      layer.add(placemark);
    });
  }, [grouped]);

  const watchMapTiles = useCallback(() => {
    if (tileTimerRef.current) window.clearInterval(tileTimerRef.current);
    let checks = 0;
    tileTimerRef.current = window.setInterval(() => {
      const mapElement = document.getElementById("map");
      if (!mapElement || !mapRef.current) {
        window.clearInterval(tileTimerRef.current!);
        return;
      }
      const tiles = mapElement.querySelectorAll(
        '[class*="ground-pane"] img, [class*="ground-pane"] canvas, [class*="tile"] img, [class*="tile"] canvas',
      ).length;
      if (tiles > 0) {
        window.clearInterval(tileTimerRef.current!);
        hideMapNotice();
        return;
      }
      checks += 1;
      if (checks === 5) {
        const usageNow = mapUsageToday();
        showMapNotice(
          <>
            Карта инициализирована, но тайлы не загрузились. Проверьте
            API-ключ: тип сервиса (должен быть «JavaScript API»), активацию (до
            15 минут) и ограничения по домену. Если ключ верный, дело в сети:
            VPN, прокси, блокировщики и фильтры DNS иногда режут домен
            core-renderer-tiles.maps.yandex.net. Счётчик загрузок:{" "}
            {usageNow.count}/{CONFIG.mapsDailyLimit}.
          </>,
        );
      }
      if (checks >= 10) window.clearInterval(tileTimerRef.current!);
    }, 2000);
  }, [hideMapNotice, showMapNotice]);

  const ensureMap = useCallback(
    (keyOverride?: string) => {
      const key = (keyOverride ?? mapsApiKey).trim();
      if (!key) {
        showMapNotice(
          <>
            Карта недоступна: не задан API-ключ Яндекс.Карт. Ключ нужен от
            сервиса{" "}
            <a
              href="https://developer.tech.yandex.ru/services/"
              target="_blank"
              rel="noopener noreferrer"
            >
              «JavaScript API и Геокодер»
            </a>
            . Вставьте его ниже — он сохранится только в этом браузере и не
            попадёт в репозиторий:
            <div className="map-key-row">
              <input
                type="password"
                className="map-key-input"
                placeholder="Ключ JavaScript API"
                autoComplete="off"
                aria-label="API-ключ Яндекс.Карт"
                value={keyInput}
                onChange={(event) => setKeyInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  if (!keyInput.trim()) return;
                  setMapsApiKey(keyInput.trim());
                  hideMapNotice();
                  ensureMapRef.current(keyInput.trim());
                }}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (!keyInput.trim()) return;
                  setMapsApiKey(keyInput.trim());
                  hideMapNotice();
                  ensureMapRef.current(keyInput.trim());
                }}
              >
                Сохранить и загрузить
              </button>
            </div>
            <div className="map-key-hint">
              Этот же ключ можно передать в адресе страницы:{" "}
              <code>?mapsKey=ВАШ_КЛЮЧ</code>
            </div>
          </>,
        );
        return;
      }

      if (mapRef.current) {
        try {
          mapRef.current.container.fitToViewport();
        } catch {
          /* размер контейнера ещё не пересчитан */
        }
        updateMap();
        return;
      }
      if (loadingRef.current) return;

      const usageNow = mapUsageToday();
      if (!forceLoadRef.current && usageNow.count >= CONFIG.mapsDailyLimit) {
        showMapNotice(
          <>
            Дневной лимит загрузок карты исчерпан: {usageNow.count}/
            {CONFIG.mapsDailyLimit}. Счётчик локальный (для этого браузера) и
            обнуляется в полночь.{" "}
            <button
              type="button"
              className="btn btn-secondary map-force"
              onClick={() => {
                forceLoadRef.current = true;
                hideMapNotice();
                ensureMapRef.current();
              }}
            >
              Загрузить всё равно
            </button>
          </>,
        );
        return;
      }
      forceLoadRef.current = false;
      setUsage(bumpMapUsage());

      loadingRef.current = loadYandexMaps(key)
        .then(
          () =>
            new Promise<void>((resolve, reject) => {
              const ymaps = (window as any).ymaps;
              if (!ymaps) {
                reject(new Error("API Яндекс.Карт не инициализировался"));
                return;
              }
              const timer = window.setTimeout(
                () => reject(new Error("таймаут инициализации карты")),
                15000,
              );
              ymaps.ready(() => {
                window.clearTimeout(timer);
                try {
                  mapRef.current = new ymaps.Map("map", {
                    center: [61.524, 90.318],
                    zoom: 3,
                    controls: ["zoomControl", "fullscreenControl"],
                  });
                  layerRef.current = new ymaps.GeoObjectCollection();
                  mapRef.current.geoObjects.add(layerRef.current);
                  signatureRef.current = null;
                  hideMapNotice();
                  updateMap();
                  watchMapTiles();
                  resolve();
                } catch (error) {
                  reject(error);
                }
              });
            }),
        )
        .catch((error: unknown) => {
          loadingRef.current = null;
          mapsPromise = null;
          const message = error instanceof Error ? error.message : String(error);
          showMapNotice(<>Не удалось загрузить карту: {message}</>);
          showToast("Не удалось загрузить карту: " + message, "error", 7000);
        });
    },
    [
      hideMapNotice,
      keyInput,
      mapsApiKey,
      setMapsApiKey,
      showMapNotice,
      showToast,
      updateMap,
      watchMapTiles,
    ],
  );

  useEffect(() => {
    ensureMapRef.current = ensureMap;
  }, [ensureMap]);

  useEffect(() => {
    if (activeTab === "map") ensureMap();
  }, [activeTab, ensureMap]);

  useEffect(() => {
    updateMap();
  }, [updateMap]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") hideMapNotice();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hideMapNotice]);

  useEffect(
    () => () => {
      if (tileTimerRef.current) window.clearInterval(tileTimerRef.current);
    },
    [],
  );

  const missingText = grouped.missing.size
    ? `Без координат: ${grouped.missing.size} — ${[...grouped.missing]
        .slice(0, 6)
        .join(", ")}${grouped.missing.size > 6 ? "…" : ""}`
    : "";

  return (
    <>
      <div className="map-notice" id="map-notice" hidden={!noticeVisible}>
        {noticeVisible && notice ? (
          <div className="map-notice-inner">{notice}</div>
        ) : null}
      </div>
      <div className="map-meta">
        <span id="map-summary">
          На карте: {grouped.map.size}{" "}
          {plural(grouped.map.size, ["объект", "объекта", "объектов"])} ·
          загрузок карты сегодня: {usage.count}/{CONFIG.mapsDailyLimit}
        </span>
        <span id="map-missing" className="map-missing">
          {missingText}
        </span>
      </div>
      <div id="map" />
    </>
  );
}

function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}
