import { getShared, saveShared, type StoredCarrier } from "@/lib/platform-store";
import { normalizeCityList } from "@/lib/types";

// Публикация перевозчика в общем каталоге после решения владельца по анкете.

export type ProfileForPublish = {
  userId: string;
  companyName: string;
  inn: string;
  ogrn: string | null;
  licenseNumber: string;
  phone: string;
  description: string | null;
  corporateShuttle: boolean;
};

export type VehicleForPublish = {
  model: string;
  busClass: string;
  seats: number;
  year: number;
  pricePerDay: number;
  photoUrl: string | null;
};

const DEFAULT_PHOTO = "/images/white-coach.jpg";

/** Публикует компанию из анкеты. Повторная публикация обновляет ту же карточку. */
export async function publishApprovedCarrier(
  profile: ProfileForPublish,
  vehicles: VehicleForPublish[],
  email: string,
  cities: string[],
) {
  const state = await getShared();
  const existing = state.carriers.find((c) => c.ownerUserId === profile.userId);
  const id = existing ? existing.id : Math.max(1000, ...state.carriers.map((c) => c.id)) + 1;
  const first = vehicles[0];
  const seats = Math.max(...vehicles.map((v) => v.seats));
  const photos = vehicles.map((v) => v.photoUrl).filter((p): p is string => Boolean(p));
  const cleanCities = normalizeCityList(cities);
  const busClass = vehicles.some((v) => v.busClass === "double_decker")
    ? "double_decker"
    : vehicles.some((v) => v.busClass === "large")
      ? "large"
      : "medium";

  const carrier: StoredCarrier = {
    id,
    name: profile.companyName,
    model: first.model,
    kind: seats >= 40 ? "bus" : seats >= 15 ? "minibus" : "van",
    busClass,
    corporateShuttle: profile.corporateShuttle,
    seats,
    fleetSize: vehicles.length,
    experienceYears: 1,
    year: first.year,
    price: Math.min(...vehicles.map((v) => v.pricePerDay)),
    rating: 0,
    reviews: 0,
    verified: true,
    status: "active",
    subscriptionStatus: "active",
    subscriptionUntil: null,
    image: photos[0] || DEFAULT_PHOTO,
    gallery: photos.length ? photos : [DEFAULT_PHOTO],
    phone: profile.phone,
    email,
    inn: profile.inn,
    ogrn: profile.ogrn || undefined,
    licenseNumber: profile.licenseNumber,
    paymentTerms: "Безналичный расчёт (с НДС / без НДС), СБП, ЭДО, договор фрахтования",
    paymentRequisites: "",
    childrenAllowed: false,
    gaiNotificationSupport: false,
    childrenEquipment: [],
    cities: cleanCities,
    amenities: [],
    about: profile.description || `${profile.companyName} — перевозчик TransPort.`,
    demo: false,
    unavailableDates: [],
    ownerUserId: profile.userId,
  };

  state.carriers = existing
    ? state.carriers.map((c) => (c.id === id ? carrier : c))
    : [...state.carriers, carrier];
  await saveShared(state);
  return id;
}

/** Скрывает уже опубликованную компанию (например, при отклонении). */
export async function hidePublishedCarrier(userId: string) {
  const state = await getShared();
  const carrier = state.carriers.find((c) => c.ownerUserId === userId);
  if (!carrier) return;
  carrier.status = "hidden";
  await saveShared(state);
}
