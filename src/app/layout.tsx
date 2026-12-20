import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import PresenceTracker from "@/components/PresenceTracker";

const siteTitle = "TransPort (TP) — агрегатор заказных перевозок";
const siteDescription =
  "TransPort — база проверенных заказных перевозчиков по России. Подбор автобусов и микроавтобусов по точному адресу, детские перевозки по ПП РФ № 1527, 0% комиссии для пассажиров.";

export const metadata: Metadata = {
  metadataBase: new URL("https://transportforpassengers.ru"),
  title: siteTitle,
  description: siteDescription,
  alternates: { canonical: "/" },
  icons: { icon: "/favicon.svg", apple: "/favicon.svg" },
  openGraph: {
    type: "website",
    siteName: "TransPort (TP)",
    locale: "ru_RU",
    url: "/",
    title: siteTitle,
    description:
      "Проверенные автобусные парки по России: междугородние, корпоративные и детские перевозки. Подбор по машинам, цене и оснащению. 0% комиссии для заказчиков.",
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
    title: siteTitle,
    description:
      "Подбор проверенных автобусных парков по России. Заявка в 2 поля, чат сделки, оплата напрямую перевозчику.",
    images: ["/images/city-backdrop.jpg"],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0B1F16",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body><PresenceTracker />{children}</body>
    </html>
  );
}
