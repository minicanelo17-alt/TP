import { eq } from "drizzle-orm";
import { db } from "@/db";
import { catalogEntries, platformSettings, platformStore } from "@/db/schema";
import { seedSharedState } from "@/lib/mock-server";
import { getPlatformSettings } from "@/lib/carrier-billing";
import type { AccountingDoc, AdBanner, BillingRequisites, CarrierSubscription } from "@/lib/types";

// Общее состояние площадки. Его меняет владелец в кабинете, а читают все посетители сайта.
// Хранится одной строкой platform_store (id = 'shared') и синхронизируется с catalog_entries,
// чтобы внешние ключи отзывов и публичный каталог всегда видели тех же перевозчиков.

export type StoredCarrier = {
  id: number;
  name: string;
  status?: string;
  demo?: boolean;
  ownerRole?: string;
  [key: string]: unknown;
};
export type StoredTicket = { id: number; email: string; message: string; createdAt: string };
export type StoredFiles = Record<string, { name: string; mime: string; content: string }>;

export type SharedState = {
  rev: number;
  ticketSeq: number;
  carriers: StoredCarrier[];
  ads: AdBanner[];
  billing: BillingRequisites;
  subscriptions: CarrierSubscription[];
  docs: AccountingDoc[];
  files: StoredFiles;
  tickets: StoredTicket[];
};

const ROW_ID = "shared";
const MAX_LIST = 5000;

async function readRow(): Promise<SharedState | null> {
  const [row] = await db.select().from(platformStore).where(eq(platformStore.id, ROW_ID)).limit(1);
  return row ? (row.data as unknown as SharedState) : null;
}

async function syncCatalog(carriers: StoredCarrier[]) {
  for (const carrier of carriers) {
    // Демо-карточка кабинета перевозчика (ownerRole = carrier) в публичный каталог не попадает.
    const hidden = carrier.status === "active" && carrier.ownerRole !== "carrier" ? 0 : 1;
    await db.insert(catalogEntries)
      .values({ id: carrier.id, data: carrier as never, hidden })
      .onConflictDoUpdate({ target: catalogEntries.id, set: { data: carrier as never, hidden } });
  }
}

async function currentPriceRub() {
  const settings = await getPlatformSettings();
  return settings.subscriptionPriceKopecks / 100;
}

/** Возвращает общее состояние; при первом обращении создаёт его из демо-данных. */
export async function getShared(): Promise<SharedState> {
  let state = await readRow();
  if (!state) {
    const seed = seedSharedState();
    const initial: SharedState = {
      rev: 1, ticketSeq: 1,
      carriers: seed.carriers as StoredCarrier[], ads: seed.ads, billing: seed.billing,
      subscriptions: [], docs: [], files: {}, tickets: [],
    };
    await db.insert(platformStore).values({ id: ROW_ID, data: initial as unknown as Record<string, unknown> }).onConflictDoNothing();
    state = (await readRow()) ?? initial;
    await syncCatalog(state.carriers);
  }
  // Цена подписки хранится в platform_settings (её использует оплата ЮKassa) — берём оттуда.
  state.billing = { ...state.billing, subscriptionPrice: await currentPriceRub() };
  return state;
}

export async function saveShared(state: SharedState): Promise<SharedState> {
  state.rev += 1;
  await db.update(platformStore)
    .set({ data: state as unknown as Record<string, unknown>, updatedAt: new Date() })
    .where(eq(platformStore.id, ROW_ID));
  await syncCatalog(state.carriers);
  return state;
}

/** То, что видят все посетители: активные перевозчики, активная реклама, шапка и реквизиты. */
export function publicSlice(state: SharedState) {
  return {
    rev: state.rev,
    carriers: state.carriers.filter((c) => c.status === "active" && c.ownerRole !== "carrier"),
    ads: state.ads.filter((a) => a.active),
    billing: state.billing,
  };
}

/** Полная общая часть для владельца. */
export function adminSlice(state: SharedState) {
  return {
    rev: state.rev,
    carriers: state.carriers,
    ads: state.ads,
    billing: state.billing,
    subscriptions: state.subscriptions,
    docs: state.docs,
    files: state.files,
    tickets: state.tickets,
  };
}

/** Применяет изменения владельца, отправленные из кабинета. */
export async function applyAdminPut(body: Record<string, unknown>): Promise<SharedState> {
  const state = await getShared();
  const list = <T,>(value: unknown): T[] | null => (Array.isArray(value) && value.length <= MAX_LIST ? (value as T[]) : null);

  const carriers = list<StoredCarrier>(body.carriers);
  if (carriers) {
    if (!carriers.every((c) => c && Number.isSafeInteger(c.id) && c.id > 0 && typeof c.name === "string")) {
      throw new Error("Проверьте список перевозчиков.");
    }
    // Если клиент отправил старую ревизию (например, после одобрения новой анкеты в другом блоке),
    // не затираем недавно опубликованных перевозчиков с ownerUserId.
    const clientRev = typeof body.rev === "number" ? body.rev : null;
    if (clientRev !== null && clientRev < state.rev) {
      const incomingIds = new Set(carriers.map((c) => c.id));
      const preserved = state.carriers.filter(
        (c) => typeof c.ownerUserId === "string" && c.ownerUserId && !incomingIds.has(c.id),
      );
      state.carriers = [...carriers, ...preserved];
    } else {
      state.carriers = carriers;
    }
  }

  const ads = list<AdBanner>(body.ads);
  if (ads) state.ads = ads;
  const subscriptions = list<CarrierSubscription>(body.subscriptions);
  if (subscriptions) state.subscriptions = subscriptions;
  const docs = list<AccountingDoc>(body.docs);
  if (docs) state.docs = docs;
  if (body.files && typeof body.files === "object" && !Array.isArray(body.files)) {
    state.files = body.files as StoredFiles;
  }

  if (body.billing && typeof body.billing === "object") {
    const incoming = body.billing as Partial<BillingRequisites>;
    const price = Number(incoming.subscriptionPrice);
    const validPrice = Number.isInteger(price) && price >= 100 && price <= 1_000_000 ? price : state.billing.subscriptionPrice;
    if (validPrice !== state.billing.subscriptionPrice) {
      await getPlatformSettings();
      await db.update(platformSettings)
        .set({ subscriptionPriceKopecks: validPrice * 100, updatedAt: new Date() })
        .where(eq(platformSettings.id, 1));
    }
    state.billing = { ...state.billing, ...incoming, subscriptionPrice: validPrice };
  }

  // Обращения приходят и от посетителей, поэтому объединяем списки, а не перезаписываем.
  const tickets = list<StoredTicket>(body.tickets);
  if (tickets) {
    const known = new Set(state.tickets.map((t) => t.id));
    const merged = [...state.tickets, ...tickets.filter((t) => !known.has(t.id))];
    state.tickets = merged.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 1000);
  }

  return saveShared(state);
}

/** Обращение из формы поддержки на публичном сайте. */
export async function addSupportTicket(email: string, message: string): Promise<StoredTicket> {
  const state = await getShared();
  state.ticketSeq += 1;
  const ticket: StoredTicket = { id: state.ticketSeq, email, message, createdAt: new Date().toISOString() };
  state.tickets = [ticket, ...state.tickets].slice(0, 1000);
  await saveShared(state);
  return ticket;
}
