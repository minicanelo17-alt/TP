import { ownerLoggedIn } from "@/lib/owner-auth";
import { ownerDealsReport, STAGE_LABEL } from "@/lib/owner-deals";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formulas and escape quotes.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function GET(request: Request) {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    const report = await ownerDealsReport();
    if (new URL(request.url).searchParams.get("format") === "csv") {
      const header = ["№ сделки", "Этап", "Перевозчик", "Заказчик", "Email", "Телефон", "Организация", "Откуда", "Куда", "Дата поездки", "Время", "Пассажиров",
        "Сумма, ₽", "Причина / проблема", "Оценка", "Создана", "Оплата заявлена", "Рейс выполнен (перевозчик)", "Поездка подтверждена", "Нужна проверка"];
      const rows = report.deals.map((d) => [`TP-${String(d.id).padStart(4, "0")}`, STAGE_LABEL[d.stage], d.carrierName, d.customerName, d.customerEmail, d.phone,
        d.organization, d.origin, d.destination, d.tripDate, d.tripTime, d.passengers, d.amount, d.reason, d.rating, d.createdAt, d.paymentReportedAt,
        d.carrierCompletedAt, d.completedAt, d.overdue ? "да" : ""]);
      const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n");
      return new Response(csv, { headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="transport-deals-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      } });
    }
    return json(report);
  } catch {
    return json({ error: "Не удалось загрузить сделки." }, 500);
  }
}
