/** Card activity types (client-safe list, mirrored by the carrier_events.type column). */
export const CARRIER_EVENT_TYPES = ["impression", "view", "phone", "whatsapp", "website", "booking_start", "favorite"] as const;
export type CarrierEventType = (typeof CARRIER_EVENT_TYPES)[number];
