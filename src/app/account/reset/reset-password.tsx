"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, KeyRound, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import {
  RESET_CODE_LENGTH,
  RESET_CODE_MINUTES,
  RESET_GRANT_EXPIRED,
  RESET_GRANT_MINUTES,
  RESET_PASSWORD_MAX_LENGTH,
  RESET_PASSWORD_MIN_LENGTH,
  RESET_RESEND_SECONDS,
} from "@/lib/password-reset-policy";

type Step = "email" | "code" | "password" | "done";
type ResetResponse = { flowId?: string | null; error?: string; code?: string };
const endpoint = "/api/auth/password-reset";
const stepNumber = { email: 1, code: 2, password: 3 };
const headings = {
  email: "Забыли пароль?",
  code: "Введите код из письма",
  password: "Придумайте новый пароль",
  done: "Пароль изменён",
};

class ResetRequestError extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}

async function send(method: "POST" | "PATCH" | "PUT" | "DELETE", values: Record<string, string>, fallback: string) {
  const response = await fetch(endpoint, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
  const body = await response.json().catch(() => ({})) as ResetResponse;
  if (!response.ok) throw new ResetRequestError(body.error || fallback, body.code);
  return body;
}

export default function ResetPassword() {
  const [step, setStep] = useState<Step>("email");
  const [resuming, setResuming] = useState(true);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [flowId, setFlowId] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [notice, setNotice] = useState("");
  const firstField = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const body = await response.json() as ResetResponse;
        if (!controller.signal.aborted && typeof body.flowId === "string") {
          setFlowId(body.flowId);
          setStep("password");
        }
      })
      .catch(() => {})
      .finally(() => { if (!controller.signal.aborted) setResuming(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (resuming) return;
    if (step === "code" || step === "password") firstField.current?.focus();
    if (step === "done") title.current?.focus();
  }, [step, resuming]);

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setCooldown(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  const cleanForm = () => {
    setCode("");
    setPassword("");
    setConfirm("");
    setFlowId(null);
    setMismatch(false);
    setNotice("");
    setResendAt(0);
    setCooldown(0);
  };

  const requestCode = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (busy || resuming || (step === "code" && cooldown > 0)) return;
    const normalizedEmail = email.trim().toLowerCase();
    const resending = step === "code";
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await send("POST", { email: normalizedEmail }, "Не удалось отправить код. Попробуйте позже.");
      setEmail(normalizedEmail);
      setCode("");
      setStep("code");
      setResendAt(Date.now() + RESET_RESEND_SECONDS * 1000);
      setCooldown(RESET_RESEND_SECONDS);
      if (resending) setNotice("Запросили повторную отправку. Проверьте почту и папку «Спам».");
    } catch (cause) {
      setError(cause instanceof ResetRequestError ? cause.message : "Не удалось отправить код. Проверьте подключение к интернету.");
    } finally { setBusy(false); }
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = await send("PATCH", { email, code }, "Не удалось проверить код.");
      if (typeof body.flowId !== "string") throw new ResetRequestError("Не удалось подтвердить код. Попробуйте ещё раз.");
      cleanForm();
      setFlowId(body.flowId);
      setStep("password");
    } catch (cause) {
      setError(cause instanceof ResetRequestError ? cause.message : "Не удалось проверить код. Проверьте подключение к интернету.");
    } finally { setBusy(false); }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !flowId) return;
    setError("");
    setMismatch(password !== confirm);
    if (password !== confirm) { setError("Пароли не совпадают."); return; }
    setBusy(true);
    try {
      await send("PUT", { flowId, password, confirmPassword: confirm }, "Не удалось сохранить новый пароль.");
      cleanForm();
      setStep("done");
    } catch (cause) {
      if (cause instanceof ResetRequestError && cause.code === RESET_GRANT_EXPIRED) {
        cleanForm();
        setStep("email");
      }
      setError(cause instanceof ResetRequestError ? cause.message : "Не удалось сохранить пароль. Проверьте подключение к интернету.");
    } finally { setBusy(false); }
  };

  const restart = async () => {
    if (busy) return;
    setError("");
    try {
      if (flowId) {
        setBusy(true);
        await send("DELETE", { flowId }, "Не удалось начать восстановление заново.");
      }
      cleanForm();
      setEmail("");
      setStep("email");
    } catch (cause) {
      setError(cause instanceof ResetRequestError ? cause.message : "Не удалось начать восстановление заново.");
    } finally { setBusy(false); }
  };

  const lead = {
    email: "Укажите адрес электронной почты, который использовали при регистрации в TransPort.",
    code: `Если адрес ${email} зарегистрирован, на него придёт письмо с кодом. Код действует ${RESET_CODE_MINUTES} минут. Если письма нет, проверьте папку «Спам».`,
    password: `Код подтверждён. У вас ${RESET_GRANT_MINUTES} минут, чтобы ввести и подтвердить новый пароль.`,
    done: "Все старые сеансы завершены. Теперь войдите в аккаунт с новым паролем.",
  }[step];

  return <div className="auth-page reset-page">
    <header className="auth-header">
      <Link href="/" className="auth-brand" aria-label="TransPort — на главную">
        <Image src="/tp-mark.svg" width={38} height={38} alt="" unoptimized />
        <span>TransPort<span className="auth-brand-dot">.</span></span>
      </Link>
      <Link href="/account?mode=login" className="auth-back"><ArrowLeft size={16} /> Ко входу</Link>
    </header>
    <main className="reset-main">
      <section className="auth-card reset-card" aria-labelledby="reset-title">
        <div className="reset-symbol" aria-hidden="true">
          {step === "done" ? <CheckCircle2 size={30} /> : step === "email" ? <Mail size={28} /> : step === "code" ? <KeyRound size={28} /> : <LockKeyhole size={28} />}
        </div>
        <span className="auth-overline">{step === "done" ? "ВОССТАНОВЛЕНИЕ ДОСТУПА" : `ВОССТАНОВЛЕНИЕ ДОСТУПА · ШАГ ${stepNumber[step]} ИЗ 3`}</span>
        <h1 id="reset-title" ref={title} tabIndex={-1}>{headings[step]}</h1>
        {resuming ? <p className="reset-lead" role="status">Проверяем состояние восстановления…</p> : <>
          <p className="reset-lead">{lead}</p>
          {notice && <div className="reset-notice" role="status"><ShieldCheck size={17} /> {notice}</div>}
          {error && <div className="auth-error" role="alert" id="reset-error"><CircleAlert size={16} /> {error}</div>}
          {step === "email" && <form className="auth-form" onSubmit={requestCode} aria-busy={busy}>
            <label>Email регистрации
              <input name="email" type="email" autoComplete="email" required maxLength={254} value={email}
                onChange={(event) => setEmail(event.target.value)} placeholder="name@example.ru" readOnly={busy} />
            </label>
            <button type="submit" className="auth-submit" disabled={busy}>{busy ? "Отправляем…" : "Получить код"}<ArrowRight size={17} /></button>
          </form>}
          {step === "code" && <>
            <form className="auth-form" onSubmit={verifyCode} aria-busy={busy}>
              <label>Одноразовый код
                <input ref={firstField} name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
                  pattern={`[0-9]{${RESET_CODE_LENGTH}}`} maxLength={RESET_CODE_LENGTH} required value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                  placeholder={`${RESET_CODE_LENGTH} цифр из письма`} readOnly={busy} />
              </label>
              <button type="submit" className="auth-submit" disabled={busy}>{busy ? "Проверяем…" : "Подтвердить код"}<ArrowRight size={17} /></button>
            </form>
            <div className="reset-actions">
              <button type="button" disabled={busy || cooldown > 0} onClick={() => void requestCode()}>
                {cooldown ? `Отправить код снова через ${cooldown} с` : "Отправить код повторно"}
              </button>
              <button type="button" disabled={busy} onClick={() => void restart()}>Другой email</button>
            </div>
          </>}
          {step === "password" && <>
            <form className="auth-form" onSubmit={changePassword} aria-busy={busy}>
              <label>Новый пароль
                <input ref={firstField} name="password" type="password" autoComplete="new-password" required
                  minLength={RESET_PASSWORD_MIN_LENGTH} maxLength={RESET_PASSWORD_MAX_LENGTH} value={password}
                  onChange={(event) => { setPassword(event.target.value); setMismatch(false); setError(""); }}
                  placeholder={`Не менее ${RESET_PASSWORD_MIN_LENGTH} символов`} readOnly={busy} />
              </label>
              <label>Подтвердите пароль
                <input name="confirmPassword" type="password" autoComplete="new-password" required
                  minLength={RESET_PASSWORD_MIN_LENGTH} maxLength={RESET_PASSWORD_MAX_LENGTH} value={confirm}
                  onChange={(event) => { setConfirm(event.target.value); setMismatch(false); setError(""); }}
                  aria-invalid={mismatch} aria-describedby={mismatch ? "reset-error" : undefined}
                  placeholder="Повторите новый пароль" readOnly={busy} />
              </label>
              <button type="submit" className="auth-submit" disabled={busy}>{busy ? "Сохраняем…" : "Установить новый пароль"}<ArrowRight size={17} /></button>
            </form>
            <div className="reset-actions"><button type="button" disabled={busy} onClick={() => void restart()}>Начать восстановление заново</button></div>
          </>}
          {step === "done" && <Link className="auth-submit" href="/account?mode=login">Войти с новым паролем <ArrowRight size={17} /></Link>}
        </>}
        <div className="reset-help">Не запрашивали восстановление? Не сообщайте никому код из письма. <Link href="/privacy">Политика конфиденциальности</Link></div>
      </section>
    </main>
    <footer className="auth-footer">© 2026 TransPort · Заказные перевозки по России</footer>
  </div>;
}
