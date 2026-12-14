"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

type Step = "email" | "code" | "password" | "done";

const PASSWORD_MIN = 12;

const strengthChecks = (value: string) => [
  { label: `Не короче ${PASSWORD_MIN} символов`, ok: value.length >= PASSWORD_MIN },
  { label: "Строчная и заглавная буквы", ok: /[a-zа-яё]/.test(value) && /[A-ZА-ЯЁ]/.test(value) },
  { label: "Есть цифра", ok: /\d/.test(value) },
  { label: "Есть символ (!@#$…)", ok: /[^\w\sа-яёА-ЯЁ]/.test(value) },
];

export default function ResetPassword() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [delivery, setDelivery] = useState<"email" | "preview" | "">("");
  const [verified, setVerified] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown < 1) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
    if (step === "password") passwordRef.current?.focus();
  }, [step]);

  const requestCode = useCallback(async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось отправить код.");
      setNotice(body.message || "Код отправлен.");
      setDelivery(body.delivery === "preview" ? "preview" : "email");
      setPreviewCode(typeof body.previewCode === "string" ? body.previewCode : "");
      setCode("");
      setVerified(false);
      setStep("code");
      setCooldown(60);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить код.");
    } finally {
      setBusy(false);
    }
  }, [email]);

  const verifyCode = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password-reset", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Неверный или просроченный код.");
      setVerified(true);
      setNotice("Код подтверждён. Придумайте новый пароль и повторите его.");
      setStep("password");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Неверный или просроченный код.");
      setCode("");
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Пароли не совпадают. Введите одинаковый пароль в оба поля.");
      return;
    }
    if (password.length < PASSWORD_MIN) {
      setError(`Пароль должен содержать не менее ${PASSWORD_MIN} символов.`);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password-reset", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code, password, confirm }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось изменить пароль.");
      setCode("");
      setPassword("");
      setConfirm("");
      setPreviewCode("");
      setStep("done");
      setNotice(body.message || "Пароль изменён.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось изменить пароль.");
    } finally {
      setBusy(false);
    }
  };

  const backToEmail = () => {
    setStep("email");
    setCode("");
    setPassword("");
    setConfirm("");
    setVerified(false);
    setError("");
    setNotice("");
    setPreviewCode("");
    setDelivery("");
    setCooldown(0);
  };

  const strength = strengthChecks(password);
  const strongEnough = password.length >= PASSWORD_MIN;
  const matches = confirm.length > 0 && password === confirm;
  const steps: { id: Step; label: string }[] = [
    { id: "email", label: "Почта" },
    { id: "code", label: "Код" },
    { id: "password", label: "Новый пароль" },
  ];
  const activeIndex = step === "done" ? 3 : steps.findIndex((item) => item.id === step);

  return (
    <div className="auth-page reset-page">
      <header className="auth-header">
        <a href="/" className="auth-brand"><img src="/tp-mark.svg" alt="" /><span>TransPort<span className="auth-brand-dot">.</span></span></a>
        <a href="/account?mode=login" className="auth-back"><ArrowLeft size={16} /> Ко входу</a>
      </header>
      <main className="reset-main">
        <section className="auth-card reset-card">
          <div className="reset-symbol">
            {step === "done" ? <CheckCircle2 size={30} /> : step === "email" ? <Mail size={28} /> : step === "code" ? <KeyRound size={28} /> : <LockKeyhole size={28} />}
          </div>
          <span className="auth-overline">ВОССТАНОВЛЕНИЕ ДОСТУПА</span>
          <h1>
            {step === "done" ? "Пароль изменён" : step === "email" ? "Забыли пароль?" : step === "code" ? "Введите код из письма" : "Новый пароль"}
          </h1>

          {step !== "done" && (
            <ol className="reset-progress" aria-label="Шаги восстановления">
              {steps.map((item, index) => (
                <li key={item.id} className={index < activeIndex ? "done" : index === activeIndex ? "active" : ""}>
                  <span>{index < activeIndex ? <Check size={12} /> : index + 1}</span>
                  {item.label}
                </li>
              ))}
            </ol>
          )}

          <p className="reset-lead">
            {step === "done"
              ? "Все прежние сеансы завершены. Теперь войдите в аккаунт с новым паролем."
              : step === "email"
                ? "Укажите адрес электронной почты, который использовали при регистрации в TransPort. Мы отправим на него одноразовый код."
                : step === "code"
                  ? <>Код отправлен на <b>{email}</b>. Он действует 10 минут. Введите его, чтобы получить доступ к смене пароля.</>
                  : "Код подтверждён. Придумайте новый пароль, повторите его и сохраните изменения."}
          </p>

          {notice && step !== "done" && (
            <div className="reset-notice" role="status"><MailCheck size={17} /> <span>{notice}</span></div>
          )}
          {error && <div className="auth-error" role="alert"><CircleAlert size={16} /> {error}</div>}

          {step === "code" && delivery === "preview" && (
            <div className="reset-preview" role="status">
              <div className="reset-preview-head"><ShieldCheck size={15} /> Демонстрационный режим</div>
              <p>Почтовый провайдер ещё не подключён, поэтому письмо не отправляется. Введите код вручную или подставьте его кнопкой ниже. После настройки SMTP или Resend код будет приходить только на почту.</p>
              {previewCode && (
                <div className="reset-preview-row">
                  <code>{previewCode}</code>
                  <button type="button" onClick={() => { setCode(previewCode); setError(""); codeRef.current?.focus(); }}>Подставить</button>
                </div>
              )}
            </div>
          )}

          {step === "email" && (
            <form className="auth-form" onSubmit={requestCode}>
              <label>
                Email регистрации
                <input
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@example.ru"
                />
              </label>
              <button type="submit" className="auth-submit" disabled={busy}>
                {busy ? "Отправляем…" : "Получить код"} <ArrowRight size={17} />
              </button>
            </form>
          )}

          {step === "code" && (
            <>
              <form className="auth-form" onSubmit={verifyCode}>
                <label>
                  Одноразовый код из письма
                  <input
                    ref={codeRef}
                    name="code"
                    className="reset-code-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    aria-describedby="reset-code-hint"
                  />
                </label>
                <p id="reset-code-hint" className="reset-hint">6 цифр из письма. Если письма нет, проверьте папку «Спам» или запросите код ещё раз.</p>
                <button type="submit" className="auth-submit" disabled={busy || code.length !== 6}>
                  {busy ? "Проверяем…" : "Проверить код"} <ArrowRight size={17} />
                </button>
              </form>
              <div className="reset-actions">
                <button type="button" disabled={busy || cooldown > 0} onClick={() => void requestCode()}>
                  {cooldown > 0 ? `Повторно через ${cooldown} с` : <><RefreshCw size={13} /> Отправить код повторно</>}
                </button>
                <button type="button" onClick={backToEmail}>Другой email</button>
              </div>
            </>
          )}

          {step === "password" && (
            <>
              <div className="reset-code-ok"><CheckCircle2 size={15} /> Код подтверждён для {email}</div>
              <form className="auth-form" onSubmit={changePassword} noValidate>
                <label>
                  Новый пароль
                  <span className="reset-field">
                    <input
                      ref={passwordRef}
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={PASSWORD_MIN}
                      maxLength={128}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={`Не менее ${PASSWORD_MIN} символов`}
                    />
                    <button type="button" className="reset-eye" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"} aria-pressed={showPassword}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>
                <label>
                  Повторите новый пароль
                  <span className="reset-field">
                    <input
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={PASSWORD_MIN}
                      maxLength={128}
                      required
                      value={confirm}
                      onChange={(event) => setConfirm(event.target.value)}
                      placeholder="Повторите пароль"
                      aria-invalid={confirm.length > 0 && !matches}
                    />
                    <button type="button" className="reset-eye" onClick={() => setShowConfirm((value) => !value)} aria-label={showConfirm ? "Скрыть пароль" : "Показать пароль"} aria-pressed={showConfirm}>
                      {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>
                {confirm.length > 0 && (
                  <p className={matches ? "reset-match ok" : "reset-match"} role="status">
                    {matches ? <><Check size={13} /> Пароли совпадают</> : <><CircleAlert size={13} /> Пароли пока не совпадают</>}
                  </p>
                )}
                <div className="reset-strength">
                  <div className="reset-strength-bar" aria-hidden="true">
                    <span style={{ width: `${(strength.filter((item) => item.ok).length / strength.length) * 100}%` }} />
                  </div>
                  <ul>
                    {strength.map((item) => (
                      <li key={item.label} className={item.ok ? "ok" : ""}>
                        {item.ok ? <Check size={12} /> : <span className="reset-dot" />} {item.label}
                      </li>
                    ))}
                  </ul>
                </div>
                <button type="submit" className="auth-submit" disabled={busy || !strongEnough || !matches}>
                  {busy ? "Сохраняем…" : "Установить новый пароль"} <ArrowRight size={17} />
                </button>
              </form>
              <div className="reset-actions">
                <button type="button" onClick={() => { setStep("code"); setError(""); }}>Назад к коду</button>
                <button type="button" onClick={backToEmail}>Начать заново</button>
              </div>
            </>
          )}

          {step === "done" && (
            <a className="auth-submit" href="/account?mode=login">Войти с новым паролем <ArrowRight size={17} /></a>
          )}

          <div className="reset-help">
            Не запрашивали восстановление? Не сообщайте никому код из письма. <a href="/privacy">Политика конфиденциальности</a>
          </div>
        </section>
      </main>
      <footer className="auth-footer">© 2026 TransPort · Заказные перевозки по России</footer>
    </div>
  );
}
