import type { Carrier } from "@/lib/types";

/** Что можно показывать анонимному посетителю.
 *  Телефон, почта, ИНН, ОГРН, лицензия, реквизиты, статус подписки
 *  и даты недоступности сюда не входят. */
export type PublicCarrier = Pick<
  Carrier,
  | "id"
  | "name"
  | "model"
  | "kind"
  | "busClass"
  | "corporateShuttle"
  | "seats"
  | "fleetSize"
  | "experienceYears"
  | "year"
  | "price"
  | "rating"
  | "reviews"
  | "verified"
  | "image"
  | "gallery"
  | "childrenAllowed"
  | "gaiNotificationSupport"
  | "childrenEquipment"
  | "cities"
  | "amenities"
  | "about"
  | "demo"
>;

/** Явное перечисление полей: лишнее из Carrier не попадёт в ответ. */
export function toPublicCarrier(c: Carrier): PublicCarrier {
  return {
    id: c.id,
    name: c.name,
    model: c.model,
    kind: c.kind,
    busClass: c.busClass,
    corporateShuttle: c.corporateShuttle,
    seats: c.seats,
    fleetSize: c.fleetSize,
    experienceYears: c.experienceYears,
    year: c.year,
    price: c.price,
    rating: c.rating,
    reviews: c.reviews,
    verified: c.verified,
    image: c.image,
    gallery: c.gallery,
    childrenAllowed: c.childrenAllowed,
    gaiNotificationSupport: c.gaiNotificationSupport,
    childrenEquipment: c.childrenEquipment,
    cities: c.cities,
    amenities: c.amenities,
    about: c.about,
    demo: c.demo,
  };
}
