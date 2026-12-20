"use client";

import App from "@/App";
import type { Carrier } from "@/lib/types";

export default function TransportClient({ catalog, available }: { catalog: Carrier[]; available: Carrier[] }) {
  return <App catalog={catalog} available={available} />;
}
