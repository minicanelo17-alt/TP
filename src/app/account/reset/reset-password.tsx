"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, KeyRound, Mail, ShieldCheck } from "lucide-react";

export default function ResetPassword() {
  const [step, setStep] = useState<"email" | "code" | "done">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (cooldown < 1) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const requestCode = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/auth/password-reset", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось отправить код.");
      setNotice(body.message);
      setStep("code");
      setCooldown(60);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось отправить код."); }
    finally { setBusy(false); }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password !== confirm) { setError("Пароли не совпадают."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password-reset", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code, password }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось изменить пароль.");
      setCode(""); setPassword(""); setConfirm("");
      setStep("done"); setNotice("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось изменить пароль."); }
    finally { setBusy(false); }
  };

  return <div className="auth-page reset-page">
    <header className="auth-header"><a href="/" className="auth-brand"><img src="/tp-mark.svg" alt="" /><span>TransPort<span className="auth-brand-dot">.</span></span></a><a href="/account?mode=login" className="auth-back"><ArrowLeft size={16} /> Ко входу</a></header>
    <main className="reset-main">
      <section className="auth-card reset-card">
        <div className="reset-symbol">{step === "done" ? <CheckCircle2 size={30} /> : step === "email" ? <Mail size={28} /> : <KeyRound size={28} />}</div>
        <span className="auth-overline">ВОССТАНОВЛЕНИЕ ДОСТУПА</span>
        <h1>{step === "done" ? "Пароль изменён" : step === "email" ? "Забыли пароль?" : "Введите код из письма"}</h1>
        <p className="reset-lead">{step === "done" ? "Все старые сеансы завершены. Теперь войдите в аккаунт с новым паролем." : step === "email" ? "Укажите адрес электронной почты, который использовали при регистрации в TransPort." : `Если адрес ${email} зарегистрирован, письмо с шестизначным кодом придёт на эту почту. Код действует 10 минут.`}</p>
        {notice && <div className="reset-notice" role="status"><ShieldCheck size={17} /> {notice}</div>}
        {error && <div className="auth-error" role="alert"><CircleAlert size={16} /> {error}</div>}
        {step === "email" && <form className="auth-form" onSubmit={requestCode}><label>Email регистрации<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.ru" /></label><button type="submit" className="auth-submit" disabled={busy}>{busy ? "Отправляем…" : "Получить код"} <ArrowRight size={17} /></button></form>}
        {step === "code" && <><form className="auth-form" onSubmit={changePassword}><label>Одноразовый код<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6 цифр из письма" /></label><label>Новый пароль<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Не менее 12 символов" /></label><label>Повторите пароль<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Повторите новый пароль" /></label><button type="submit" className="auth-submit" disabled={busy}>{busy ? "Сохраняем…" : "Установить новый пароль"}<ArrowRight size={17} /></button></form><div className="reset-actions"><button type="button" disabled={busy || cooldown > 0} onClick={() => void requestCode()}>{cooldown > 0 ? `Отправить код снова через ${cooldown} с` : "Отправить код повторно"}</button><button type="button" onClick={() => { setStep("email"); setError(""); setNotice(""); }}>Другой email</button></div></>}
        {step === "done" && <a className="auth-submit" href="/account?mode=login">Войти с новым паролем <ArrowRight size={17} /></a>}
        <div className="reset-help">Не запрашивали восстановление? Не сообщайте никому код из письма. <a href="/privacy">Политика конфиденциальности</a></div>
      </section>
    </main>
    <footer className="auth-footer">© 2026 TransPort · Заказные перевозки по России</footer>
  </div>;
}
