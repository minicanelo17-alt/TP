import { sql } from "drizzle-orm";
import { db } from "@/db";
import TransportClient from "./transport-client";
import { getCatalog } from "@/lib/catalog-store";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const requestedView = (await searchParams).view;
  if (requestedView === "carrier") {
    const current = await getCurrentUser();
    redirect(current?.role === "carrier" ? "/account/carrier" : "/account?role=carrier");
  }
  if (requestedView === "orders" || requestedView === "favorites" || requestedView === "security") {
    const current=await getCurrentUser();
    if(current?.role==="customer"&&requestedView!=="security")redirect("/account/customer#"+requestedView);
    if (!current) redirect(`/account?mode=login&next=${encodeURIComponent(`/?view=${requestedView}`)}`);
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required at runtime");
  await db.execute(sql`select 1`);
  const catalog = await getCatalog();
  return <TransportClient catalog={catalog} available={catalog} />;
}
