/** Carrier placement plans (client-safe). Prices come from platform settings. */
export type PlanId = "base" | "business" | "premium";

export const PLANS: Record<PlanId, { name: string; tagline: string; rank: number; analyticsDays: number; tenderAlerts: boolean; features: string[] }> = {
  base: {
    name: "Старт",
    tagline: "Карточка в каталоге и прямые заявки",
    rank: 0,
    analyticsDays: 7,
    tenderAlerts: false,
    features: [
      "Карточка компании и автопарка в каталоге",
      "Прямые заявки, чат сделки и документы",
      "Календарь занятости",
      "Аналитика карточки за 7 дней",
    ],
  },
  business: {
    name: "Бизнес",
    tagline: "Больше заявок и первыми узнавать о заказах",
    rank: 1,
    analyticsDays: 90,
    tenderAlerts: true,
    features: [
      "Всё из «Старт»",
      "Мгновенные письма о новых заявках на бирже в ваших городах",
      "Выше в результатах поиска и бейдж «Бизнес»",
      "Полная аналитика: 30 и 90 дней, спрос по маршрутам",
    ],
  },
  premium: {
    name: "Премиум",
    tagline: "Максимум внимания заказчиков",
    rank: 2,
    analyticsDays: 90,
    tenderAlerts: true,
    features: [
      "Всё из «Бизнес»",
      "Первые позиции в поиске по вашим городам",
      "Золотой бейдж «Премиум-партнёр» в каталоге",
      "Приоритетная проверка анкеты и поддержка",
    ],
  },
};
export const PLAN_IDS: PlanId[] = ["base", "business", "premium"];
export const isPlan = (value: unknown): value is PlanId => value === "base" || value === "business" || value === "premium";

/** Public trust passport shown on carrier cards (no personal data). */
export type CarrierTrust = {
  score: number;              // 0–100 reliability index
  level: "new" | "good" | "high" | "top";
  verifiedDocs: boolean;      // INN and licence checked by TransPort staff
  memberSince: string | null; // ISO date of first publication / registration
  recentTrips?: number;
  repeatClients?: number;
  completedTrips: number;     // trips confirmed by customers
  declineRate: number | null; // % of deals declined by the carrier (null = not enough data)
  responseMinutes: number | null; // median time to the first reply in a deal
  openClaims: number;         // unresolved customer problem reports
};

export const trustLabel = (score: number) => (score >= 85 ? "Высокая" : score >= 70 ? "Хорошая" : score >= 50 ? "Средняя" : "Новый участник");
