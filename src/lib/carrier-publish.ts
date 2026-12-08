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
  contactName?: string | null;
  contactEmail?: string | null;
  website?: string | null;
  experienceYears?: number;
  paymentTerms?: string | null;
  directPaymentUrl?: string | null;
  paymentRequisites?: string | null;
  description: string | null;
  amenities?: string[];
  childrenAllowed?: boolean;
  gaiNotificationSupport?: boolean;
  childrenEquipment?: string[];
  unavailableDates?: string[];
  corporateShuttle: boolean;
};

export type VehicleForPublish = {
  kind?: string;
  model: string;
  busClass: string;
  seats: number;
  year: number;
  pricePerDay: number;
  photoUrl: string | null;
  photos?: string[];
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
  const rawPhotos = vehicles.flatMap((v) => {
    const list = Array.isArray(v.photos) ? v.photos : [];
    return [...list, ...(v.photoUrl ? [v.photoUrl] : [])];
  }).filter((p): p is string => typeof p === "string" && Boolean(p.trim()));
  const photos = [...new Set(rawPhotos)].slice(0, 12);
  const cleanCities = normalizeCityList(cities);
  const busClass = vehicles.some((v) => v.busClass === "double_decker")
    ? "double_decker"
    : vehicles.some((v) => v.busClass === "large")
      ? "large"
      : "medium";
  const kind = first.kind && ["bus", "minibus", "van"].includes(first.kind)
    ? first.kind
    : seats >= 40
      ? "bus"
      : seats >= 15
        ? "minibus"
        : "van";

  const carrier: StoredCarrier = {
    id,
    name: profile.companyName,
    model: vehicles.length > 1 ? `${first.model} (+ ещё ${vehicles.length - 1})` : first.model,
    kind,
    busClass: kind === "bus" ? busClass : null,
    corporateShuttle: profile.corporateShuttle,
    seats,
    fleetSize: vehicles.length,
    experienceYears: Math.max(0, Number(profile.experienceYears ?? 1)),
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
    email: profile.contactEmail || email,
    website: profile.website || undefined,
    inn: profile.inn,
    ogrn: profile.ogrn || undefined,
    licenseNumber: profile.licenseNumber,
    paymentTerms: profile.paymentTerms || "Безналичный расчёт (с НДС / без НДС), СБП, ЭДО, договор фрахтования",
    directPaymentUrl: profile.directPaymentUrl || undefined,
    paymentRequisites: profile.paymentRequisites || "",
    childrenAllowed: Boolean(profile.childrenAllowed),
    gaiNotificationSupport: Boolean(profile.childrenAllowed && profile.gaiNotificationSupport),
    childrenEquipment: Array.isArray(profile.childrenEquipment) ? profile.childrenEquipment : [],
    cities: cleanCities,
    amenities: Array.isArray(profile.amenities) ? profile.amenities : [],
    about: profile.description || `${profile.companyName} — перевозчик TransPort.`,
    demo: false,
    unavailableDates: Array.isArray(profile.unavailableDates) ? profile.unavailableDates : [],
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
