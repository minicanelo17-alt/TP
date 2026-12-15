import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import TransportClient from "./transport-client";
import SeoBlock from "@/components/SeoBlock";
import { getPublicCatalog } from "@/lib/catalog-store";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const pageTitle =
  "Заказ автобусов и микроавтобусов с водителем в Санкт-Петербурге и Москве | TransPort";
const pageDescription =
  "TransPort — заказ автобусов и микроавтобусов с водителем в Санкт-Петербурге и Москве. Проверенные перевозчики, корпоративные и детские перевозки, без комиссии для заказчиков.";

export const metadata: Metadata = {
  title: pageTitle,
  description: pageDescription,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "TransPort (TP)",
    locale: "ru_RU",
    url: "/",
    title: pageTitle,
    description: pageDescription,
    images: [
      {
        url: "/images/city-backdrop.jpg",
        width: 2400,
        height: 1400,
        alt: "Ночная панорама города — TransPort",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: pageTitle,
    description: pageDescription,
    images: ["/images/city-backdrop.jpg"],
  },
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const requestedView = (await searchParams).view;

  if (requestedView === "carrier") {
    const current = await getCurrentUser();
    redirect(current?.role === "carrier" ? "/account/carrier" : "/account?role=carrier");
  }

  if (requestedView === "orders" || requestedView === "favorites" || requestedView === "security") {
    if (!(await getCurrentUser())) {
      redirect(`/account?mode=login&next=${encodeURIComponent(`/?view=${requestedView}`)}`);
    }
  }

  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required at runtime");
  await db.execute(sql`select 1`);

  const catalog = await getPublicCatalog();
  const realCarriers = catalog.filter((c) => !c.demo);

  return (
    <>
      <TransportClient catalog={catalog} available={catalog} />
      <SeoBlock carriers={realCarriers} />
    </>
  );
}
