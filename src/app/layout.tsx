import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
import "./globals.css";
import PresenceTracker from "@/components/PresenceTracker";

// Номер счётчика Яндекс Метрики. Пока 0, скрипт не подключается.
const YM_ID = 0;

const siteTitle = "TransPort (TP) — агрегатор заказных перевозок";
const siteDescription =
  "TransPort — база проверенных заказных перевозчиков по России. Подбор автобусов и микроавтобусов по точному адресу, детские перевозки по ПП РФ № 1527, 0% комиссии для пассажиров.";

export const metadata: Metadata = {
  metadataBase: new URL("https://transportforpassengers.ru"),
  title: siteTitle,
  description: siteDescription,
  icons: { icon: "/favicon.svg", apple: "/favicon.svg" },
  openGraph: {
    type: "website",
    siteName: "TransPort (TP)",
    locale: "ru_RU",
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
      <body>
        <PresenceTracker />
        {children}
        {YM_ID ? (
          <>
            <Script id="yandex-metrika" strategy="afterInteractive">
{`
(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
m[i].l=1*new Date();
for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})
(window, document, "script", "https://mc.yandex.ru/metrika/tag.js", "ym");
ym(${YM_ID}, "init", {clickmap:true, trackLinks:true, accurateTrackBounce:true, webvisor:true});
`}
            </Script>
            <noscript>
              <div>
                <img
                  src={`https://mc.yandex.ru/watch/${YM_ID}`}
                  style={{ position: "absolute", left: "-9999px" }}
                  alt=""
                />
              </div>
            </noscript>
          </>
        ) : null}
      </body>
    </html>
  );
}
