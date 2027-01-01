import { asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrderMessages, carrierOrders, orderAttachments } from "@/db/schema";
import { resetMailConfigured, sendAccountMail } from "@/lib/reset-mail";
import { MAX_FILE_BYTES, MAX_FILES_PER_MESSAGE } from "@/lib/order-files-shared";

/** Allowed document types. The extension decides the MIME type; the file header must match it. */
const FILE_TYPES: Record<string, { mime: string; magic: "pdf" | "zip" | "ole" | "rtf" | "jpg" | "png" }> = {
  pdf: { mime: "application/pdf", magic: "pdf" },
  doc: { mime: "application/msword", magic: "ole" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: "zip" },
  xls: { mime: "application/vnd.ms-excel", magic: "ole" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: "zip" },
  odt: { mime: "application/vnd.oasis.opendocument.text", magic: "zip" },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", magic: "zip" },
  rtf: { mime: "application/rtf", magic: "rtf" },
  jpg: { mime: "image/jpeg", magic: "jpg" },
  jpeg: { mime: "image/jpeg", magic: "jpg" },
  png: { mime: "image/png", magic: "png" },
};
const MAGIC: Record<string, number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46],
  zip: [0x50, 0x4b, 0x03, 0x04],
  ole: [0xd0, 0xcf, 0x11, 0xe0],
  rtf: [0x7b, 0x5c, 0x72, 0x74, 0x66],
  jpg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47],
};
const MAX_FILES_PER_ORDER = 60;

export type IncomingFile = { fileName: string; mimeType: string; data: Buffer };
export class UploadError extends Error {}

function cleanName(name: string) {
  const base = name.split(/[\\/]/).pop() || "file";
  const safe = base.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, "_").trim();
  return (safe || "file").slice(-150);
}

/** Read and validate attachments from a multipart request. */
export async function readFiles(form: FormData): Promise<IncomingFile[]> {
  const files = form.getAll("files").filter((item): item is File => typeof item === "object" && item !== null && "arrayBuffer" in item && item.size > 0);
  if (files.length > MAX_FILES_PER_MESSAGE) throw new UploadError(`Можно приложить не больше ${MAX_FILES_PER_MESSAGE} файлов за раз.`);
  const result: IncomingFile[] = [];
  for (const file of files) {
    const fileName = cleanName(file.name);
    const ext = fileName.split(".").pop()?.toLowerCase() || "";
    const type = FILE_TYPES[ext];
    if (!type) throw new UploadError(`Файл «${fileName}»: допустимы PDF, Word, Excel, ODT/ODS, RTF, JPG и PNG.`);
    if (file.size > MAX_FILE_BYTES) throw new UploadError(`Файл «${fileName}» больше 10 МБ.`);
    const data = Buffer.from(await file.arrayBuffer());
    const signature = MAGIC[type.magic];
    if (!signature.every((byte, i) => data[i] === byte)) {
      throw new UploadError(`Файл «${fileName}» повреждён или его содержимое не соответствует расширению.`);
    }
    result.push({ fileName, mimeType: type.mime, data });
  }
  return result;
}

export async function saveFiles(orderId: number, messageId: number, role: "customer" | "carrier", files: IncomingFile[]) {
  if (!files.length) return;
  const existing = await db.select({ id: orderAttachments.id }).from(orderAttachments)
    .where(inArray(orderAttachments.orderId, [orderId]));
  if (existing.length + files.length > MAX_FILES_PER_ORDER) throw new UploadError("В этой сделке уже слишком много файлов.");
  await db.insert(orderAttachments).values(files.map((file) => ({
    orderId, messageId, uploaderRole: role, fileName: file.fileName, mimeType: file.mimeType,
    sizeBytes: file.data.length, data: file.data,
  })));
}

/** Parse either JSON or multipart (with files) request bodies into plain fields. */
export async function readOrderRequest(request: Request) {
  const type = request.headers.get("content-type") || "";
  if (type.startsWith("multipart/form-data")) {
    if (Number(request.headers.get("content-length") || 0) > MAX_FILES_PER_MESSAGE * MAX_FILE_BYTES + 200_000) {
      throw new UploadError("Слишком большой объём файлов. Отправьте их несколькими сообщениями.");
    }
    const form = await request.formData();
    const fields: Record<string, unknown> = {};
    for (const [key, value] of form.entries()) if (typeof value === "string") fields[key] = value;
    return { fields, files: await readFiles(form) };
  }
  const parsed: unknown = await request.json();
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new UploadError("Некорректные данные.");
  return { fields: parsed as Record<string, unknown>, files: [] as IncomingFile[] };
}

type OrderRow = typeof carrierOrders.$inferSelect;

/** Attach messages and file metadata (never file contents) to orders. */
export async function withConversation(orders: OrderRow[]) {
  const ids = orders.map((o) => o.id);
  const [messages, files] = ids.length ? await Promise.all([
    db.select().from(carrierOrderMessages).where(inArray(carrierOrderMessages.orderId, ids)).orderBy(asc(carrierOrderMessages.createdAt)),
    db.select({ id: orderAttachments.id, orderId: orderAttachments.orderId, messageId: orderAttachments.messageId,
      uploaderRole: orderAttachments.uploaderRole, fileName: orderAttachments.fileName,
      mimeType: orderAttachments.mimeType, sizeBytes: orderAttachments.sizeBytes, createdAt: orderAttachments.createdAt })
      .from(orderAttachments).where(inArray(orderAttachments.orderId, ids)).orderBy(asc(orderAttachments.createdAt)),
  ]) : [[], []];
  return orders.map((o) => ({
    ...o,
    customerReportedPaidAt: o.customerReportedPaidAt?.toISOString() ?? null,
    carrierCompletedAt: o.carrierCompletedAt?.toISOString() ?? null,
    completedAt: o.completedAt?.toISOString() ?? null,
    customerIssueAt: o.customerIssueAt?.toISOString() ?? null,
    tripDayReached: tripDayReached(o.tripDate),
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    messages: messages.filter((m) => m.orderId === o.id).map((m) => ({
      ...m,
      createdAt: m.createdAt.toISOString(),
      attachments: files.filter((f) => f.messageId === m.id).map((f) => ({
        id: f.id, fileName: f.fileName, mimeType: f.mimeType, sizeBytes: f.sizeBytes,
        url: `/api/orders/files/${f.id}`,
      })),
    })),
  }));
}

/** Today in Moscow as YYYY-MM-DD: trips are scheduled in local Russian time. */
export function todayMoscow() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
/** The trip can be confirmed from its scheduled day onwards (or when the date is not a valid YYYY-MM-DD). */
export function tripDayReached(tripDate: string) {
  return !/^\d{4}-\d{2}-\d{2}$/.test(tripDate) || tripDate <= todayMoscow();
}
export const ACTIVE_DEAL = ["approved", "paid"] as const;
export const reviewLink = (carrierId: number) => `${siteUrl()}/?carrier=${carrierId}&tab=reviews`;

export const dealNumber = (id: number) => `TP-${String(id).padStart(4, "0")}`;
const siteUrl = () => (process.env.APP_URL || "https://transportforpassengers.ru").replace(/\/$/, "");

/** Best-effort email notification; a mail outage must never break the deal chat. */
export async function notify(email: string | null | undefined, subject: string, lines: string[]) {
  if (!email || !resetMailConfigured()) return;
  try {
    await sendAccountMail(email, subject, [...lines, "", "Команда TransPort"].join("\n"));
  } catch {
    console.error("[deal-chat] SMTP delivery failed for a deal notification.");
  }
}
export const customerDealsLink = () => `${siteUrl()}/account/customer#messages`;
export const carrierDealsLink = () => `${siteUrl()}/account/carrier`;
