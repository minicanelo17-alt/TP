"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, BusFront, Check, CircleAlert, CircleCheck, CreditCard, MapPin, Plus, RefreshCw, Send, ShieldCheck, Trash2 } from "lucide-react";
import type { PublicUser } from "@/lib/auth";
import { BUS_CLASSES, CITIES } from "@/lib/types";

type Onboarding = {
  paid: boolean;
  accessType: "paid" | "promo" | null;
  accessMonths: number | null;
  promo: { enabled: boolean; limit: number; months: number; claimed: number; remaining: number; available: boolean };
  paymentStatus: string;
  periodEndsAt: string | null;
  configured: boolean;
  price: string;
  profile: null | { companyName: string; inn: string; ogrn: string | null; licenseNumber: string; phone: string; description: string | null; cities?: string[]; corporateShuttle: boolean; status: string };
  vehicles: { id: string; model: string; busClass: "medium" | "large" | "double_decker"; seats: number; year: number; pricePerDay: number; photoUrl: string | null }[];
};

const steps = ["Регистрация", "Оплата", "Компания и транспорт", "Проверка и публикация"];

export default function CarrierOnboarding() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [data, setData] = useState<Onboarding | null>(null);
  const [citiesDraft, setCitiesDraft] = useState<string[]>([""]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const citiesSynced = useRef(false);
  const lastCityInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    const account = await fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json());
    setUser(account.user || null);
    if (account.user?.role === "carrier") {
      const result = await fetch("/api/carrier/onboarding", { cache: "no-store" });
      if (!result.ok) throw new Error("Не удалось загрузить кабинет перевозчика.");
      const payload = await result.json() as Onboarding;
      setData(payload);
      if (!citiesSynced.current) {
        citiesSynced.current = true;
        const saved = Array.isArray(payload.profile?.cities) && payload.profile.cities.length
          ? payload.profile.cities
          : [""];
        setCitiesDraft(saved);
      }
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => setError("Не удалось загрузить данные. Обновите страницу.")).finally(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    if (data?.paymentStatus !== "pending") return;
    const timer = setInterval(() => { refresh().catch(() => {}); }, 7000);
    return () => clearInterval(timer);
  }, [data?.paymentStatus, refresh]);

  const call = async (url: string, fields?: Record<string, unknown>) => {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields || {}) });
      const body = await result.json();
      if (!result.ok) throw new Error(body.error || "Не удалось выполнить действие.");
      if (body.url) { window.location.assign(body.url); return; }
      await refresh();
      setMessage(url === "/api/carrier/promotion" ? `Бесплатные ${body.months} месяца оформлены. Теперь заполните компанию и транспорт.` : fields?.action === "submit" ? "Анкета отправлена на проверку." : "Данные сохранены.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось выполнить действие.");
    } finally { setBusy(false); }
  };
  const updateCityRow = (index: number, value: string) => {
    setCitiesDraft((prev) => prev.map((item, i) => (i === index ? value : item)));
  };

  const addCityRow = () => {
    setCitiesDraft((prev) => (prev.length >= 50 ? prev : [...prev, ""]));
    requestAnimationFrame(() => lastCityInputRef.current?.focus());
  };

  const removeCityRow = (index: number) => {
    setCitiesDraft((prev) => (prev.length <= 1 ? [""] : prev.filter((_, i) => i !== index)));
  };

  const submit = (event: FormEvent<HTMLFormElement>, action: string) => {
    event.preventDefault();
    const formFields = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (action === "profile") {
      const cleanedCities = citiesDraft.map((c) => c.trim()).filter(Boolean);
      if (!cleanedCities.length) {
        setError("Укажите хотя бы один город, в который вы ездите.");
        return;
      }
      citiesSynced.current = false;
      void call("/api/carrier/onboarding", { ...formFields, cities: cleanedCities, action });
      return;
    }
    void call("/api/carrier/onboarding", { ...formFields, action });
  };

  return <div className="auth-page carrier-page">
    <header className="auth-header"><a className="auth-brand" href="/"><img src="/tp-mark.svg" alt="" /><span>TransPort<span className="auth-brand-dot">.</span></span></a><a className="auth-back" href="/account"><ArrowLeft size={16} /> В аккаунт</a></header>
    <main className="carrier-main">
      <div className="carrier-head"><span className="auth-eyebrow"><span /> ПАРТНЁРАМ TRANSPORT</span><h1>Разместить <em>свой автопарк</em></h1><p>Прозрачный путь от регистрации до публикации. Подписка оплачивается до заполнения анкеты, но её оплаченный месяц начнётся только после проверки и публикации компании.</p></div>
      <div className="carrier-steps">{steps.map((step, index) => <div className={index === 0 || (index === 1 && data?.paid) || (index === 2 && data?.profile) || (index === 3 && data?.profile?.status === "approved") ? "done" : ""} key={step}><b>{index + 1}</b><span>{step}</span></div>)}</div>
      {error && <div className="carrier-alert error" role="alert"><CircleAlert size={18} />{error}</div>}
      {message && <div className="carrier-alert success" role="status"><CircleCheck size={18} />{message}</div>}
      {loading ? <div className="carrier-panel">Загружаем кабинет…</div> : !user || user.role !== "carrier" ? <div className="carrier-panel carrier-empty"><BusFront size={32} /><h2>Начните с регистрации перевозчика</h2><p>Для размещения нужен аккаунт компании. Заказчикам подписка не требуется.</p><a className="carrier-primary" href="/account?role=carrier">Зарегистрироваться <ArrowRight size={17} /></a></div> : data && <>
        <div className="carrier-panel carrier-payment">
          <div className="carrier-panel-heading"><span className="carrier-panel-icon"><CreditCard size={22} /></span><div><span className="auth-overline">ШАГ 01 · РАЗМЕЩЕНИЕ</span><h2>{data.paid ? data.accessType === "promo" ? "Бесплатный период активирован" : "Подписка оплачена" : "Выберите способ размещения"}</h2></div></div>
          {data.paid ? (
            <><p>Доступ к заполнению анкеты открыт. {data.periodEndsAt ? `Период до ${new Date(data.periodEndsAt).toLocaleDateString("ru-RU")}.` : `${data.accessType === "promo" ? `${data.accessMonths || 3} бесплатных месяца` : "Оплаченный месяц"} начнутся после проверки и публикации профиля.`}</p><span className="carrier-paid"><Check size={15} /> {data.accessType === "promo" ? "Акционное размещение · 0 ₽" : "Оплата подтверждена"}</span></>
          ) : (
            <>
              <p>Обычная стоимость — <strong>{data.price}</strong>. Доступ к анкете и автопарку открывается только после оплаты либо активации бесплатного места. Публикация проходит проверку.</p>
              {data.promo.available && <form className="carrier-promo-form" onSubmit={(event) => { event.preventDefault(); const inn = String(new FormData(event.currentTarget).get("inn") || ""); void call("/api/carrier/promotion", { inn }); }}>
                <div><strong>Первые {data.promo.limit} компаний — {data.promo.months} месяца бесплатно</strong><p>Осталось {data.promo.remaining} {data.promo.remaining === 1 ? "место" : "мест"}. Один бесплатный период на один ИНН. Срок начнётся после одобрения компании.</p></div>
                <label>ИНН компании / ИП<input name="inn" inputMode="numeric" pattern="[0-9]{10}|[0-9]{12}" maxLength={12} defaultValue={user.inn || ""} placeholder="10 или 12 цифр" required /></label>
                <button className="carrier-primary" type="submit" disabled={busy}>Активировать бесплатный период <ArrowRight size={16} /></button>
              </form>}
              {!data.promo.available && data.promo.remaining === 0 && <p className="carrier-muted">Все бесплатные места заняты.</p>}
              {data.paymentStatus === "pending" && <div className="carrier-alert"><RefreshCw size={17} /> Ожидаем подтверждения платежа. Страница обновит статус автоматически.</div>}
              {data.configured ? <button className="carrier-primary" type="button" disabled={busy} onClick={() => void call("/api/carrier/payment")}>{busy ? "Подождите…" : `Оплатить ${data.price}`} <ArrowRight size={17} /></button> : <div className="carrier-alert"><CircleAlert size={17} /> Онлайн-оплата пока не подключена владельцем площадки. Если акция доступна, воспользуйтесь бесплатным периодом.</div>}
            </>
          )}
        </div>
        {data.paid && <>
          <div className="carrier-grid">
            <div className="carrier-panel"><div className="carrier-panel-heading"><span className="carrier-panel-icon"><ShieldCheck size={22} /></span><div><span className="auth-overline">ШАГ 02 · КОМПАНИЯ</span><h2>Данные перевозчика</h2></div></div><form className="carrier-form" onSubmit={(event) => submit(event, "profile")} key={data.profile?.status || "new"}><label>Компания / ИП<input name="companyName" required minLength={2} maxLength={150} defaultValue={data.profile?.companyName || user.companyName || ""} /></label><label>ИНН<input name="inn" required pattern="[0-9]{10}|[0-9]{12}" defaultValue={data.profile?.inn || user.inn || ""} placeholder="10 или 12 цифр" /></label><label>Номер лицензии<input name="licenseNumber" required minLength={5} maxLength={100} defaultValue={data.profile?.licenseNumber || ""} /></label><label>Телефон диспетчера<input name="phone" type="tel" required minLength={7} maxLength={40} defaultValue={data.profile?.phone || user.phone || ""} /></label><label>ОГРН / ОГРНИП<input name="ogrn" maxLength={15} defaultValue={data.profile?.ogrn || ""} /></label><div className="carrier-cities-box"><span className="carrier-cities-label"><MapPin size={14} /> Города, в которые вы ездите</span><p className="carrier-muted">Один город — одна строчка. По этим городам заказчики найдут вашу компанию в поиске.</p><div className="carrier-cities-list">{citiesDraft.map((city, idx) => <div className="carrier-city-row" key={idx}><input ref={idx === citiesDraft.length - 1 ? lastCityInputRef : null} type="text" list="tp-carrier-cities-list" maxLength={100} value={city} onChange={(e) => updateCityRow(idx, e.target.value)} placeholder={idx === 0 ? "Например: Санкт-Петербург" : "Введите название города"} aria-label={`Город ${idx + 1}`} /><button type="button" className="carrier-city-remove" title="Удалить город" aria-label={`Удалить город ${idx + 1}`} onClick={() => removeCityRow(idx)}><Trash2 size={15} /></button></div>)}</div><datalist id="tp-carrier-cities-list">{CITIES.map((city) => <option key={city} value={city} />)}</datalist>{citiesDraft.length < 50 && <button type="button" className="carrier-city-add" onClick={addCityRow}><Plus size={15} /> Добавить город</button>}</div><label>О компании<textarea name="description" rows={3} maxLength={2000} defaultValue={data.profile?.description || ""} placeholder="Опыт работы, особенности автопарка, условия подачи" /></label><label className="carrier-checkbox"><input type="checkbox" name="corporateShuttle" defaultChecked={Boolean(data.profile?.corporateShuttle)} /><span>Занимаемся корпоративной развозкой сотрудников</span></label><button className="carrier-primary" disabled={busy}>Сохранить компанию <Check size={16} /></button></form></div>
            <div className="carrier-panel"><div className="carrier-panel-heading"><span className="carrier-panel-icon"><BusFront size={22} /></span><div><span className="auth-overline">ШАГ 03 · АВТОПАРК</span><h2>Мой транспорт</h2></div></div>{data.vehicles.length ? <div className="carrier-vehicles">{data.vehicles.map((v) => <div className="carrier-vehicle" key={v.id}>{v.photoUrl && <img src={v.photoUrl} alt={v.model} />}<div><strong>{v.model}</strong><span>{BUS_CLASSES[v.busClass]} · {v.seats} мест · {v.year} г. · {v.pricePerDay.toLocaleString("ru-RU")} ₽/день</span></div><button title="Удалить" aria-label={`Удалить ${v.model}`} disabled={busy} onClick={() => void call("/api/carrier/onboarding", { action: "deleteVehicle", id: v.id })}><Trash2 size={16} /></button></div>)}</div> : <p className="carrier-muted">Пока нет транспорта. Добавьте хотя бы одну машину.</p>}
              <form className="carrier-form" onSubmit={(event) => { submit(event, "vehicle"); event.currentTarget.reset(); }}><label>Марка и модель<input name="model" required maxLength={100} placeholder="Yutong ZK6122" /></label><label>Класс автобуса<select name="busClass" required defaultValue=""><option value="" disabled>Выберите класс</option>{Object.entries(BUS_CLASSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><div className="carrier-form-row"><label>Мест<input name="seats" required type="number" min={1} max={100} /></label><label>Год<input name="year" required type="number" min={1990} max={new Date().getFullYear() + 1} /></label></div><label>Цена за день, ₽<input name="pricePerDay" required type="number" min={1} max={10000000} /></label><label>HTTPS-ссылка на фото<input name="photoUrl" type="url" placeholder="https://.../bus.jpg" /></label><p className="carrier-muted">На этом этапе фото добавляется по ссылке. Загрузку файлов с устройства подключим с отдельным хранилищем.</p><button className="carrier-primary" disabled={busy || !data.profile}><Plus size={17} /> Добавить транспорт</button></form>
            </div>
          </div>
          <div className="carrier-panel carrier-submit"><div><span className="auth-overline">ШАГ 04 · ПРОВЕРКА</span><h2>{data.profile?.status === "approved" ? "Компания опубликована в каталоге" : data.profile?.status === "pending_review" ? "Анкета на проверке" : "Всё готово к проверке?"}</h2><p>{data.profile?.status === "approved" ? "Ваша карточка уже доступна заказчикам на сайте. При обновлении городов или транспорта изменения сразу отразятся в каталоге." : data.profile?.status === "pending_review" ? "После проверки документов администратор опубликует ваш автопарк. До одобрения он не виден в каталоге." : "Заполните данные компании, укажите города обслуживания, добавьте хотя бы одну машину и отправьте анкету на проверку."}</p></div><button className="carrier-primary" type="button" disabled={busy || !data.profile || !data.vehicles.length || !(data.profile.cities && data.profile.cities.length) || data.profile.status === "pending_review" || data.profile.status === "approved"} onClick={() => void call("/api/carrier/onboarding", { action: "submit" })}><Send size={17} /> {data.profile?.status === "approved" ? "Опубликовано" : "Отправить на проверку"}</button></div>
        </>}
      </>}
    </main>
    <footer className="auth-footer">© 2026 TransPort · Заказные перевозки по России</footer>
  </div>;
}
