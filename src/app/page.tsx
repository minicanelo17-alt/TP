import { sql } from "drizzle-orm";
import { db } from "@/db";
import TransportClient from "./transport-client";
import { getCatalog } from "@/lib/catalog-store";
import { INITIAL_TRIP } from "@/lib/types";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const requestedView = (await searchParams).view;
  if (requestedView === "carrier") redirect("/account?role=carrier");
  if (requestedView === "orders" || requestedView === "favorites" || requestedView === "security") {
    if (!await getCurrentUser()) redirect(`/account?mode=login&next=${encodeURIComponent(`/?view=${requestedView}`)}`);
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required at runtime");
  await db.execute(sql`select 1`);
  const [catalog, available] = await Promise.all([getCatalog(), getCatalog(INITIAL_TRIP)]);
  return <TransportClient catalog={catalog} available={available} />;
}
