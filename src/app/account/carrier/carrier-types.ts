export type CarrierVehicleItem = {
  id: string;
  kind: "bus" | "minibus" | "van";
  model: string;
  busClass: "medium" | "large" | "double_decker";
  seats: number;
  year: number;
  pricePerDay: number;
  photoUrl: string | null;
  photos: string[];
};

export type CarrierProfileItem = {
  companyName: string;
  inn: string;
  ogrn: string | null;
  licenseNumber: string;
  phone: string;
  contactName: string | null;
  contactEmail: string | null;
  website: string | null;
  experienceYears: number;
  paymentTerms: string | null;
  directPaymentUrl: string | null;
  paymentRequisites: string | null;
  description: string | null;
  cities: string[];
  amenities: string[];
  childrenAllowed: boolean;
  gaiNotificationSupport: boolean;
  childrenEquipment: string[];
  unavailableDates: string[];
  notifyTenders?: boolean;
  corporateShuttle: boolean;
  status: "draft" | "pending_review" | "approved" | "rejected";
};

export type CarrierPaymentItem = {
  id: string;
  status: "pending" | "succeeded" | "canceled";
  source: "paid" | "promo" | "grant";
  periodMonths: number;
  amountRub: number;
  paidAt: string | null;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
  createdAt: string;
};

export type OnboardingData = {
  paid: boolean;
  accessType: "paid" | "promo" | "grant" | null;
  plan: import("@/lib/plans").PlanId | null;
  planPrices: Record<import("@/lib/plans").PlanId, number>;
  trust: import("@/lib/plans").CarrierTrust | null;
  accessMonths: number | null;
  promo: {
    enabled: boolean;
    limit: number;
    months: number;
    claimed: number;
    remaining: number;
    available: boolean;
  };
  paymentStatus: string;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
  configured: boolean;
  priceRub: number;
  price: string;
  profile: CarrierProfileItem | null;
  vehicles: CarrierVehicleItem[];
  payments: CarrierPaymentItem[];
  counts: {
    orders: number;
    tenders: number;
  };
};

export type CarrierOrderMessage = {
  id: number;
  orderId: number;
  senderRole: "customer" | "carrier" | "system";
  senderName: string;
  body: string;
  offerAmount: number | null;
  offerPaymentUrl: string | null;
  offerRequisites: string | null;
  createdAt: string;
  attachments: { id: string; fileName: string; mimeType: string; sizeBytes: number; url: string }[];
};

export type CarrierOrderItem = {
  id: number;
  carrierId: number;
  carrierName: string;
  origin: string;
  destination: string;
  tripDate: string;
  tripTime: string;
  passengers: number;
  contactName: string;
  phone: string;
  email: string;
  organization: string;
  notes: string;
  isChildrenTrip: boolean;
  status: "pending" | "approved" | "paid" | "completed" | "cancelled" | "declined";
  amount: number;
  customerReportedPaidAt: string | null;
  carrierCompletedAt: string | null;
  completedAt: string | null;
  customerIssueAt: string | null;
  tripDayReached: boolean;
  createdAt: string;
  updatedAt: string;
  messages: CarrierOrderMessage[];
};

export type TenderItem = {
  privateTender: boolean;
  id: number;
  origin: string;
  destination: string;
  tripDate: string;
  tripTime: string;
  passengers: number;
  isChildrenTrip: boolean;
  targetBudget: number | null;
  contactName: string;
  phone: string;
  email: string;
  organization: string;
  notes: string;
  status: string;
  createdAt: string;
  offersCount: number;
  myOffer: null | {
    id: number;
    price: number;
    vehicleProposed: string;
    comment: string;
    status: string;
    createdAt: string;
  };
};

/**
 * Сжимает выбранную фотографию на canvas (до 1200px, JPEG) и автоматически очищает EXIF-метаданные.
 */
export async function compressImageFile(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
    throw new Error("Поддерживаются только изображения JPG, PNG или WebP.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Размер исходного файла не должен превышать 5 МБ.");
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Не удалось прочитать изображение."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Файл не является корректным изображением."));
    el.src = dataUrl;
  });

  const maxSide = 1200;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxSide || height > maxSide) {
    const ratio = Math.min(maxSide / width, maxSide / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Не удалось обработать изображение.");
  ctx.fillStyle = "#0b1f16";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.82);
}
