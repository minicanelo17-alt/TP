/**
 * Legal details of the site operator, shown in the privacy policy and the site footer.
 * Name and INN are fixed; optional fields can be set in the server environment (Amvera → Переменные):
 *   LEGAL_OGRNIP  — 15-digit registration number, if the operator is a sole proprietor (ИП);
 *   LEGAL_EMAIL   — public mailbox for personal-data requests and customer contacts;
 *   LEGAL_PHONE   — public contact phone.
 */
export function legalOperator() {
  const ogrnip = (process.env.LEGAL_OGRNIP || "").replace(/\D/g, "");
  const email = (process.env.LEGAL_EMAIL || "").trim();
  const phone = (process.env.LEGAL_PHONE || "").trim();
  const fullName = "Сорочинский Никита Владимирович";
  const hasOgrnip = /^\d{15}$/.test(ogrnip);
  return {
    fullName,
    title: hasOgrnip ? `ИП ${fullName}` : fullName,
    shortName: hasOgrnip ? "ИП Сорочинский Н. В." : "Сорочинский Н. В.",
    inn: "760216536627",
    ogrnip: hasOgrnip ? ogrnip : null,
    email: /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? email : null,
    phone: /^[+\d][\d\s()-]{6,24}$/.test(phone) ? phone : null,
    site: "transportforpassengers.ru",
  };
}
