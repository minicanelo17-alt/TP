import type { Metadata } from "next";
import CarrierOnboarding from "./carrier-onboarding";
import "../account.css";
import "./onboarding.css";
import "./carrier-analytics.css";

export const metadata: Metadata = {
  title: "Размещение перевозчика — TransPort",
  description: "Оплата подписки и заполнение анкеты перевозчика TransPort.",
};

export default function CarrierPage() {
  return <CarrierOnboarding />;
}
