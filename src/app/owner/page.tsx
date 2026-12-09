import type { Metadata } from "next";
import OwnerDashboard from "./owner-dashboard";
import "./owner.css";
import "./real-analytics.css";
import "./owner-deals.css";

export const metadata: Metadata = {
  title: "Кабинет владельца — TransPort",
  robots: { index: false, follow: false },
};

export default function OwnerPage() {
  return <OwnerDashboard />;
}
