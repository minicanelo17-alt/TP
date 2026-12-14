"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, BusFront, Check, CircleAlert, KeyRound, LockKeyhole, LogOut, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import type { PublicUser } from "@/lib/auth";

const allowedReturn = () => {
  const next = new URLSearchParams(window.location.search).get("next");
  return ["/?view=orders", "/?view=favorites", "/?view=security"].includes(next || "") ? next : null;
};

const benefits = [
  "Один аккаунт для всех ваших поездок",
  "Прямой контакт с перевозчиками",
  "Без комиссии для заказчиков",
];

export default function AccountClient() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"login" | "register">("register");
  const [role, setRole] = useState<"customer" | "carrier">("customer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("role") === "carrier") setRole("carrier");
    if (params.get("mode") === "login") setMode("login");
    fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" })
      .then(async (result) => {
        if (result.ok) {
          const data = await result.json();
          if (data.user && allowedReturn()) {
            window.location.replace(allowedReturn()!);
            return;
          }
          setUser(data.user || null);
        }
      })
      .catch(() => setError("Не удалось проверить сеанс. Обновите страницу."))
      .finally(() => setLoading(false));
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const result = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ...values, ...(mode === "register" ? { role } : {}) }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || "Не удалось выполнить запрос.");
      if (allowedReturn()) {
        window.location.assign(allowedReturn()!);
        return;
      }
      if (data.user?.role === "carrier") {
        window.location.assign("/account/carrier");
        return;
      }
      setUser(data.user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось выполнить запрос.");
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      if (!result.ok) throw new Error("Не удалось выйти из аккаунта.");
      setUser(null);
      setMode("login");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось выполнить запрос.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <a href="/" className="auth-brand" aria-label="TransPort — на главную">
          <img src="/tp-mark.svg" alt="" />
          <span>TransPort<span className="auth-brand-dot">.</span></span>
        </a>
        <a href="/" className="auth-back"><ArrowLeft size={16} /> На главную</a>
      </header>
      <main className="auth-main">
        <div className="auth-intro">
          <span className="auth-eyebrow"><span /> ВАША ПОЕЗДКА НАЧИНАЕТСЯ ЗДЕСЬ</span>
          <h1>Добро пожаловать<br />в <em>TransPort</em></h1>
          <p>Один сервис для тех, кто организует поездки, и тех, кто помогает им состояться.</p>
          <div className="auth-benefits">
            {benefits.map((benefit) => <div key={benefit}><span><Check size={15} /></span>{benefit}</div>)}
          </div>
          <div className="auth-trust"><ShieldCheck size={18} /> Защищённое соединение и безопасное хранение паролей</div>
        </div>

        <section className="auth-card" aria-label="Вход и регистрация">
          {loading ? (
            <div className="auth-wait">Проверяем ваш аккаунт…</div>
          ) : user ? (
            <div className="auth-profile">
              <div className="auth-profile-icon">{user.role === "carrier" ? <BusFront size={28} /> : <UserRound size={28} />}</div>
              <span className="auth-overline">ЛИЧНЫЙ КАБИНЕТ</span>
              <h2>Здравствуйте, {user.name}!</h2>
              <p>Вы вошли как {user.role === "carrier" ? "перевозчик" : "заказчик"}.</p>
              <div className="auth-profile-details">
                <div><span>Email</span><strong>{user.email}</strong></div>
                <div><span>Тип аккаунта</span><strong>{user.role === "carrier" ? "Перевозчик" : "Заказчик"}</strong></div>
                {user.companyName && <div><span>Компания</span><strong>{user.companyName}</strong></div>}
                {user.inn && <div><span>ИНН</span><strong>{user.inn}</strong></div>}
              </div>
              <div className="auth-honest-note"><CircleAlert size={17} /><span>{user.role === "carrier" ? "В личном кабинете перевозчика доступны условия размещения, анкета компании, управление автопарком, подписка, биржа заказов и входящие чаты." : "Ваш аккаунт сохранён на сервере. Вы можете искать транспорт, оставлять заявки перевозчикам и писать отзывы."}</span></div>
              <a className="auth-submit" href={user.role === "carrier" ? "/account/carrier" : "/"}>{user.role === "carrier" ? "Открыть кабинет перевозчика" : "Перейти к поиску"} <ArrowRight size={17} /></a>
              <a href="/account/reset" className="auth-logout"><KeyRound size={16} /> Сменить пароль через email</a>
              <button type="button" className="auth-logout" onClick={logout} disabled={busy}><LogOut size={16} /> Выйти из аккаунта</button>
            </div>
          ) : (
            <>
              <div className="auth-card-top"><span className="auth-overline">ЛИЧНЫЙ КАБИНЕТ</span><h2>{mode === "register" ? "Создать аккаунт" : "С возвращением!"}</h2><p>{mode === "register" ? "Выберите, как будете пользоваться платформой." : "Войдите с email и паролем."}</p></div>
              <div className="auth-tabs" role="tablist" aria-label="Вход или регистрация">
                <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); }}>Регистрация</button>
                <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>Вход</button>
              </div>
              {mode === "register" && <div className="auth-role-select" role="group" aria-label="Тип аккаунта">
                <button type="button" aria-pressed={role === "customer"} className={role === "customer" ? "selected" : ""} onClick={() => setRole("customer")}><span className="auth-role-icon"><UsersRound size={22} /></span><strong>Я заказчик</strong><small>Ищу транспорт</small></button>
                <button type="button" aria-pressed={role === "carrier"} className={role === "carrier" ? "selected" : ""} onClick={() => setRole("carrier")}><span className="auth-role-icon"><BusFront size={22} /></span><strong>Я перевозчик</strong><small>Предлагаю поездки</small></button>
              </div>}
              <form className="auth-form" onSubmit={submit}>
                {mode === "register" && <>
                  <label>Ваше имя<input name="name" required minLength={2} maxLength={100} autoComplete="name" placeholder="Как к вам обращаться" /></label>
                  <label>Телефон <span>(необязательно)</span><input name="phone" type="tel" maxLength={40} autoComplete="tel" placeholder="+7 (999) 000-00-00" /></label>
                </>}
                <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" placeholder="name@example.ru" /></label>
                <label>Пароль<input name="password" type="password" required minLength={mode === "register" ? 12 : 1} maxLength={128} autoComplete={mode === "register" ? "new-password" : "current-password"} placeholder={mode === "register" ? "Не менее 12 символов" : "Введите пароль"} /></label>
                {mode === "login" && <a href="/account/reset" className="justify-self-end text-xs font-bold text-[#a6ff6b] hover:underline">Забыли пароль?</a>}
                {mode === "register" && (
                  <div className="auth-consents">
                    <label className="auth-consent-label">
                      <input type="checkbox" name="consentPd" required />
                      <span>
                        Даю{" "}
                        <a href="/privacy" target="_blank" rel="noopener noreferrer">
                          согласие на обработку персональных данных
                        </a>
                      </span>
                    </label>
                    <label className="auth-consent-label">
                      <input type="checkbox" name="consentPolicy" required />
                      <span>
                        Ознакомлен(а) и согласен(на) с{" "}
                        <a href="/privacy" target="_blank" rel="noopener noreferrer">
                          Политикой конфиденциальности
                        </a>
                      </span>
                    </label>
                  </div>
                )}
                {error && <div role="alert" className="auth-error"><CircleAlert size={16} />{error}</div>}
                <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Подождите…" : mode === "register" ? "Зарегистрироваться" : "Войти"}<ArrowRight size={17} /></button>
              </form>
              <p className="auth-footnote"><LockKeyhole size={15} /> {mode === "register" ? "Регистрация заказчика бесплатна. Публикация перевозчика требует проверки и оформления подписки." : "Нет аккаунта? Переключитесь на вкладку «Регистрация»."}</p>
              <a className="mt-3 inline-block text-xs text-[#a6ff6b] hover:underline" href="/privacy">Политика конфиденциальности</a>
            </>
          )}
        </section>
      </main>
      <footer className="auth-footer">© 2026 TransPort · Заказные перевозки по России · <a href="/privacy" className="text-[#a6ff6b] hover:underline">Политика конфиденциальности</a></footer>
    </div>
  );
}
