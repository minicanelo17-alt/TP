import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, FileCheck2 } from "lucide-react";
import { legalOperator } from "@/lib/legal";
import { CONSENT_VERSION } from "@/lib/consent-shared";

export const metadata: Metadata = {
  title: "Согласие на обработку персональных данных — TransPort",
  description: "Текст согласия пользователя TransPort на обработку персональных данных.",
};
export const dynamic = "force-dynamic";

const editionText = new Date(`${CONSENT_VERSION}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

export default function ConsentPage() {
  const op = legalOperator();
  return (
    <div className="min-h-screen bg-[#0b1f16] px-5 py-8 font-[Manrope,Arial,sans-serif] text-[#f7faf8] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-10 flex items-center justify-between border-b border-[#345342] pb-6">
          <Link href="/" className="flex items-center gap-3 text-xl font-extrabold tracking-tight"><Image src="/tp-mark.svg" alt="" width={36} height={36} unoptimized />TransPort<span className="text-[#a6ff6b]">.</span></Link>
          <Link href="/" className="flex items-center gap-2 text-sm text-[#bdd5c3] hover:text-[#a6ff6b]"><ArrowLeft size={16} /> На сайт</Link>
        </header>

        <div className="mb-9">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-[#a6ff6b]"><FileCheck2 size={17} /> Документ</div>
          <h1 className="break-words text-[26px] font-extrabold tracking-tight sm:text-5xl">Согласие на обработку персональных данных</h1>
          <p className="mt-4 text-sm text-[#a7c0ae]">Редакция от {editionText}. Согласие даётся отметкой в отдельном поле формы на сайте {op.site}.</p>
        </div>

        <article className="space-y-5 rounded-2xl border border-[#345743] bg-[#102a1e] p-6 text-sm leading-7 text-[#cbded0] sm:p-9">
          <p>
            Я, действуя свободно, своей волей и в своём интересе, в соответствии со ст. 9 Федерального закона от 27.07.2006 № 152-ФЗ
            «О персональных данных», даю согласие оператору — <b className="text-white">{op.title}, ИНН {op.inn}{op.ogrnip ? `, ОГРНИП ${op.ogrnip}` : ""}</b> (далее — Оператор),
            на обработку моих персональных данных на следующих условиях.
          </p>

          <section><h2 className="mb-2 text-lg font-bold text-white">1. Цели обработки</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>регистрация и использование аккаунта на платформе TransPort, восстановление доступа;</li>
              <li>передача моей заявки на перевозку выбранному мной перевозчику или перевозчикам биржи заказов, переписка и обмен документами по сделке;</li>
              <li>размещение сведений о компании перевозчика в каталоге (для перевозчиков);</li>
              <li>публикация моих отзывов и оценок перевозчиков;</li>
              <li>направление служебных уведомлений по email (коды доступа, ответы и счета по сделкам);</li>
              <li>рассмотрение моих обращений в поддержку.</li>
            </ul>
          </section>

          <section><h2 className="mb-2 text-lg font-bold text-white">2. Перечень персональных данных</h2>
            <p>Фамилия, имя, отчество (или имя); адрес электронной почты; номер телефона; наименование организации; для перевозчиков — ИНН, ОГРН/ОГРНИП, номер лицензии, сведения о транспорте и реквизиты для оплаты; сведения о поездке (маршрут, дата, число пассажиров, комментарий); содержание переписки, приложенных документов и отзывов; технические данные (cookie, тип браузера, время действий).</p>
          </section>

          <section><h2 className="mb-2 text-lg font-bold text-white">3. Действия с данными</h2>
            <p>Сбор, запись, систематизация, накопление, хранение, уточнение (обновление, изменение), извлечение, использование, передача (предоставление, доступ) перевозчику или заказчику — стороне моей сделки, а также лицам, обрабатывающим данные по поручению Оператора (хостинг, доставка писем, приём платежей — перечислены в Политике конфиденциальности), блокирование, удаление, уничтожение. Обработка ведётся с использованием средств автоматизации и без них. Трансграничная передача не осуществляется.</p>
          </section>

          <section><h2 className="mb-2 text-lg font-bold text-white">4. Срок действия и отзыв</h2>
            <p>Согласие действует до достижения целей обработки или до его отзыва. Я могу отозвать согласие, направив Оператору заявление{op.email ? <> на <a className="text-[#a6ff6b] underline" href={`mailto:${op.email}`}>{op.email}</a> или</> : ""} через форму «Помощь и поддержка» на сайте с указанием email аккаунта. После отзыва Оператор прекращает обработку и удаляет данные в течение 30 дней, кроме случаев, когда хранение обязательно по закону (например, сведения о платежах). Отзыв согласия не влияет на законность обработки до его получения; после отзыва пользование аккаунтом может стать невозможным.</p>
          </section>

          <section><h2 className="mb-2 text-lg font-bold text-white">5. Прочее</h2>
            <p>Я подтверждаю, что мне исполнилось 18 лет, что я ознакомлен(а) с <Link href="/privacy" className="text-[#a6ff6b] underline">Политикой конфиденциальности</Link>, а при указании данных третьих лиц (например, контактного лица организации) — что получил(а) их согласие на передачу этих данных Оператору.</p>
          </section>
        </article>

        <p className="mt-8 text-center text-xs text-[#87a38d]">© 2026 TransPort · {op.title} · ИНН {op.inn}</p>
      </div>
    </div>
  );
}
