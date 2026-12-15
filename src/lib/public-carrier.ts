import type { Carrier } from "@/lib/types";

/** Поля, которые безопасно отдавать анонимному посетителю.
 *  Телефон, почта, ИНН, номер лицензии и даты недоступности сюда не входят. */
export type PublicCarrier = Pick<
    Carrier,
    | "id"
    | "company"
    | "kind"
    | "model"
    | "seats"
    | "fleetSize"
    | "experienceYears"
    | "price"
    | "cities"
    | "year"
    | "image_url"
    | "busClass"
    | "corporateShuttle"
    | "childrenAllowed"
    | "verified"
    | "demo"
    | "rating"
    | "reviews"
>;

export function toPublicCarrier(c: Carrier): PublicCarrier {
    return {
        id: c.id,
        company: c.company,
        kind: c.kind,
        model: c.model,
        seats: c.seats,
        fleetSize: c.fleetSize,
        experienceYears: c.experienceYears,
        price: c.price,
        cities: c.cities,
        year: c.year,
        image_url: c.image_url,
        busClass: c.busClass,
        corporateShuttle: c.corporateShuttle,
        childrenAllowed: c.childrenAllowed,
        verified: c.verified,
        demo: c.demo,
        rating: c.rating,
        reviews: c.reviews,
    };
}