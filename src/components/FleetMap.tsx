"use client";
import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";

export default function FleetMap({
  points,
}: {
  points: {
    id: number;
    lat: number;
    lon: number;
    model: string;
    order_id: number | null;
  }[];
}) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const ids = useRef("");
  const [failure, setFailure] = useState(false);
  const [reset, setReset] = useState(0);
  useEffect(() => {
    const div = host.current!;
    const m = L.map(div, { scrollWheelZoom: false }).setView([55, 37], 12);
    map.current = m;
    const url =
      process.env.NEXT_PUBLIC_FLEET_TILES ||
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    L.tileLayer(url, {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    })
      .on("tileerror", () => setFailure(true))
      .addTo(m);
    const obs = new ResizeObserver(() => m.invalidateSize());
    obs.observe(div);
    return () => {
      obs.disconnect();
      m.remove();
      map.current = null;
      ids.current = "";
    };
  }, []);
  useEffect(() => {
    const m = map.current!;
    const group = L.layerGroup().addTo(m);
    const bounds = L.latLngBounds([]);
    points.forEach((p) => {
      const pos = L.latLng(p.lat, p.lon);
      const tag = document.createElement("strong");
      tag.textContent = p.order_id ? p.model + " · № " + p.order_id : p.model;
      L.circleMarker(pos, {
        color: "#fff",
        fillColor: "#077457",
        fillOpacity: 1,
        weight: 3,
        radius: 10,
      })
        .bindTooltip(tag, {
          permanent: points.length === 1,
          direction: "top",
          offset: [0, -9],
        })
        .addTo(group);
      bounds.extend(pos);
    });
    const key = points.map((p) => p.id).join(",") + "-" + reset;
    if (
      ids.current !== key ||
      (points.length === 1 && !m.getBounds().contains(bounds))
    ) {
      m.fitBounds(bounds, { maxZoom: 15, padding: [35, 35] });
      ids.current = key;
    }
    return () => {
      group.remove();
    };
  }, [points, reset]);
  return (
    <div>
      <div className="fm-map" ref={host} aria-label="Расположение транспорта" />
      <div className="fm-row">
        <button type="button" onClick={() => setReset((n) => n + 1)}>
          Вернуть к автобусам
        </button>
        {failure && (
          <small>Часть карты не загрузилась. Данные рейса доступны ниже.</small>
        )}
      </div>
    </div>
  );
}
