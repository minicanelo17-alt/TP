"use client";

import { useCallback, useEffect, useState } from "react";
import { BusFront, CheckCircle2, CircleAlert, Mail, MapPin, Plus, RefreshCw, Trash2 } from "lucide-react";
import { CITIES } from "@/lib/types";
import "./owner-moderation.css";

type Vehicle = { id: string; model: string; busClass: string; seats: number; year: number; pricePerDay: number; photoUrl: string | null };
type Application = {
  userId: string; status: string; companyName: string; inn: string; ogrn: string | null; licenseNumber: string;
  phone: string; description: string | null; cities: string[]; published: boolean; corporateShuttle: boolean; email: string; updatedAt: string; vehicles: Vehicle[];
};
type Ticket = { id: number; email: string; message: string; createdAt: string };

const busLabel: Record<string, string> = { medium: "средний", large: "большой", double_decker: "двухэтажный" };
const dateText = (value: string) => new Date(value).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
const money = (n: number) => new Intl.NumberFormat("ru-RU").format(n) + " ₽";

export default function OwnerModeration({ onChanged }: { onChanged?: () => void }) {
  const [apps, setApps] = useState<Application[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [cityRows, setCityRows] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const [appResponse, ticketResponse] = await Promise.all([
      fetch("/api/owner/applications", { cache: "no-store" }),
      fetch("/api/owner/support", { cache: "no-store" }),
    ]);
    if (!appResponse.ok || !ticketResponse.ok) throw new Error("Не удалось загрузить анкеты и обращения.");
    const loadedApps = (await appResponse.json()).applications as Application[];
    setApps(loadedApps);
    setCityRows((prev) => {
      const next: Record<string, string[]> = { ...prev };
      for (const app of loadedApps) {
        if (!next[app.userId]) {
          next[app.userId] = app.cities?.length ? [...app.cities] : [""];
        }
      }
      return next;
    });
    setTickets((await ticketResponse.json()).tickets);
  }, []);

  useEffect(() => {
    load().catch(() => setError("Не удалось загрузить анкеты и обращения."));
  }, [load]);

  const rowsFor = (app: Application) => cityRows[app.userId] ?? (app.cities?.length ? app.cities : [""]);

  const setAppCities = (userId: string, updater: (prev: string[]) => string[]) => {
    setCityRows((prev) => {
      const current = prev[userId] ?? [""];
      return { ...prev, [userId]: updater(current) };
    });
  };

  const decide = async (app: Application, decision: "approve" | "reject" | "republish") => {
    const list = rowsFor(app).map((s) => s.trim()).filter(Boolean);
    if ((decision === "approve" || decision === "republish") && !list.length) {
      setError("Укажите хотя бы один город, который обслуживает компания: без него её не найдут в поиске.");
      return;
    }
    if (decision === "reject" && !window.confirm(`Отклонить анкету «${app.companyName}»?`)) return;
    setBusy(app.userId); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/applications", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: app.userId, decision, cities: list }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось сохранить решение.");
      setCityRows((prev) => ({ ...prev, [app.userId]: list.length ? list : [""] }));
      setNotice(
        decision === "approve"
          ? `«${app.companyName}» одобрена и опубликована в каталоге.`
          : decision === "republish"
            ? `Карточка «${app.companyName}» и список городов обновлены в каталоге.`
            : `Анкета «${app.companyName}» отклонена.`,
      );
      await load();
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка сохранения.");
    } finally {
      setBusy("");
    }
  };

  const renderCitiesEditor = (app: Application) => {
    const rows = rowsFor(app);
    return (
      <div className="owner-app-cities">
        <span className="owner-app-cities-title"><MapPin size={14} /> Города обслуживания (одна строчка — один город)</span>
        <div className="owner-app-cities-list">
          {rows.map((city, idx) => (
            <div className="owner-city-row" key={idx}>
              <input
                list="tp-owner-cities-list"
                value={city}
                maxLength={100}
                placeholder={idx === 0 ? "Например: Санкт-Петербург" : "Введите город"}
                onChange={(e) => setAppCities(app.userId, (prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))}
              />
              <button
                type="button"
                className="owner-city-remove"
                title="Удалить город"
                aria-label="Удалить город"
                onClick={() => setAppCities(app.userId, (prev) => (prev.length <= 1 ? [""] : prev.filter((_, i) => i !== idx)))}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
        {rows.length < 50 && (
          <button
            type="button"
            className="owner-city-add"
            onClick={() => setAppCities(app.userId, (prev) => (prev.length >= 50 ? prev : [...prev, ""]))}
          >
            <Plus size={14} /> Добавить город
          </button>
        )}
      </div>
    );
  };

  const pending = apps.filter((a) => a.status === "pending_review");
  const published = apps.filter((a) => a.status === "approved");
  const hasUnpublishedApproved = published.some((a) => !a.published || !a.cities.length);

  return <>
    <datalist id="tp-owner-cities-list">{CITIES.map((city) => <option key={city} value={city} />)}</datalist>
    <div id="owner-applications" className="owner-card owner-moderation">
      <h2>Анкеты перевозчиков на проверке · {pending.length}</h2>
      <p>Города подставляются из анкеты перевозчика — при необходимости их можно дополнить или поправить перед публикацией. Бесплатный период начнётся после публикации.</p>
      {error && <p className="owner-moderation-error" role="alert">{error}</p>}
      {notice && <p className="owner-moderation-notice" role="status">{notice}</p>}
      {pending.length ? pending.map((app) => (
        <article className="owner-app" key={app.userId}>
          <div className="owner-app-head">
            <div>
              <strong>{app.companyName}</strong>
              <small>ИНН {app.inn} · лицензия {app.licenseNumber} · {app.phone} · {app.email}</small>
              <small>Отправлено: {dateText(app.updatedAt)}{app.corporateShuttle ? " · корпоративные перевозки" : ""}</small>
            </div>
          </div>
          {app.description && <p className="owner-app-about">{app.description}</p>}
          <ul className="owner-app-vehicles">
            {app.vehicles.map((v) => (
              <li key={v.id}><BusFront size={15} /> {v.model} · {v.seats} мест · {busLabel[v.busClass] || v.busClass} · {v.year} г. · {money(v.pricePerDay)} / день{v.photoUrl ? " · есть фото" : ""}</li>
            ))}
          </ul>
          {renderCitiesEditor(app)}
          <div className="owner-app-actions">
            <button type="button" disabled={busy === app.userId} onClick={() => void decide(app, "approve")}>Подтвердить и опубликовать</button>
            <button type="button" className="owner-app-reject" disabled={busy === app.userId} onClick={() => void decide(app, "reject")}>Отклонить</button>
          </div>
        </article>
      )) : <div className="owner-empty">Новых анкет на проверке нет.</div>}
      {published.length > 0 && <details className="owner-app-published" open={hasUnpublishedApproved}>
        <summary>Одобренные компании из анкет · {published.length}</summary>
        <div className="owner-app-published-list">
          {published.map((app) => (
            <article className="owner-app owner-app-approved" key={app.userId}>
              <div className="owner-app-head">
                <div>
                  <strong>{app.companyName}</strong>
                  <small>ИНН {app.inn} · {app.phone} · {app.email}</small>
                </div>
                <span className={`owner-app-badge ${app.published ? "live" : "missing"}`}>
                  {app.published ? <><CheckCircle2 size={14} /> В каталоге</> : <><CircleAlert size={14} /> Не в каталоге</>}
                </span>
              </div>
              {renderCitiesEditor(app)}
              <div className="owner-app-actions">
                <button type="button" disabled={busy === app.userId} onClick={() => void decide(app, "republish")}>
                  <RefreshCw size={14} /> {app.published ? "Обновить города и карточку" : "Опубликовать в каталог"}
                </button>
              </div>
            </article>
          ))}
        </div>
      </details>}
    </div>

    <div id="owner-support" className="owner-card owner-moderation">
      <h2>Обращения с сайта · {tickets.length}</h2>
      <p>Вопросы из формы поддержки на сайте. Новые обращения появляются здесь сразу после отправки.</p>
      {tickets.length ? <div className="owner-list">{tickets.map((t) => (
        <div className="owner-entry owner-ticket" key={t.id}>
          <div>
            <strong><Mail size={14} /> {t.email || "email не указан"}</strong>
            <small>№ {t.id} · {dateText(t.createdAt)}</small>
            <p>{t.message}</p>
          </div>
        </div>
      ))}</div> : <div className="owner-empty">Обращений пока нет.</div>}
    </div>
  </>;
}
