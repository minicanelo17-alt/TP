import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, FileSignature } from "lucide-react";
import { legalOperator } from "@/lib/legal";
import { getPlatformSettings } from "@/lib/carrier-billing";
import { PLANS, PLAN_IDS } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Оферта для перевозчиков — TransPort",
  description: "Публичная оферта на размещение информации о перевозчике на платформе TransPort: цена, порядок оплаты и возврата.",
};
export const dynamic = "force-dynamic";

const EDITION = "9 декабря 2026 г.";
const rub = (kopecks: number) => `${new Intl.NumberFormat("ru-RU").format(Math.round(kopecks / 100))} ₽`;

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return <section><h2 className="mb-2 text-lg font-bold text-white">{n}. {title}</h2><div className="space-y-2">{children}</div></section>;
}

export default async function OfferPage() {
  const op = legalOperator();
  const settings = await getPlatformSettings().catch(() => null);
  const price = settings ? rub(settings.subscriptionPriceKopecks) : "указана в личном кабинете перевозчика";
  return (
    <div className="min-h-screen bg-[#0b1f16] px-5 py-8 font-[Manrope,Arial,sans-serif] text-[#f7faf8] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-10 flex items-center justify-between border-b border-[#345342] pb-6">
          <Link href="/" className="flex items-center gap-3 text-xl font-extrabold tracking-tight"><Image src="/tp-mark.svg" alt="" width={36} height={36} unoptimized />TransPort<span className="text-[#a6ff6b]">.</span></Link>
          <Link href="/" className="flex items-center gap-2 text-sm text-[#bdd5c3] hover:text-[#a6ff6b]"><ArrowLeft size={16} /> На сайт</Link>
        </header>

        <div className="mb-8">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-[#a6ff6b]"><FileSignature size={17} /> Для перевозчиков</div>
          <h1 className="break-words text-[26px] font-extrabold tracking-tight sm:text-5xl">Публичная оферта на размещение перевозчика</h1>
          <p className="mt-4 text-sm text-[#a7c0ae]">Редакция от {EDITION}. Сайт {op.site}.</p>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          {PLAN_IDS.map((id) => {
            const kopecks = !settings ? null : id === "premium" ? settings.premiumPriceKopecks : id === "business" ? settings.businessPriceKopecks : settings.subscriptionPriceKopecks;
            return (
              <div key={id} className={`rounded-2xl border p-5 ${id === "premium" ? "border-[#f2b54488] bg-[#f2b54412]" : id === "business" ? "border-[#a6ff6b88] bg-[#a6ff6b10]" : "border-[#345743] bg-[#102a1e]"}`}>
                <div className="text-xs font-bold uppercase tracking-[.12em] text-[#a6ff6b]">Тариф «{PLANS[id].name}»</div>
                <p className="mt-1 text-2xl font-extrabold text-white">{kopecks !== null ? rub(kopecks) : "—"}<span className="text-sm font-semibold text-[#bdd5c3]"> / месяц</span></p>
                <ul className="mt-2 space-y-1 text-xs leading-5 text-[#cbded0]">{PLANS[id].features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
              </div>
            );
          })}
        </div>
        <div className="mb-7 grid gap-4 rounded-2xl border border-[#a6ff6b66] bg-[#a6ff6b10] p-6 sm:grid-cols-2">
          <div><div className="text-xs font-bold uppercase tracking-[.12em] text-[#a6ff6b]">Условия</div>
            <p className="mt-1 text-sm leading-6 text-[#dcf2d4]">Цена за одну компанию перевозчика в месяц, НДС не облагается. Комиссия с перевозок не взимается.{settings?.promoEnabled ? ` Акция: первые ${settings.promoLimit} компаний получают ${settings.promoMonths} мес. на тарифе «Бизнес» бесплатно.` : ""}</p></div>
          <div className="text-sm leading-6 text-[#dcf2d4]"><div className="text-xs font-bold uppercase tracking-[.12em] text-[#a6ff6b]">Исполнитель</div>
            <p className="font-bold text-white">{op.title}</p><p>ИНН {op.inn}{op.ogrnip ? ` · ОГРНИП ${op.ogrnip}` : ""}</p>
            {op.email && <p>Email: <a className="text-[#a6ff6b] underline" href={`mailto:${op.email}`}>{op.email}</a></p>}
            {op.phone && <p>Телефон: <a className="text-[#a6ff6b] underline" href={`tel:${op.phone.replace(/[^\d+]/g, "")}`}>{op.phone}</a></p>}
            <p>Обращения: форма «Помощь и поддержка» на сайте</p></div>
        </div>

        <article className="space-y-6 rounded-2xl border border-[#345743] bg-[#102a1e] p-6 text-sm leading-7 text-[#cbded0] sm:p-9">
          <Section n={1} title="Общие положения">
            <p>Настоящий документ является публичной офертой {op.title} (ИНН {op.inn}, далее — Исполнитель) в адрес перевозчиков — юридических лиц и индивидуальных предпринимателей (далее — Заказчик) на заключение договора возмездного оказания услуг на изложенных условиях (ст. 435, 437 ГК РФ).</p>
            <p>Акцептом оферты является оплата услуги или оформление бесплатного периода по акции в личном кабинете перевозчика на сайте. С момента акцепта договор считается заключённым.</p>
          </Section>
          <Section n={2} title="Предмет договора">
            <p>Исполнитель оказывает услугу размещения информации о Заказчике на платформе TransPort: публикация карточки компании, транспорта, фотографий, городов работы и контактов в каталоге; доступ к входящим заявкам заказчиков, чату сделки с обменом документами, бирже заказов и отзывам.</p>
            <p>Исполнитель не является стороной договоров перевозки между Заказчиком и пассажирами (их заказчиками), не принимает оплату за перевозку и не отвечает за её исполнение. Оплата перевозки производится напрямую Заказчику, комиссия с перевозок не взимается.</p>
          </Section>
          <Section n={3} title="Стоимость и порядок оплаты">
            <p>Стоимость услуги зависит от выбранного тарифа («Старт» — {price}, «Бизнес» и «Премиум» — по ценам, указанным выше) за один календарный месяц размещения одной компании. Тарифы различаются положением карточки в результатах поиска, отметкой в каталоге, глубиной аналитики и уведомлениями о новых заявках биржи. Актуальные цены указаны на этой странице и в личном кабинете перед оплатой; изменение цен не затрагивает уже оплаченные периоды. Переход на более высокий тариф оформляется новой оплатой и действует с момента подтверждения платежа.</p>
            <p>Оплата производится банковской картой, через СБП или другими способами, доступными на платёжной странице сервиса ЮKassa (ООО НКО «ЮMoney»). Данные карты вводятся на стороне ЮKassa и Исполнителю не передаются. Услуга считается оплаченной после подтверждения платежа ЮKassa.</p>
            {settings?.promoEnabled && <p>Акция: первым {settings.promoLimit} компаниям (по уникальному ИНН) предоставляется {settings.promoMonths} мес. размещения на тарифе «Бизнес» бесплатно, один раз на один ИНН.</p>}
          </Section>
          <Section n={4} title="Срок оказания услуги">
            <p>После оплаты Заказчик заполняет анкету компании и отправляет её на проверку. Исполнитель проверяет сведения (ИНН, лицензию, фотографии транспорта) в разумный срок, как правило до 3 рабочих дней. Оплаченный период начинается с момента публикации карточки в каталоге и длится один календарный месяц.</p>
            <p>Исполнитель вправе отказать в публикации при недостоверных сведениях, отсутствии лицензии или нарушении законодательства; в этом случае оплата возвращается полностью.</p>
          </Section>
          <Section n={5} title="Возврат денежных средств">
            <p>До публикации карточки Заказчик вправе отказаться от услуги и получить полный возврат. После публикации возврат производится пропорционально неиспользованным дням оплаченного периода по заявлению Заказчика (ст. 782 ГК РФ). Заявление направляется через форму «Помощь и поддержка»{op.email ? ` или на ${op.email}` : ""} с указанием email аккаунта; возврат выполняется на тот же способ оплаты в течение 10 рабочих дней.</p>
          </Section>
          <Section n={6} title="Права и обязанности сторон">
            <p>Заказчик обязуется указывать достоверные сведения, иметь действующую лицензию на перевозки и разрешения, необходимые для заявленных видов перевозок (в том числе детей), и отвечать за содержание размещённой информации и переписки с заказчиками.</p>
            <p>Исполнитель обязуется обеспечивать работу платформы, хранить данные с соблюдением требований законодательства о персональных данных и своевременно рассматривать обращения. Исполнитель вправе временно приостановить размещение при жалобах на недостоверность сведений до их проверки.</p>
          </Section>
          <Section n={7} title="Ответственность и споры">
            <p>Ответственность Исполнителя ограничивается стоимостью оплаченного периода. Споры решаются переговорами, срок ответа на претензию — 10 рабочих дней; при недостижении согласия — в суде по месту нахождения Исполнителя.</p>
          </Section>
          <Section n={8} title="Персональные данные">
            <p>Обработка персональных данных ведётся в соответствии с <Link href="/privacy" className="text-[#a6ff6b] underline">Политикой конфиденциальности</Link> и <Link href="/consent" className="text-[#a6ff6b] underline">согласием на обработку персональных данных</Link>.</p>
          </Section>
        </article>
        <p className="mt-8 text-center text-xs text-[#87a38d]">© 2026 TransPort · {op.title} · ИНН {op.inn}</p>
      </div>
    </div>
  );
}
