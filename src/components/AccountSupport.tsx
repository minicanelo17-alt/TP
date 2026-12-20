"use client";
import ConsentChecks from "./ConsentChecks";
import { useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardList,
  Headphones,
  Heart,
  LogOut,
  Send,
  ShieldCheck,
} from "lucide-react";
import type { Workspace } from "@/lib/types";
import { errorText, perform, type Notify, type View } from "@/lib/client";
import { Button, Field, Honeypot, Modal, Notice } from "./ui";

export function AccountDialog({
  state,
  onClose,
  refresh,
  navigate,
  notify,
}: {
  state: Workspace | null;
  onClose: () => void;
  refresh: () => Promise<void>;
  navigate: (v: View) => void;
  notify: Notify;
}) {
  const [tab, setTab] = useState("login"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [otpRequired, setOtpRequired] = useState(false);
  const account = state?.account;
  const logged = account && account.role !== "guest";
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget).entries());
    setError("");
    setBusy(true);
    try {
      const result = await perform<{ requiresOtp?: boolean }>(
        tab === "login" ? "login" : "register",
        form,
      );
      if (result.requiresOtp) {
        setOtpRequired(true);
        return;
      }
      await refresh();
      onClose();
      notify(
        tab === "login" ? "Вы вошли в личный кабинет" : "Личный кабинет создан",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={logged ? "Личный кабинет" : "Вход в TransPort"}
      subtitle={
        logged
          ? undefined
          : "Управляйте заявками, избранным или кабинетом перевозчика."
      }
      onClose={() => !busy && onClose()}
    >
      {logged ? (
        <>
          <div className="account-profile">
            <span className="avatar-large">{account.name.slice(0, 1)}</span>
            <div>
              <h3>{account.name}</h3>
              <p>{account.email || "Владелец площадки TransPort"}</p>
              <small>
                {account.role === "carrier"
                  ? "Перевозчик · Партнёр TP"
                  : account.role === "admin"
                    ? "Владелец площадки"
                    : "Заказчик"}
              </small>
            </div>
          </div>
          <div className="account-links">
            {[
              ["orders", "Мои заявки", <ClipboardList key="o" size={17} />],
              [
                "security",
                "Безопасность и 2FA",
                <ShieldCheck key="sec" size={17} />,
              ],
              [
                "favorites",
                "Избранные перевозчики",
                <Heart key="f" size={17} />,
              ],
              ...(account.role === "carrier"
                ? [
                    [
                      "carrier",
                      "Кабинет перевозчика и подписка",
                      <ShieldCheck key="c" size={17} />,
                    ],
                  ]
                : []),
            ].map(([v, label, icon]) => (
              <button
                key={String(v)}
                onClick={() => {
                  onClose();
                  navigate(v as View);
                }}
              >
                {icon}
                {label}
                <ArrowRight size={15} />
              </button>
            ))}
            {account.role === "admin" && (
              <a href="/tp-owner" onClick={() => onClose()}>
                <ShieldCheck size={17} />
                Управление площадкой и р/с
                <ArrowRight size={15} />
              </a>
            )}
          </div>
          <button
            className="logout-btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await perform("logout");
                await refresh();
                onClose();
                navigate("search");
                notify("Вы вышли из аккаунта");
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <LogOut size={15} />
            Выйти из аккаунта
          </button>
        </>
      ) : (
        <>
          <div className="segment">
            <button
              className={tab === "login" ? "active" : ""}
              onClick={() => {
                setTab("login");
                setOtpRequired(false);
                setError("");
              }}
            >
              Вход
            </button>
            <button
              className={tab === "register" ? "active" : ""}
              onClick={() => {
                setTab("register");
                setOtpRequired(false);
                setError("");
              }}
            >
              Регистрация
            </button>
          </div>
          <form className="stack-form" onSubmit={submit}>
            <Honeypot />
            {tab === "register" && (
              <Field label="Ваше имя">
                <input
                  required
                  name="contactName"
                  autoComplete="name"
                  placeholder="Имя и фамилия"
                  maxLength={100}
                />
              </Field>
            )}
            <Field label="Email">
              <input
                required
                type="email"
                name="email"
                autoComplete="email"
                placeholder="name@example.ru"
              />
            </Field>
            <Field
              label="Пароль"
              hint={tab === "register" ? "Не менее 12 символов" : undefined}
            >
              <input
                required
                type="password"
                name="password"
                minLength={tab === "register" ? 12 : 1}
                maxLength={200}
                autoComplete={
                  tab === "register" ? "new-password" : "current-password"
                }
                placeholder="Введите пароль"
              />
            </Field>
            {tab === "login" && otpRequired && (
              <Field
                label="Код двухэтапного входа"
                hint="Код из приложения-аутентификатора или резервный код."
              >
                <input
                  autoFocus
                  name="code"
                  autoComplete="one-time-code"
                  maxLength={40}
                  required
                  placeholder="000000"
                />
              </Field>
            )}
            <Button type="submit" busy={busy}>
              {tab === "login" ? "Войти" : "Создать аккаунт"}
              <ArrowRight size={16} />
            </Button>
          </form>
          <p className="help-text">
            Пассажиры могут искать перевозчиков и отправлять заявки бесплатно и
            без обязательной регистрации.
          </p>
          <div className="account-quick-foot-links">
            <button
              type="button"
              className="account-security-entry"
              onClick={() => {
                onClose();
                navigate("admin");
              }}
            >
              <ShieldCheck size={14} />
              Вход владельца площадки (Админ-панель)
            </button>
            <button
              type="button"
              className="account-security-entry"
              onClick={() => {
                onClose();
                navigate("security");
              }}
            >
              <ShieldCheck size={14} />
              Центр безопасности TransPort
            </button>
          </div>
        </>
      )}
      {error && <Notice error>{error}</Notice>}
    </Modal>
  );
}

const faqs = [
  [
    "Как работает площадка TransPort для заказчиков?",
    "Поиск транспорта для пассажиров и организаций полностью бесплатный (0% комиссии). Вы задаёте маршрут, дату и количество мест, видите проверенных перевозчиков с фотографиями, автопарком, рейтингами и прямыми контактами, звоните напрямую или отправляете онлайн-заявку. Счёт, документы и переписка по поездке — в разделе «Мои заявки и чаты».",
  ],
  [
    "Сколько стоит размещение для транспортной компании?",
    "Для компаний и ИП действует ежемесячная подписка. Актуальная цена и условия акции для первых компаний указаны на странице «Оферта и цены для перевозчиков» и в кабинете перевозчика. Комиссия с заказов не взимается: расчёты за рейсы вы ведёте напрямую с клиентами.",
  ],
  [
    "Как перевозчику оформить подписку или бесплатное размещение?",
    "Зарегистрируйтесь как перевозчик и заполните анкету: данные компании, лицензию и транспорт. Затем активируйте бесплатный период по ИНН, если по акции ещё есть места, или оплатите подписку онлайн — банковской картой или по СБП. После этого отправьте анкету на проверку: сотрудники TransPort проверят документы и данные компании, обычно в течение 3 рабочих дней, и опубликуют карточку в каталоге. Срок размещения начинается с момента публикации.",
  ],
  [
    "Что может загрузить перевозчик в свою карточку?",
    "Название компании, ИНН, лицензию, контакты, города работы и описание. Для каждой машины — тип и класс, марку и модель, год, вместимость, цену и до 5 фотографий с устройства. Можно отметить корпоративную развозку и перевозку детей, а в календаре занятости — дни, когда автопарк не свободен.",
  ],
  [
    "Как защищены данные клиентов и компаний?",
    "Сайт работает по защищённому соединению HTTPS. Пароли хранятся только в зашифрованном виде, вход защищён cookie, недоступной скриптам страницы. Заявки, переписка и документы сделок хранятся на сервере и доступны только сторонам сделки. Подробнее — в Политике конфиденциальности.",
  ],
];

export function SupportDialog({
  onClose,
  email,
}: {
  onClose: () => void;
  email?: string | null;
}) {
  const [form, setForm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [ticket, setTicket] = useState<number | null>(null);
  return (
    <Modal
      title="Помощь и поддержка TransPort"
      subtitle="Ответим на вопросы о поиске транспорта, подписке перевозчиков и документах."
      onClose={onClose}
    >
      {ticket ? (
        <div className="ticket-success">
          <span className="empty-icon">
            <Check size={30} />
          </span>
          <h3>Обращение №{ticket} принято</h3>
          <p>
            Ваш вопрос зашифрован и передан в службу поддержки TransPort. Ответ
            придёт на указанный email.
          </p>
          <Button onClick={onClose}>Хорошо</Button>
        </div>
      ) : form ? (
        <form
          className="stack-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = Object.fromEntries(
              new FormData(e.currentTarget).entries(),
            );
            setBusy(true);
            setError("");
            try {
              // Обращение сразу уходит на сервер: владелец видит его в кабинете.
              const response = await fetch("/api/platform/support", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: String(data.email ?? ""), message: String(data.message ?? ""), pdConsent: data.pdConsent === "on", policyConsent: data.policyConsent === "on" }),
              });
              const body = (await response.json().catch(() => ({}))) as { id?: number; error?: string };
              if (!response.ok || !body.id) throw new Error(body.error || "Не удалось отправить обращение. Попробуйте позже.");
              setTicket(body.id);
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Honeypot />
          <Field label="Email для ответа">
            <input
              required
              type="email"
              name="email"
              defaultValue={email || ""}
              placeholder="name@example.ru"
            />
          </Field>
          <Field label="Ваш вопрос">
            <textarea
              name="message"
              required
              rows={5}
              maxLength={3000}
              placeholder="Опишите вопрос по заказу или подключению подписки перевозчика."
            />
          </Field>
          {error && <Notice error>{error}</Notice>}
          <ConsentChecks />
          <Button type="submit" busy={busy}>
            Отправить обращение
            <Send size={15} />
          </Button>
          <button
            type="button"
            className="text-link"
            onClick={() => setForm(false)}
          >
            К частым вопросам
          </button>
        </form>
      ) : (
        <>
          <div className="faq-list">
            {faqs.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <ChevronDown size={15} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
          <div className="support-callout">
            <Headphones size={25} />
            <div>
              <strong>Нужна консультация?</strong>
              <p>Напишите команде TransPort</p>
            </div>
            <Button secondary onClick={() => setForm(true)}>
              Написать
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
