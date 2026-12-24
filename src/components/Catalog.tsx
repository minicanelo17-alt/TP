"use client";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowDownUp,
  ArrowRight,
  Baby,
  BusFront,
  ChevronDown,
  Grid2X2,
  Heart,
  LayoutList,
  MapPin,
  Megaphone,
  SearchX,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Star,
  UsersRound,
  Van,
  Wifi,
  X,
  Crown,
} from "lucide-react";
import {
  AMENITIES,
  BUS_CLASSES,
  KINDS,
  dateText,
  money,
  plural,
  ratingText,
  type Carrier,
  type Trip,
} from "@/lib/types";
import { EmptyState, Verified } from "./ui";
import { trackCarrier } from "@/lib/carrier-tracking";
import { PLANS, trustLabel } from "@/lib/plans";
export function CarrierCard({
  c,
  saved,
  onSave,
  onOpen,
  priority = false,
}: {
  c: Carrier;
  saved: boolean;
  onSave: () => void;
  onOpen: () => void;
  priority?: boolean;
}) {
  return (
    <article className={`carrier-card${c.plan === "premium" ? " is-premium" : ""}`}>
      <div className="carrier-photo">
        {c.plan && c.plan !== "base" && (
          <span className={`plan-badge plan-${c.plan}`} title={c.plan === "premium" ? "Премиум-партнёр TransPort" : "Партнёр на тарифе «Бизнес»"}>
            <Crown size={12} /> {c.plan === "premium" ? "Премиум-партнёр" : PLANS[c.plan].name}
          </span>
        )}
        <button
          className="photo-link"
          onClick={onOpen}
          aria-label={`Подробнее о ${c.name}`}
        >
          <img
            src={c.image}
            alt={`${c.model} — транспорт компании ${c.name}`}
            loading={priority ? "eager" : "lazy"}
          />
        </button>
        <span className="vehicle-tag">
          {c.kind === "bus" ? <BusFront size={13} /> : <Van size={14} />}{" "}
          {KINDS[c.kind]}
        </span>
        {c.childrenAllowed && (
          <span
            className="children-photo-badge"
            title={
              c.gaiNotificationSupport
                ? "Допуск к перевозке детей (ОПГД) + подача уведомления в Госавтоинспекцию"
                : "Допуск к перевозке детей (ОПГД по ПП РФ № 1527)"
            }
          >
            <Baby size={13} />
            {c.gaiNotificationSupport ? "Дети · ГАИ под ключ" : "Дети · ОПГД"}
          </span>
        )}
        <button
          className={`heart-button ${saved ? "is-saved" : ""}`}
          onClick={onSave}
          aria-label={
            saved
              ? `Убрать ${c.name} из избранного`
              : `Добавить ${c.name} в избранное`
          }
          aria-pressed={saved}
        >
          <Heart size={18} fill={saved ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="carrier-body">
        <div className="carrier-title-row">
          <button onClick={onOpen} className="carrier-name">
            {c.name}
            {c.verified && <Verified />}
          </button>
          <span className="rating">
            <Star size={13} fill="currentColor" />
            {c.rating ? ratingText(c.rating) : "Новый"}
          </span>
        </div>
        <div className="carrier-model">
          {c.model}
          <i /> {c.year} г.
          <span className="card-reviews">
            {c.reviews
              ? `${c.reviews} ${plural(c.reviews, ["отзыв", "отзыва", "отзывов"])}`
              : "Новый перевозчик"}
          </span>
        </div>
        {c.trust && (
          <div className={`trust-chip trust-${c.trust.level}`} title={`Индекс надёжности TransPort: ${c.trust.score} из 100`}>
            <ShieldCheck size={13} />
            <b>{c.trust.score}</b>
            <span>надёжность · {trustLabel(c.trust.score).toLowerCase()}</span>
            {c.trust.completedTrips > 0 && <em>{c.trust.completedTrips} {plural(c.trust.completedTrips, ["поездка", "поездки", "поездок"])}</em>}
          </div>
        )}
        <div className="vehicle-specs">
          {c.kind === "bus" && c.busClass && <span><BusFront size={14} />{BUS_CLASSES[c.busClass]}</span>}
          {c.corporateShuttle && <span><UsersRound size={14} />Корпоративная развозка</span>}
          <span>
            <UsersRound size={14} />
            {c.seats} {plural(c.seats, ["место", "места", "мест"])}
          </span>
          <span>
            <BusFront size={14} />
            Парк: {c.fleetSize || 1}{" "}
            {plural(c.fleetSize || 1, ["автобус", "автобуса", "автобусов"])}
          </span>
          {c.cities?.length > 0 && (
            <span title={c.cities.join(", ")}>
              <MapPin size={14} />
              {c.cities.slice(0, 2).join(", ")}
              {c.cities.length > 2 ? ` +${c.cities.length - 2}` : ""}
            </span>
          )}
          {c.amenities.includes("climate") && (
            <span>
              <Snowflake size={14} />
              Климат
            </span>
          )}
          {c.amenities.includes("wifi") && (
            <span>
              <Wifi size={14} />
              Wi-Fi
            </span>
          )}
        </div>
        <div className="carrier-bottom">
          <div>
            <small>Стоимость поездки</small>
            <strong>
              <em>от</em> {money(c.price)}
            </strong>
          </div>
          <button className="select-carrier" onClick={onOpen}>
            Выбрать
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </article>
  );
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="filter-group">
      <button
        className="filter-group-title"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {title}
        <ChevronDown size={14} className={open ? "" : "closed"} />
      </button>
      {open && <div className="filter-group-content">{children}</div>}
    </div>
  );
}
export default function Catalog({
  carriers,
  trip,
  filteredByRoute = false,
  onShowAll,
  favorites,
  onFavorite,
  onOpen,
  onOpenBroadcast,
  favoriteMode = false,
  onSearchPage,
  busy = false,
}: {
  carriers: Carrier[];
  trip: Trip;
  filteredByRoute?: boolean;
  onShowAll?: () => void;
  favorites: number[];
  onFavorite: (id: number) => void;
  onOpen: (c: Carrier) => void;
  onOpenBroadcast?: () => void;
  favoriteMode?: boolean;
  onSearchPage: () => void;
  busy?: boolean;
}) {
  const [types, setTypes] = useState<string[]>([]);
  const [busClasses, setBusClasses] = useState<string[]>([]);
  const [corporateOnly, setCorporateOnly] = useState(false);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [minRating, setMinRating] = useState(0);
  const [sort, setSort] = useState("recommended");
  const [mode, setMode] = useState("grid");
  const [mobile, setMobile] = useState(false);
  const [verified, setVerified] = useState(false);
  const [childrenOnly, setChildrenOnly] = useState(Boolean(trip.withChildren));
  const [min, setMin] = useState(0);
  const [max, setMax] = useState<number | null>(null);
  const [limit, setLimit] = useState(8);
  const ceiling = Math.max(
    100000,
    ...carriers.map((c) => Math.ceil(c.price / 10000) * 10000),
  );
  const upper = max ?? ceiling;
  const toggle = (x: string, arr: string[], set: (v: string[]) => void) =>
    set(arr.includes(x) ? arr.filter((a) => a !== x) : [...arr, x]);
  const reset = () => {
    setTypes([]);
    setBusClasses([]);
    setCorporateOnly(false);
    setAmenities([]);
    setMinRating(0);
    setMin(0);
    setMax(null);
    setVerified(false);
    setChildrenOnly(false);
    setLimit(8);
  };
  const countFilters =
    types.length +
    busClasses.length +
    Number(corporateOnly) +
    amenities.length +
    Number(minRating > 0) +
    Number(min > 0 || max !== null) +
    Number(verified) +
    Number(childrenOnly);
  const filtered = carriers
    .filter(
      (c) =>
        (!types.length || types.includes(c.kind)) &&
        (!busClasses.length || (c.kind === "bus" && Boolean(c.busClass && busClasses.includes(c.busClass)))) &&
        (!corporateOnly || Boolean(c.corporateShuttle)) &&
        amenities.every((a) => c.amenities.includes(a)) &&
        c.rating >= minRating &&
        c.price >= min &&
        c.price <= upper &&
        (!verified || c.verified) &&
        (!childrenOnly || Boolean(c.childrenAllowed)),
    )
    .sort((a, b) =>
      sort === "recommended"
        ? Number(Boolean(a.demo)) - Number(Boolean(b.demo)) ||
          PLANS[b.plan ?? "base"].rank - PLANS[a.plan ?? "base"].rank ||
          (b.trust?.score ?? 0) - (a.trust?.score ?? 0) || b.rating - a.rating
        : sort === "trust"
          ? (b.trust?.score ?? -1) - (a.trust?.score ?? -1) || b.rating - a.rating
          : sort === "low"
        ? a.price - b.price
        : sort === "high"
          ? b.price - a.price
          : sort === "capacity"
            ? b.seats - a.seats
            : Number(Boolean(a.demo)) - Number(Boolean(b.demo)) ||
              b.rating - a.rating ||
              b.reviews - a.reviews,
    );
  const shownIds = filtered.slice(0, limit).map((c) => c.id).join(",");
  // Count each card shown in the results once per session for the carrier's analytics.
  useEffect(() => {
    if (shownIds) trackCarrier("impression", shownIds.split(",").map(Number));
  }, [shownIds]);
  if (favoriteMode && !carriers.length)
    return (
      <EmptyState
        icon={<Heart size={31} />}
        heading="Сохраните тех, кто вам нравится"
        text="Нажмите на сердечко в карточке перевозчика. Здесь можно будет сравнить транспорт и вернуться к выбору."
        action={onSearchPage}
      />
    );
  return (
    <div className={`catalog-layout ${favoriteMode ? "favorites-layout" : ""}`}>
      <div
        className={`filter-shade ${mobile ? "visible" : ""}`}
        onClick={() => setMobile(false)}
      />
      <aside className={`filter-column ${mobile ? "mobile-open" : ""}`}>
        <div className="filter-panel">
          <div className="filter-heading">
            <h2>
              <SlidersHorizontal size={17} />
              Фильтры
            </h2>
            <button
              onClick={reset}
              className="reset-filters"
              title="Сбросить все фильтры"
            >
              Сбросить
            </button>
            <button
              aria-label="Закрыть фильтры"
              className="mobile-close icon-button"
              onClick={() => setMobile(false)}
            >
              <X size={19} />
            </button>
          </div>
          <Group title="Тип транспорта">
            {Object.entries(KINDS).map(([v, label]) => (
              <label className="check-row" key={v}>
                <input
                  type="checkbox"
                  checked={types.includes(v)}
                  onChange={() => toggle(v, types, setTypes)}
                />
                <span>{label}</span>
                <small>{carriers.filter((c) => c.kind === v).length}</small>
              </label>
            ))}
           </Group>
           <Group title="Класс автобуса">
             {Object.entries(BUS_CLASSES).map(([value, label]) => (
               <label className="check-row" key={value}>
                 <input type="checkbox" checked={busClasses.includes(value)} onChange={() => toggle(value, busClasses, setBusClasses)} />
                 <span>{label}</span>
                 <small>{carriers.filter((c) => c.kind === "bus" && c.busClass === value).length}</small>
               </label>
             ))}
           </Group>
           <Group title="Назначение">
             <label className="check-row">
               <input type="checkbox" checked={corporateOnly} onChange={(event) => setCorporateOnly(event.target.checked)} />
               <span>Корпоративная развозка</span>
               <small>{carriers.filter((c) => c.corporateShuttle).length}</small>
             </label>
           </Group>
           <Group title="Стоимость поездки, ₽">
            <div className="price-inputs">
              <label>
                <span>от</span>
                <input
                  aria-label="Минимальная стоимость"
                  type="number"
                  min="0"
                  max={upper}
                  step="500"
                  value={min}
                  onChange={(e) =>
                    setMin(Math.max(0, Math.min(upper, Number(e.target.value))))
                  }
                />
              </label>
              <span>—</span>
              <label>
                <span>до</span>
                <input
                  aria-label="Максимальная стоимость"
                  type="number"
                  min={min}
                  max={ceiling}
                  step="500"
                  value={upper}
                  onChange={(e) =>
                    setMax(
                      Math.min(ceiling, Math.max(min, Number(e.target.value))),
                    )
                  }
                />
              </label>
            </div>
            <div className="range-wrap">
              <div className="range-track" />
              <div
                className="range-active"
                style={{
                  left: `${(min / ceiling) * 100}%`,
                  right: `${100 - (upper / ceiling) * 100}%`,
                }}
              />
              <input
                type="range"
                aria-label="Нижняя граница цены"
                min="0"
                max={ceiling}
                step="500"
                value={min}
                onChange={(e) =>
                  setMin(Math.min(Number(e.target.value), upper - 500))
                }
              />
              <input
                type="range"
                aria-label="Верхняя граница цены"
                min="0"
                max={ceiling}
                step="500"
                value={upper}
                onChange={(e) =>
                  setMax(Math.max(Number(e.target.value), min + 500))
                }
              />
            </div>
          </Group>
          <Group title="Рейтинг перевозчика">
            <div className="rating-filters">
              {[0, 45, 48].map((v) => (
                <button
                  key={v}
                  className={minRating === v ? "active" : ""}
                  onClick={() => setMinRating(v)}
                >
                  {v === 0 ? (
                    "Любой"
                  ) : (
                    <>
                      <Star size={11} fill="currentColor" />
                      {ratingText(v)}+
                    </>
                  )}
                </button>
              ))}
            </div>
          </Group>
          <Group title="Удобства в салоне">
            {["climate", "wifi", "usb", "luggage"].map((v) => (
              <label key={v} className="check-row">
                <input
                  type="checkbox"
                  checked={amenities.includes(v)}
                  onChange={() => toggle(v, amenities, setAmenities)}
                />
                <span>{AMENITIES[v]}</span>
              </label>
            ))}
          </Group>
          <label className="verified-filter opgd-sidebar-filter">
            <Baby size={16} />
            <span>Перевозка детей (ГАИ)</span>
            <input
              type="checkbox"
              checked={childrenOnly}
              onChange={(e) => setChildrenOnly(e.target.checked)}
            />
          </label>
          <label className="verified-filter">
            <ShieldCheck size={16} />
            <span>Только проверенные</span>
            <input
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
            />
          </label>
          <button
            className="btn btn-primary mobile-filter-submit"
            onClick={() => setMobile(false)}
          >
            Показать результаты · {filtered.length}
          </button>
        </div>
        <div className="safety-note">
          <ShieldCheck size={25} />
          <div>
            <strong>Спокойно в пути</strong>
            <p>Оплата только после согласования поездки.</p>
          </div>
        </div>
      </aside>
      <section
        className={`results ${busy ? "is-loading" : ""}`}
        aria-busy={busy}
      >
        <div className="results-heading">
          <div>
            <div className="result-count-row">
              <h2>
                {favoriteMode
                  ? "Сохранённые перевозчики"
                  : "Доступные перевозчики"}
              </h2>
              <span className="result-count">{filtered.length}</span>
            </div>
            <div className="route-summary">
              {favoriteMode ? (
                <>
                  <Heart size={13} />
                  Ваш личный список
                </>
              ) : filteredByRoute ? (
                <>
                  <span>{trip.origin}</span>
                  <ArrowRight size={12} />
                  <span>{trip.destination}</span>
                  <i />
                  {dateText(trip.date)}
                  {onShowAll && (
                    <button
                      type="button"
                      className="reset-filters"
                      style={{ marginLeft: 10 }}
                      onClick={onShowAll}
                    >
                      Показать всех
                    </button>
                  )}
                </>
              ) : (
                <>
                  <MapPin size={13} />
                  <span>Все направления · укажите маршрут выше для точного подбора</span>
                </>
              )}
            </div>
          </div>
          <div className="result-tools">
            <label className="sort-select">
              <ArrowDownUp size={14} />
              <select
                aria-label="Сортировка перевозчиков"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="recommended">Рекомендуемые</option>
                <option value="trust">По надёжности</option>
                <option value="rating">По рейтингу</option>
                <option value="low">Сначала дешевле</option>
                <option value="high">Сначала дороже</option>
                <option value="capacity">По вместимости</option>
              </select>
              <ChevronDown size={12} />
            </label>
            <div className="view-switch">
              <button
                aria-label="Карточками"
                aria-pressed={mode === "grid"}
                className={mode === "grid" ? "active" : ""}
                onClick={() => setMode("grid")}
              >
                <Grid2X2 size={16} />
              </button>
              <button
                aria-label="Списком"
                aria-pressed={mode === "list"}
                className={mode === "list" ? "active" : ""}
                onClick={() => setMode("list")}
              >
                <LayoutList size={17} />
              </button>
            </div>
          </div>
        </div>
        <button
          className="mobile-filter-toggle"
          onClick={() => setMobile(true)}
        >
          <SlidersHorizontal size={15} />
          Фильтры {countFilters > 0 && `· ${countFilters}`}
        </button>
        {filtered.length ? (
          <>
            <div
              className={`carrier-grid ${mode === "list" ? "list-mode" : ""}`}
            >
              {filtered.slice(0, limit).map((c, i) => (
                <CarrierCard
                  key={c.id}
                  c={c}
                  priority={i < 2}
                  saved={favorites.includes(c.id)}
                  onSave={() => onFavorite(c.id)}
                  onOpen={() => onOpen(c)}
                />
              ))}
            </div>
            {limit < filtered.length && (
              <button
                className="load-more"
                onClick={() => setLimit((v) => v + 4)}
              >
                Показать ещё {Math.min(4, filtered.length - limit)}{" "}
                {plural(Math.min(4, filtered.length - limit), [
                  "перевозчика",
                  "перевозчика",
                  "перевозчиков",
                ])}
                <ChevronDown size={15} />
              </button>
            )}
            {!favoriteMode && onOpenBroadcast && (
              <div className="broadcast-catalog-callout">
                <div>
                  <strong>
                    Хотите собрать предложения сразу от всех перевозчиков?
                  </strong>
                  <p>
                    Отправьте одну общую заявку по маршруту «{trip.origin} →{" "}
                    {trip.destination}» — свободные компании сами предложат вам
                    свою стоимость.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onOpenBroadcast}
                >
                  <Megaphone size={15} />
                  Отправить всем перевозчикам
                </button>
              </div>
            )}
          </>
        ) : !favoriteMode && onOpenBroadcast ? (
          <div className="empty-state broadcast-empty-state">
            <div className="empty-icon">
              <Megaphone size={31} />
            </div>
            <h3>{countFilters ? "По выбранным параметрам перевозчики не найдены" : "По этому маршруту пока нет подходящих перевозчиков"}</h3>
            <p>
              Маршрут <b>{trip.origin}</b> → <b>{trip.destination}</b> (
              {dateText(trip.date, true)}, {trip.passengers} пасс.). {countFilters
                ? "Попробуйте изменить фильтры или отправьте общий запрос перевозчикам — они смогут предложить подходящий транспорт."
                : "Отправьте общий запрос перевозчикам, чтобы получить предложения по поездке."}
            </p>
            <div className="broadcast-empty-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={onOpenBroadcast}
              >
                <Megaphone size={16} />
                Отправить заявку всем перевозчикам
                <ArrowRight size={15} />
              </button>
              {filteredByRoute && onShowAll && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onShowAll}
                >
                  Показать всех перевозчиков
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                  onClick={countFilters ? reset : () => window.scrollTo({ top: 0, behavior: "smooth" })}
                >
                  {countFilters ? "Сбросить фильтры" : "Изменить маршрут"}
                </button>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<SearchX size={30} />}
            heading="Перевозчики не найдены"
            text={
              countFilters
                ? "Попробуйте увеличить бюджет или убрать часть фильтров."
                : "На этот маршрут пока нет доступного транспорта."
            }
            action={
              countFilters
                ? reset
                : () => window.scrollTo({ top: 0, behavior: "smooth" })
            }
            label={countFilters ? "Сбросить фильтры" : "Изменить маршрут"}
          />
        )}
      </section>
    </div>
  );
}
