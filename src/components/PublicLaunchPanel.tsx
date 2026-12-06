"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Download, Globe, ShieldCheck } from "lucide-react";
import type { Carrier } from "@/lib/types";
import type { Notify } from "@/lib/client";
import { Button } from "./ui";

export default function PublicLaunchPanel({ fleet, notify }: { fleet: Carrier[]; notify: Notify }) {
  const [url, setUrl] = useState("");
  useEffect(() => { setUrl(window.location.origin); }, []);

  const exportCarriersCsv = () => {
    const header = "company;model;kind;seats;fleetSize;licenseNumber;price;phone;email;cities;inn;year;image_url";
    const lines = fleet.map((c) => [c.name, c.model, c.kind, c.seats, c.fleetSize || 1,
      c.licenseNumber || "", c.price, c.phone, c.email, `"${(c.cities || []).join(", ")}"`,
      c.inn || "", c.year || "", c.image.startsWith("https://") ? c.image : ""].join(";"));
    const blob = new Blob(["\uFEFF" + [header, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "transport-demo-carriers.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    notify("Демонстрационный список перевозчиков выгружен. Реальный каталог находится в рабочей панели.");
  };

  return (
    <div className="stack-form">
      <div className="content-panel launch-hero-card">
        <div className="intro-with-action">
          <div>
            <span className="eyebrow dark-eyebrow"><Globe size={14} /> ПУБЛИЧНАЯ ССЫЛКА TRANSPORT</span>
            <h3>Текущий адрес сайта</h3>
            <p>{url ? <a href={url} target="_blank" rel="noopener noreferrer">{url} <ArrowUpRight size={14} /></a> : "Определяем адрес…"}</p>
            <p>Статус приложения, HTTPS и собственный домен проверяйте в разделе «Домены» Amvera. Работоспособность сервера можно проверить по адресу <a href="/api/health" target="_blank" rel="noopener noreferrer">/api/health</a>.</p>
          </div>
          <Button secondary onClick={exportCarriersCsv}><Download size={15} /> Выгрузить демо-CSV</Button>
        </div>
      </div>
      <div className="content-panel">
        <div className="panel-title"><span className="panel-icon"><ShieldCheck size={21} /></span><div><h3>Рабочее приложение и база данных</h3><p>Next.js 16 · PostgreSQL · защищённая панель владельца /owner</p></div></div>
        <p>Для обновлений используйте GitHub-репозиторий TP и конфигурацию <b>amvera.yml</b>. Переменные <b>DATABASE_URL</b>, <b>PLATFORM_ADMIN_LOGIN</b> и <b>PLATFORM_ADMIN_KEY</b> задаются как секреты в Amvera, а не копируются из этой страницы.</p>
        <p className="help-text">Это вкладка прежней версии кабинета. Выгрузка CSV и остальные функции в этом разделе показывают данные вашего браузера. Для настоящего тарифа, каталога, отзывов и аналитики откройте «Рабочую панель».</p>
      </div>
    </div>
  );
}
