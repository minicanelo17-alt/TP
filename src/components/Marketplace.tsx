"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BusFront,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  BarChart3,
  ClipboardList,
  Heart,
  Headphones,
  Search,
  ShieldCheck,
  UserRound,
  X,
  Star,
  LockKeyhole,
  FileCheck2,
  ReceiptText,
} from "lucide-react";
import type { PublicUser } from "@/lib/auth";
import {
  INITIAL_TRIP,
  type AdBanner,
  type Carrier,
  type Trip,
  type Workspace,
} from "@/lib/types";
import {
  errorText,
  getData,
  perform,
  setSandboxRole,
  type View,
} from "@/lib/client";
import SearchHero from "./SearchHero";
import Catalog from "./Catalog";
import { AdRotatorWindow } from "./AdShowcase";
import { BroadcastModal } from "./BroadcastCenter";
import CarrierDialog from "./CarrierDialog";
import Orders from "./Orders";
import { SupportDialog } from "./AccountSupport";
import { AdminArea, PartnerArea, type AdminData } from "./PartnerArea";
import PreviewRoleDock from "./PreviewRoleDock";
import AccountSecurity from "./AccountSecurity";
import Returns from "./Returns";
import CustomerDeals from "./CustomerDeals";
import { trackCarrier } from "@/lib/carrier-tracking";
import { Brand } from "./ui";
const navItems = [
  { v: "search" as View, label: "Поиск транспорта", icon: Search },
  { v: "orders" as View, label: "Чаты и заявки", icon: ClipboardList },
  { v: "favorites" as View, label: "Избранное", icon: Heart },
];
const requiresAccount = (view: View) => ["orders", "favorites", "security"].includes(view);
const accountLink = (view: View) => `/account?mode=login&next=${encodeURIComponent(`/?view=${view}`)}`;
const validView = (s: string | null): View =>
  s && ["search", "orders", "favorites", "carrier", "security"].includes(s)
    ? (s as View)
    : "search";

function safePushHistory(url: string, replace = false) {
  try {
    if (replace) window.history.replaceState({}, "", url);
    else window.history.pushState({}, "", url);
  } catch {
    // Ignore SecurityError inside sandboxed srcdoc preview iframes
  }
}

export default function Marketplace({
  catalog,
  available,
  initialAds = [],
  initialHeroTagline = "",
  initialPreviewSandbox = false,
  sandboxCarrierWorkspace = null,
  sandboxAdminData = null,
}: {
  catalog: Carrier[];
  available: Carrier[];
  initialAds?: AdBanner[];
  initialHeroTagline?: string;
  initialPreviewSandbox?: boolean;
  sandboxCarrierWorkspace?: Workspace | null;
  sandboxAdminData?: AdminData | null;
}) {
  const [view, setView] = useState<View>("search"),
    [previewMode, setPreviewMode] = useState<"customer" | "carrier" | "admin">(
      "customer",
    ),
    [all, setAll] = useState(catalog),
    [results, setResults] = useState(available),
    [filteredByRoute, setFilteredByRoute] = useState(false),
    [trip, setTrip] = useState<Trip>(INITIAL_TRIP),
    [state, setState] = useState<Workspace | null>(null),
    [carrierDemoState, setCarrierDemoState] = useState<Workspace | null>(
      sandboxCarrierWorkspace,
    );
  const [authUser, setAuthUser] = useState<PublicUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [attention, setAttention] = useState<{ orderId: number; carrierId: number; carrierName: string; kind: "rate" | "confirm" }[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [searching, setSearching] = useState(false),
    [dialog, setDialog] = useState<"support" | null>(null),
    [selected, setSelected] = useState<Carrier | null>(null),
    [selectedTab, setSelectedTab] = useState<"about" | "reviews">("about"),
    [broadcastTrip, setBroadcastTrip] = useState<Trip | null>(null),
    [autoOpenOrderId, setAutoOpenOrderId] = useState<number | null>(null),
    [toast, setToast] = useState<{ message: string; error: boolean } | null>(
      null,
    );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const favoritesBusy = useRef(new Set<number>());
  const [deskSaved,setDeskSaved]=useState<number[]>([]);
  const deskUser=authUser?.role==="customer"&&!initialPreviewSandbox;
  const favorites=deskUser?deskSaved:state?.favorites||[];
  useEffect(()=>{if(!deskUser)return;let live=true;fetch("/api/customer?favorites=1",{cache:"no-store"}).then(r=>r.json()).then(d=>{if(live&&d.saved)setDeskSaved(d.saved)}).catch(()=>{});return()=>{live=false}},[deskUser]);
  const initialized = useRef(false);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" })
      .then(async (response) => response.ok ? (await response.json()).user as PublicUser | null : null)
      .then(setAuthUser)
      .catch(() => setAuthUser(null))
      .finally(() => setAuthChecked(true));
  }, []);
  useEffect(() => {
    if (authUser?.role !== "customer") return;
    let alive = true;
    try {
      const saved = JSON.parse(window.localStorage.getItem("tp_attention_dismissed") || "[]");
      if (Array.isArray(saved)) setDismissed(saved.filter((x): x is string => typeof x === "string"));
    } catch { /* storage may be unavailable */ }
    fetch("/api/orders?summary=1", { cache: "no-store" })
      .then(async (r) => (r.ok ? (await r.json()).attention : []))
      .then((list) => { if (alive && Array.isArray(list)) setAttention(list); })
      .catch(() => {});
    return () => { alive = false; };
  }, [authUser, view]);
  useEffect(() => {
    if (authChecked && requiresAccount(view) && !authUser) {
      window.location.replace(accountLink(view));
    }
  }, [authChecked, authUser, view]);
  const notify = useCallback((message: string, error = false) => {
    setToast({ message, error });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), error ? 7500 : 4200);
  }, []);
  const refresh = useCallback(async () => {
    const s = await getData<Workspace>();
    if (s.account.role === "carrier" || s.fleet.length > 0) {
      setCarrierDemoState(s);
    }
    setState(s);
  }, []);
  const refreshAll = useCallback(async () => {
    await refresh();
    const a = await fetch("/api/catalog", { cache: "no-store" }).then((r) => r.json()) as { carriers: Carrier[] };
    setAll(a.carriers);
    if (!filteredByRoute) {
      setResults(a.carriers);
      return;
    }
    const r = await fetch(`/api/catalog?${new URLSearchParams({ origin: trip.origin, destination: trip.destination, date: trip.date, passengers: String(trip.passengers), withChildren: String(Boolean(trip.withChildren)) })}`, { cache: "no-store" }).then((response) => response.json()) as { carriers: Carrier[] };
    setResults(r.carriers);
  }, [refresh, trip, filteredByRoute]);
  const navigate = useCallback((v: View) => {
    if(!initialPreviewSandbox&&authUser?.role==="customer"&&(v==="orders"||v==="favorites")){window.location.assign("/account/customer#"+v);return}
    if (v === "carrier" && !initialPreviewSandbox) {
      window.location.assign("/account?role=carrier");
      return;
    }
    if (requiresAccount(v) && !authUser) {
      window.location.assign(accountLink(v));
      return;
    }
    setView(v);
    setSelected(null);
    setDialog(null);
    if (v !== "admin") {
      safePushHistory(v === "search" ? "/" : `/?view=${v}`);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [authUser, initialPreviewSandbox]);
  useEffect(() => {
    const onPop = () => {
      setView(validView(new URLSearchParams(location.search).get("view")));
      setDialog(null);
      setSelected(null);
    };
    window.addEventListener("popstate", onPop);
    if (!initialized.current) {
      initialized.current = true;
      const params = new URLSearchParams(location.search);
      const invitation =
        new URLSearchParams(location.hash.slice(1)).get("invite") ||
        params.get("invite");
      if (invitation) safePushHistory("/?view=carrier", true);
      setView(validView(params.get("view")));
      // Deep link back to a carrier's reviews, e.g. after signing in to leave a rating.
      const linkedCarrier = Number(params.get("carrier"));
      if (Number.isSafeInteger(linkedCarrier) && linkedCarrier > 0) {
        const found = catalog.find((item) => item.id === linkedCarrier);
        if (found) {
          setSelectedTab(params.get("tab") === "reviews" ? "reviews" : "about");
          setSelected(found);
        }
        safePushHistory("/", true);
      }
      (async () => {
        try {
          await refresh();
          if (invitation) {
            await perform("claim", { token: invitation });
            await refresh();
            safePushHistory("/?view=carrier", true);
            notify("Заявка доступна для согласования");
          }
          if (params.get("payment")) {
            await perform("syncPayment", { id: params.get("payment") });
            await refresh();
            safePushHistory("/?view=orders", true);
          }
        } catch (e) {
          notify(errorText(e), true);
        }
      })();
    }
    return () => window.removeEventListener("popstate", onPop);
  }, [refresh, notify, catalog]);

  // Live online presence heartbeat for owner analytics
  useEffect(() => {
    const ping = () => {
      perform("pingPresence", { view }).catch(() => {});
    };
    const id = setInterval(ping, 30000);
    if (initialized.current && state?.account.id) {
      ping();
    }
    return () => clearInterval(id);
  }, [view, state?.account.id]);
  const favorite = async (id: number) => {
    if (!authUser) {
      window.location.assign(accountLink("favorites"));
      return;
    }
    if (favoritesBusy.current.has(id)) return;
    favoritesBusy.current.add(id);
    try {
      const s = state || (await getData<Workspace>());
      const saved = !(deskUser?deskSaved:s.favorites).includes(id);
      if(deskUser){const r=await fetch("/api/customer",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"favorite",id,saved})});if(!r.ok)throw Error("Не удалось изменить избранное");setDeskSaved(old=>saved?[...new Set([...old,id])]:old.filter(x=>x!==id))}
      if (saved) trackCarrier("favorite", id);
      if(!deskUser)await perform("favorite", { carrierId: id, saved });
      setState((prev) => {
        const p = prev || s;
        return {
          ...p,
          favorites: saved
            ? [...new Set([...p.favorites, id])]
            : p.favorites.filter((f) => f !== id),
        };
      });
      notify(
        saved
          ? "Перевозчик добавлен в избранное"
          : "Перевозчик удалён из избранного",
      );
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      favoritesBusy.current.delete(id);
    }
  };
  const search = async (t: Trip) => {
    setSearching(true);
    try {
      const response = await fetch(`/api/catalog?${new URLSearchParams({ origin: t.origin, destination: t.destination, date: t.date, passengers: String(t.passengers), withChildren: String(Boolean(t.withChildren)) })}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Не удалось выполнить поиск.");
      const r = await response.json() as { carriers: Carrier[] };
      setTrip(t);
      setFilteredByRoute(true);
      setResults(r.carriers);
      notify(
        r.carriers.length
          ? `Поиск завершён. Доступно перевозчиков: ${r.carriers.length}`
          : "По этому запросу перевозчики не найдены",
      );
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setSearching(false);
    }
  };
  const showAllCarriers = async () => {
    setSearching(true);
    try {
      const response = await fetch("/api/catalog", { cache: "no-store" });
      if (!response.ok) throw new Error("Не удалось загрузить каталог.");
      const r = await response.json() as { carriers: Carrier[] };
      setAll(r.carriers);
      setResults(r.carriers);
      setFilteredByRoute(false);
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setSearching(false);
    }
  };
  const catalogCities = Array.from(
    new Set(all.flatMap((c) => (Array.isArray(c.cities) ? c.cities : []))),
  );
  const nav = (mobile = false) => (
    <nav
      aria-label={mobile ? "Мобильная навигация" : "Главная навигация"}
      className={mobile ? "bottom-nav" : "main-nav"}
    >
      {navItems.filter(({ v }) => v === "search" || (authChecked && Boolean(authUser))).map(({ v, label, icon: Icon }) => (
        <button
          key={v}
          className={view === v ? "active" : ""}
          aria-current={view === v ? "page" : undefined}
          onClick={() => navigate(v)}
        >
          <Icon size={16} />
          <span>{mobile && v === "search" ? "Поиск" : label}</span>
          {v === "orders" && !initialPreviewSandbox && attention.length > 0 && (
            <small className="nav-attention">{attention.length}</small>
          )}
          {v === "orders" && initialPreviewSandbox && !!state?.bookings.length && (
            <small>{state.bookings.length}</small>
          )}
          {v === "favorites" && !!favorites.length && (
            <small>{favorites.length}</small>
          )}
        </button>
      ))}
      {mobile && (
        <button onClick={() => window.location.assign(authUser?.role === "carrier" ? "/account/carrier" : "/account?role=carrier")}>
          <BusFront size={16} />
          <span>{authUser?.role === "carrier" ? "Кабинет" : "Партнёрам"}</span>
        </button>
      )}
    </nav>
  );
  return (
    <div className="site-shell">
      <PreviewRoleDock
        visible={Boolean(initialPreviewSandbox)}
        activeMode={
          view === "admin"
            ? "admin"
            : view === "carrier"
              ? "carrier"
              : previewMode === "admin"
                ? "admin"
                : "customer"
        }
        onSelectCustomer={() => {
          setPreviewMode("customer");
          navigate("search");
          void refresh();
        }}
        onSelectCarrier={() => {
          setPreviewMode("carrier");
          navigate("carrier");
          void refresh();
        }}
        onSelectAdmin={() => {
          setPreviewMode("admin");
          navigate("admin");
          void refresh();
        }}
      />
      <header className="site-header">
        <div className="container header-inner">
          <button
            className="brand-button"
            aria-label="TransPort — на главную"
            onClick={() => navigate("search")}
          >
            <Brand />
          </button>
          {nav()}
          <div className="header-actions">
            {authChecked && authUser && (
              <button
                className={`tp-security-link ${view === "security" ? "active" : ""}`}
                title="Центр безопасности"
                aria-label="Центр безопасности"
                onClick={() => navigate("security")}
              >
                <ShieldCheck size={15} />
                <span>Защита данных</span>
              </button>
            )}
            <a className="partner-link" href={authUser?.role === "carrier" ? "/account/carrier" : "/account?role=carrier"}>
              <ShieldCheck size={15} />
              <span>{authUser?.role === "carrier" ? "Кабинет перевозчика" : "Перевозчикам"}</span>
              <ArrowUpRight size={14} />
            </a>
            {(initialPreviewSandbox || state?.account.role === "admin") && (
              <button
                type="button"
                onClick={() => {
                  if (initialPreviewSandbox) {
                    setSandboxRole("admin");
                    setPreviewMode("admin");
                  }
                  navigate("admin");
                }}
                className={`tp-security-link owner-top-link ${view === "admin" ? "active" : ""}`}
                title="Панель управления владельца площадки"
              >
                <BarChart3 size={15} />
                <span>Панель владельца</span>
              </button>
            )}
            <span className="header-divider" />
            <a
              href={deskUser?"/account/customer":authUser?.role==="carrier"?"/account/carrier":"/account"}
              className="profile-button"
              title={authUser ? "Личный кабинет" : "Вход и регистрация заказчика или перевозчика"}
              aria-label={authUser ? "Личный кабинет" : "Войти или зарегистрироваться"}
            >
              <span className="profile-avatar" aria-hidden="true">
                <UserRound size={17} />
              </span>
              <span className="profile-label">{authUser ? "Личный кабинет" : "Войти / Регистрация"}</span>
              <ChevronDown size={12} />
            </a>
          </div>
        </div>
      </header>
      <main className={`container main-content view-${view}`}>
        {view === "search" && (() => {
          const item = attention.find((a) => !dismissed.includes(`${a.kind}-${a.orderId}`));
          if (!item) return null;
          return (
            <div className="home-attention" role="status">
              <Star size={20} fill="currentColor" />
              <span>
                {item.kind === "rate"
                  ? <>Как прошла поездка с <b>{item.carrierName}</b>? Оцените перевозчика — это займёт минуту.</>
                  : <>Поездка с <b>{item.carrierName}</b> состоялась? Подтвердите её и оцените перевозчика.</>}
              </span>
              <button type="button" className="deal-pay-link" onClick={() => { if(deskUser)return window.location.assign("/account/customer#messages/"+item.orderId);setAutoOpenOrderId(item.orderId); navigate("orders"); }}>
                {item.kind === "rate" ? "Оценить" : "Подтвердить поездку"}
              </button>
              <button type="button" className="home-attention-close" aria-label="Скрыть напоминание" onClick={() => {
                const next = [...dismissed, `${item.kind}-${item.orderId}`];
                setDismissed(next);
                try { window.localStorage.setItem("tp_attention_dismissed", JSON.stringify(next.slice(-100))); } catch { /* ignore */ }
              }}><X size={16} /></button>
            </div>
          );
        })()}
        {requiresAccount(view) && (!authChecked || !authUser) ? (
          <section className="content-panel" style={{ padding: 32, textAlign: "center" }}>Проверяем вход в аккаунт…</section>
        ) : view === "search" ? (
          <>
            <SearchHero
              trip={trip}
              extraCities={catalogCities}
              heroTagline={
                state?.billing
                  ? state.billing.heroTagline
                  : initialHeroTagline
              }
              busy={searching}
              onSearch={search}
              onOpenBroadcast={(t) => {
                setTrip(t);
                setBroadcastTrip(t);
              }}
            />
            <AdRotatorWindow
              ads={state?.ads?.length ? state.ads : initialAds}
              isAdmin={
                previewMode === "admin" || state?.account.role === "admin"
              }
              onNavigate={navigate}
            />
            <Returns key={filteredByRoute?JSON.stringify(trip):"all"} search={filteredByRoute?trip:undefined} role={authUser?.role} onOrder={id=>{if(deskUser)return window.location.assign("/account/customer#messages/"+id);setAutoOpenOrderId(id);navigate("orders")}}/>
            <Catalog
              key={`${filteredByRoute ? "route" : "all"}-${trip.origin}-${trip.destination}-${trip.date}-${trip.passengers}`}
              carriers={results}
              trip={trip}
              filteredByRoute={filteredByRoute}
              onShowAll={() => void showAllCarriers()}
              favorites={favorites}
              onFavorite={favorite}
              onOpen={setSelected}
              onOpenBroadcast={() => setBroadcastTrip(trip)}
              onSearchPage={() => navigate("search")}
              busy={searching}
            />
          </>
        ) : view === "favorites" ? (
          <>
            <div className="mb-5 rounded-xl border border-[#a6ff6b55] bg-[#163a2b] px-4 py-3 text-sm text-[#d9efd9]">В этой версии избранное пока хранится в этом браузере и ещё не синхронизируется с вашим аккаунтом.</div>
            <div className="page-intro">
              <span className="eyebrow dark-eyebrow">
                <span className="tiny-dot" />
                ЛИЧНЫЙ СПИСОК
              </span>
              <h1>Избранное</h1>
              <p>Перевозчики, которых вы сохранили для будущих поездок.</p>
            </div>
            <Catalog
              carriers={all.filter((c) => favorites.includes(c.id))}
              favoriteMode
              trip={trip}
              favorites={favorites}
              onFavorite={favorite}
              onOpen={setSelected}
              onSearchPage={() => navigate("search")}
            />
          </>
        ) : view === "security" ? (
          authUser ? <AccountSecurity user={authUser} /> : null
        ) : view === "orders" && !initialPreviewSandbox ? (
          <CustomerDeals autoOpenId={autoOpenOrderId} onFindCarrier={() => navigate("search")} />
        ) : view === "orders" ? (
          <>
            <Orders
              rows={state?.bookings || []}
              broadcasts={state?.broadcasts || []}
              initialOrderId={autoOpenOrderId}
              onClearInitialOrder={() => setAutoOpenOrderId(null)}
              onRefresh={refresh}
              notify={notify}
              toSearch={() => navigate("search")}
            />
          </>
        ) : view === "carrier" ? (
          <PartnerArea
            state={
              initialPreviewSandbox
                ? carrierDemoState || sandboxCarrierWorkspace || state
                : state
            }
            refresh={refreshAll}
            notify={notify}
            login={() => window.location.assign("/account?role=carrier")}
            toSearch={() => navigate("search")}
          />
        ) : (
          <AdminArea
            state={state}
            initialData={sandboxAdminData}
            forceOpen={Boolean(initialPreviewSandbox)}
            refresh={refreshAll}
            notify={notify}
            toSearch={() => navigate("search")}
          />
        )}
      </main>
      <footer className="site-footer tp-footer">
        <div className="container tp-foot-main">
          <div className="tp-foot-brand">
            <button className="brand-button" onClick={() => navigate("search")} aria-label="TransPort — на главную">
              <Brand />
            </button>
            <p>Платформа заказных перевозок по России</p>
          </div>
          <nav className="tp-foot-links" aria-label="Ссылки подвала">
            <a href="/account">
              <UserRound size={15} />
              <span>{authUser ? "Кабинет" : "Войти"}</span>
            </a>
            {authChecked && authUser && (
              <button type="button" onClick={() => navigate("security")}>
                <ShieldCheck size={15} />
                <span>Безопасность</span>
              </button>
            )}
            <button type="button" onClick={() => setDialog("support")}>
              <Headphones size={15} />
              <span>Поддержка</span>
            </button>
            <a href="/account?role=carrier">
              <BusFront size={15} />
              <span>Перевозчикам</span>
            </a>
            <a href="/privacy" title="Политика конфиденциальности">
              <LockKeyhole size={15} />
              <span>Конфиденциальность</span>
            </a>
            <a href="/consent" title="Согласие на обработку персональных данных">
              <FileCheck2 size={15} />
              <span>Обработка данных</span>
            </a>
            <a href="/offer" title="Оферта и цены для перевозчиков">
              <ReceiptText size={15} />
              <span>Оферта и цены</span>
            </a>
          </nav>
        </div>
        <div className="container tp-foot-base">
          <span>© 2026 TransPort (TP) · Агрегатор заказных перевозок</span>
          <span>Сорочинский Никита Владимирович · ИНН 760216536627</span>
        </div>
      </footer>
      {nav(true)}
      {selected && (
        <CarrierDialog
          c={selected}
          trip={trip}
          account={state?.account || null}
          saved={favorites.includes(selected.id) || false}
          onSave={() => favorite(selected.id)}
          onClose={() => {
            setSelected(null);
            setSelectedTab("about");
          }}
          initialTab={selectedTab}
          signedInRole={authUser?.role ?? null}
          onReviewsChanged={(carrierId, summary) => {
            const apply = (list: Carrier[]) =>
              list.map((item) =>
                item.id === carrierId
                  ? { ...item, rating: summary.rating, reviews: summary.count }
                  : item,
              );
            setAll(apply);
            setResults(apply);
          }}
          onBooked={async (id) => {
            await refresh();
            if(deskUser)return window.location.assign("/account/customer#messages/"+id);
            setAutoOpenOrderId(id);
            navigate("orders");
            notify(
              `Чат с перевозчиком по сделке № TP-${String(id).padStart(4, "0")} открыт`,
            );
          }}
        />
      )}{" "}
      {broadcastTrip && (
        <BroadcastModal
          trip={broadcastTrip}
          account={state?.account || null}
          onClose={() => setBroadcastTrip(null)}
          onCreated={async (id) => {
            setBroadcastTrip(null);
            if(deskUser)return window.location.assign("/account/customer#tenders");
            await refresh();
            navigate("orders");
            notify(
              `Заявка № ТЗ-${String(id).padStart(4, "0")} отправлена всем перевозчикам!`,
            );
          }}
        />
      )}{" "}
      {dialog === "support" && (
        <SupportDialog
          onClose={() => setDialog(null)}
          email={state?.account.email}
        />
      )}{" "}
      {toast && (
        <div
          className={`toast ${toast.error ? "error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <CircleAlert size={18} /> : <CircleCheck size={18} />}
          <span>{toast.message}</span>
          <button
            aria-label="Закрыть уведомление"
            onClick={() => setToast(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
