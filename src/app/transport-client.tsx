"use client";
import App from "@/App";
import type { PublicCarrier } from "@/lib/public-carrier";

export default function TransportClient({
  catalog,
  available,
}: {
  catalog: PublicCarrier[];
  available: PublicCarrier[];
}) {
  return <App catalog={catalog} available={available} />;
}
