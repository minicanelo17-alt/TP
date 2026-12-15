import { useEffect, useState } from "react";
import Marketplace from "@/components/Marketplace";
import { mockGet, publicAds, heroTagline } from "@/lib/mock-server";
import type { Workspace } from "@/lib/types";
import type { PublicCarrier } from "@/lib/public-carrier";

export default function App({
  catalog,
  available,
}: {
  catalog: PublicCarrier[];
  available: PublicCarrier[];
}) {
  const [carrierDemo, setCarrierDemo] = useState<Workspace | null>(null);

  useEffect(() => {
    if (window.location.hash.startsWith("#tp-owner")) {
      window.location.replace("/owner");
      return;
    }
    mockGet("state", {}, "carrier").then((state) => setCarrierDemo(state as Workspace));
  }, []);

  if (!carrierDemo) return <div style={{ minHeight: "100vh", background: "#0B1F16" }} />;

  return (
    <Marketplace
      catalog={catalog}
      available={available}
      initialAds={publicAds()}
      initialHeroTagline={heroTagline()}
      sandboxCarrierWorkspace={carrierDemo}
    />
  );
}
