"use client";

import { useCallback, useEffect, useState } from "react";
import { BusFront, Mail } from "lucide-react";
import "./owner-moderation.css";

type Vehicle = { id: string; model: string; busClass: string; seats: number; year: number; pricePerDay: number; photoUrl: string | null };
type Application = {
  userId: string; status: string; companyName: string; inn: string; ogrn: string | null; licenseNumber: string;
  phone: string; description: string | null; corporateShuttle: boolean; email: string; updatedAt: string; vehicles: Vehicle[];
};
type Ticket = { id: number; email: string; message: string; createdAt: string };

const busLabel: Record<string, string> = { medium: "средний", large: "большой", double_decker: "двухэтажный" };
const dateText = (value: string) => new Date(value).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
const money = (n: number) => new Intl.NumberFormat("ru-RU").format(n) + " ₽";

export default function OwnerModeration({ onChanged }: { onChanged?: () => void }) {
  const [apps, setApps] = useState<Application[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [cities, setCities] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const [appResponse, ticketResponse] = await Promise.all([
      fetch("/api/owner/applications", { cache: "no-store" }),
      fetch("/api/owner/support", { cache: "no-store" }),
    ]);
    if (!appResponse.ok || !ticketResponse.ok) throw new Error("Не удалось загрузить анкеты и обращения.");
    setApps((await appResponse.json()).applications);
    setTickets((await ticketResponse.json()).tickets);
  }, []);

  useEffect(() => {
    load().catch(() => setError("Не удалось загрузить анкеты и обращения."));
  }, [load]);

  const decide = async (app: Application, decision: "approve" | "reject") => {
    const list = (cities[app.userId] || "").split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (decision === "approve" && !list.length) {
      setError("Укажите города, которые обслуживает компания: без них её не найдут в поиске.");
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
      setNotice(decision === "approve" ? `«${app.companyName}» опубликована в каталоге.` : `Анкета «${app.companyName}» отклонена.`);
      await load();
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка сохранения.");
    } finally {
      setBusy("");
    }
  };

  const pending = apps.filter((a) => a.status === "pending_review");
  const published = apps.filter((a) => a.status === "approved");

  return <>
    <div id="owner-applications" className="owner-card owner-moderation">
      <h2>Анкеты перевозчиков на проверке · {pending.length}</h2>
      <p>Компания появится в каталоге только после подтверждения. Укажите города, которые она обслуживает. Бесплатный период начнётся после публикации.</p>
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
          <label className="owner-app-cities">Города обслуживания (через запятую)
            <input value={cities[app.userId] || ""} placeholder="Москва, Санкт-Петербург, Казань" onChange={(e) => setCities({ ...cities, [app.userId]: e.target.value })} />
          </label>
          <div className="owner-app-actions">
            <button type="button" disabled={busy === app.userId} onClick={() => void decide(app, "approve")}>Подтвердить и опубликовать</button>
            <button type="button" className="owner-app-reject" disabled={busy === app.userId} onClick={() => void decide(app, "reject")}>Отклонить</button>
          </div>
        </article>
      )) : <div className="owner-empty">Новых анкет на проверке нет.</div>}
      {published.length > 0 && <details className="owner-app-published">
        <summary>Опубликованные компании из анкет · {published.length}</summary>
        <ul>{published.map((a) => <li key={a.userId}>{a.companyName} · {a.email}</li>)}</ul>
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
