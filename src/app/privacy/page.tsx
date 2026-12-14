import type { Metadata } from "next";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  CreditCard,
  FileText,
  Mail,
  RefreshCw,
  Scale,
  ShieldCheck,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Политика конфиденциальности и реквизиты — TransPort",
  description:
    "Обработка персональных данных, безопасность платежей через ЮKassa и юридические реквизиты платформы TransPort.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#0b1f16] px-5 py-8 font-[Manrope,Arial,sans-serif] text-[#f7faf8] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-10 flex items-center justify-between border-b border-[#345342] pb-6">
          <a
            href="/"
            className="flex items-center gap-3 text-xl font-extrabold tracking-tight"
          >
            <img src="/tp-mark.svg" alt="" className="h-9 w-9" />
            TransPort<span className="text-[#a6ff6b]">.</span>
          </a>
          <a
            href="/"
            className="flex items-center gap-2 text-sm text-[#bdd5c3] hover:text-[#a6ff6b]"
          >
            <ArrowLeft size={16} /> На сайт
          </a>
        </header>

        <div className="mb-8">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-[#a6ff6b]">
            <ShieldCheck size={17} /> Официальная информация
          </div>
          <h1 className="break-words text-[28px] font-extrabold tracking-tight sm:text-5xl">
            Политика конфиденциальности и условия оплаты
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#a7c0ae]">
            Настоящий документ определяет порядок обработки персональных данных,
            правила безопасности интернет-платежей через сервис ЮKassa и порядок
            взаимодействия с пользователями платформы TransPort.
          </p>
        </div>

        {/* Юридическая карточка оператора для подключения ЮKassa */}
        <section
          id="requisites"
          className="mb-8 rounded-2xl border border-[#a6ff6b55] bg-[#a6ff6b10] p-6 sm:p-8"
        >
          <div className="flex items-center gap-3 text-[#a6ff6b]">
            <Building2 size={24} />
            <h2 className="text-xl font-extrabold text-white">
              Реквизиты оператора и исполнителя услуг
            </h2>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#cde7d5]">
            В соответствии со ст. 9 Федерального закона № 152-ФЗ и требованиями
            платёжных систем к интернет-эквайрингу, администратором и оператором
            информационной платформы TransPort является:
          </p>

          <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
            <div className="rounded-xl border border-[#2c533c] bg-[#0c2318] p-4">
              <dt className="text-xs font-semibold uppercase tracking-wider text-[#8daea0]">
                Наименование оператора
              </dt>
              <dd className="mt-1 text-base font-bold text-white">
                Сорочинский Никита Владимирович
              </dd>
              <dd className="mt-0.5 text-xs text-[#a3c3b2]">
                Индивидуальный предприниматель / самозанятый плательщик НПД
              </dd>
            </div>

            <div className="rounded-xl border border-[#2c533c] bg-[#0c2318] p-4">
              <dt className="text-xs font-semibold uppercase tracking-wider text-[#8daea0]">
                ИНН
              </dt>
              <dd className="mt-1 text-base font-bold tracking-wider text-[#a6ff6b]">
                760216536627
              </dd>
              <dd className="mt-0.5 text-xs text-[#a3c3b2]">
                Зарегистрирован в ФНС России
              </dd>
            </div>

            <div className="rounded-xl border border-[#2c533c] bg-[#0c2318] p-4">
              <dt className="text-xs font-semibold uppercase tracking-wider text-[#8daea0]">
                Местонахождение
              </dt>
              <dd className="mt-1 text-sm font-semibold text-white">
                Российская Федерация, Ярославская область, г. Ярославль
              </dd>
            </div>

            <div className="rounded-xl border border-[#2c533c] bg-[#0c2318] p-4">
              <dt className="text-xs font-semibold uppercase tracking-wider text-[#8daea0]">
                Официальный e-mail для обращений
              </dt>
              <dd className="mt-1 text-sm font-semibold text-[#a6ff6b]">
                <a
                  href="mailto:contact@transportforpassengers.ru"
                  className="hover:underline"
                >
                  contact@transportforpassengers.ru
                </a>
              </dd>
              <dd className="mt-0.5 text-xs text-[#a3c3b2]">
                Ответ в течение 1–3 рабочих дней
              </dd>
            </div>
          </dl>
        </section>

        <article className="space-y-8 rounded-2xl border border-[#345743] bg-[#102a1e] p-6 text-sm leading-7 text-[#cbded0] sm:p-9">
          {/* 1. Общие положения */}
          <section>
            <div className="mb-2 flex items-center gap-2 text-white">
              <Scale size={18} className="text-[#a6ff6b]" />
              <h2 className="text-xl font-bold">1. Общие положения</h2>
            </div>
            <p>
              Настоящая Политика составлена в соответствии с Федеральным законом
              «О персональных данных» № 152-ФЗ от 27.07.2006 г. и действует в
              отношении всех сведений, которые платформа TransPort
              (веб-сайт <b>transportforpassengers.ru</b>) может получить о
              пользователе во время использования сервиса, личных кабинетов
              заказчика и перевозчика.
            </p>
            <p className="mt-2">
              Использование сервисов сайта означает безоговорочное согласие
              пользователя с настоящей Политикой и указанными в ней условиями
              обработки его персональных данных. В случае несогласия с этими
              условиями пользователь должен воздержаться от использования
              сервисов.
            </p>
          </section>

          {/* 2. Категории и состав данных */}
          <section>
            <div className="mb-2 flex items-center gap-2 text-white">
              <FileText size={18} className="text-[#a6ff6b]" />
              <h2 className="text-xl font-bold">2. Категории обрабатываемых данных</h2>
            </div>
            <p>Оператор обрабатывает следующие категории персональных данных:</p>
            <ul className="mt-2 list-disc pl-5 space-y-1 text-[#d8ebde]">
              <li>
                <b>Данные учётной записи заказчика:</b> имя, контактный адрес
                электронной почты (email), номер телефона, криптографический хеш
                пароля (scrypt).
              </li>
              <li>
                <b>Данные перевозчиков и представителей компаний:</b> ФИО
                представителя, название организации/ИП, ИНН, ОГРН, номер лицензии
                Ространснадзора, контактный телефон, email, перечень городов и
                характеристики транспортных средств.
              </li>
              <li>
                <b>Отзывы и оценки:</b> имя автора, оценки по четырём критериям
                (чистота, вождение, вежливость, своевременная подача) и
                комментарий заказчика.
              </li>
              <li>
                <b>Технические данные:</b> обезличенные идентификаторы cookie-сессий
                для поддержания авторизации, технический тип браузера и отметки
                времени активности для защиты от несанкционированного доступа.
              </li>
            </ul>
          </section>

          {/* 3. Оплата через ЮKassa и безопасность интернет-платежей */}
          <section id="payment-security" className="rounded-xl border border-[#2b583f] bg-[#0c2419] p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2 text-white">
              <CreditCard size={20} className="text-[#a6ff6b]" />
              <h2 className="text-xl font-bold">
                3. Оплата услуг через сервис ЮKassa и безопасность платежей
              </h2>
            </div>
            <p>
              Платные услуги платформы TransPort (включая подписку на размещение
              перевозчиков в каталоге и информационные услуги) оплачиваются
              безналичным способом через авторизованного платёжного агрегатора —{" "}
              <b>ЮKassa (ООО НКО «ЮМани»)</b>, лицензия Банка России № 3510-К.
            </p>
            <div className="mt-3 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 size={18} className="mt-1 flex-shrink-0 text-[#a6ff6b]" />
                <p>
                  <b>Принимаемые способы оплаты:</b> банковские карты платёжных
                  систем <b>МИР</b>, <b>Visa</b>, <b>Mastercard</b>, а также
                  оплата через <b>Систему быстрых платежей (СБП)</b>.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <CheckCircle2 size={18} className="mt-1 flex-shrink-0 text-[#a6ff6b]" />
                <p>
                  <b>Безопасность передачи данных:</b> безопасность платежей
                  обеспечивается с помощью современных протоколов безопасности
                  и шифрования информации <b>SSL/TLS</b>, а также стандарта
                  безопасности индустрии платёжных карт <b>PCI DSS</b>.
                  Платформа TransPort <b>не собирает, не хранит и не обрабатывает</b>{" "}
                  данные платёжных карт (номер карты, срок действия, CVC/CVV-код).
                  Вся платёжная информация вводится пользователем на защищённой
                  платёжной странице ЮKassa.
              </p>
              </div>
              <div className="flex items-start gap-3">
                <CheckCircle2 size={18} className="mt-1 flex-shrink-0 text-[#a6ff6b]" />
                <p>
                  <b>Электронные чеки:</b> в соответствии с Федеральным законом
                  № 54-ФЗ электронный кассовый чек направляется плательщику в
                  автоматическом режиме на email, указанный при совершении
                  транзакции.
                </p>
              </div>
            </div>
          </section>

          {/* 4. Порядок отмены услуг и возврата денежных средств */}
          <section id="refund-policy" className="rounded-xl border border-[#2b583f] bg-[#0c2419] p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2 text-white">
              <RefreshCw size={20} className="text-[#a6ff6b]" />
              <h2 className="text-xl font-bold">
                4. Порядок оказания услуг, отмены подписки и возврата средств
              </h2>
            </div>
            <p>
              <b>Момент оказания услуги:</b> доступ к расширенным функциям
              кабинета перевозчика и публикация анкеты предоставляются сразу после
              подтверждения успешной оплаты со стороны платёжного шлюза.
            </p>
            <p className="mt-2">
              <b>Отказ от услуги и возврат средств:</b> в случае невозможности
              оказания услуги или обоснованного отказа пользователя от подписки
              до истечения оплаченного периода, пользователь вправе подать
              заявление на возврат денежных средств.
            </p>
            <ul className="mt-2 list-disc pl-5 space-y-1 text-[#d8ebde]">
              <li>
                Заявление направляется в свободной форме на e-mail:{" "}
                <a
                  href="mailto:contact@transportforpassengers.ru"
                  className="text-[#a6ff6b] underline"
                >
                  contact@transportforpassengers.ru
                </a>{" "}
                с указанием email аккаунта, даты и суммы платежа.
              </li>
              <li>
                Срок рассмотрения заявления составляет не более <b>3 рабочих дней</b>.
              </li>
              <li>
                Возврат денежных средств осуществляется Оператором{" "}
                <b>на ту же банковскую карту</b>, с которой была произведена
                оплата.
              </li>
              <li>
                Срок зачисления денежных средств на карту плательщика составляет
                от 1 до 30 рабочих дней в зависимости от банка-эмитента карты.
              </li>
            </ul>
          </section>

          {/* 5. Цели обработки данных */}
          <section>
            <h2 className="mb-2 text-xl font-bold text-white">
              5. Цели обработки персональных данных
            </h2>
            <p>Персональные данные обрабатываются Оператором для:</p>
            <ul className="mt-2 list-disc pl-5 space-y-1">
              <li>
                Регистрации, идентификации и поддержания работы личного кабинета
                пользователя;
              </li>
              <li>
                Проверки сведений о лицензиях перевозчиков и допуска к заказным
                пассажирским перевозкам (в т.ч. детским по ПП РФ № 1527);
              </li>
              <li>
                Исполнения договоров и выставления платёжных документов;
              </li>
              <li>
                Отображения подлинных отзывов заказчиков о поездках;
              </li>
              <li>
                Направления кодов восстановления доступа и сервисных сообщений;
              </li>
              <li>
                Обеспечения информационной безопасности и предотвращения
                мошенничества.
              </li>
            </ul>
          </section>

          {/* 6. Защита и сроки хранения */}
          <section>
            <h2 className="mb-2 text-xl font-bold text-white">
              6. Хранение и защита персональных данных
            </h2>
            <p>
              Базы данных платформы размещаются в специализированном защищённом
              дата-центре на территории Российской Федерации. Пароли пользователей
              хранятся исключительно в виде криптографических хешей (алгоритм
              scrypt с индивидуальной солью).
            </p>
            <p className="mt-2">
              Данные хранятся до момента удаления аккаунта пользователем либо
              отзыва согласия на обработку.
            </p>
          </section>

          {/* 7. Права субъекта персональных данных */}
          <section>
            <h2 className="mb-2 text-xl font-bold text-white">
              7. Права субъекта персональных данных
            </h2>
            <p>
              Пользователь имеет право на получение сведений об обработке его
              персональных данных, их уточнение, блокирование или уничтожение,
              а также на отзыв согласия. Соответствующий запрос направляется
              Оператору на адрес:{" "}
              <a
                href="mailto:contact@transportforpassengers.ru"
                className="text-[#a6ff6b] underline"
              >
                contact@transportforpassengers.ru
              </a>
              . Оператор даёт ответ в срок, не превышающий 10 рабочих дней.
            </p>
          </section>

          {/* 8. Контактная информация */}
          <section className="border-t border-[#294837] pt-5">
            <div className="flex items-center gap-2 text-white">
              <Mail size={18} className="text-[#a6ff6b]" />
              <h2 className="text-xl font-bold">8. Контакты оператора</h2>
            </div>
            <p className="mt-2">
              ИП / самозанятый: <b>Сорочинский Никита Владимирович</b>
              <br />
              ИНН: <b>760216536627</b>
              <br />
              Электронная почта:{" "}
              <a
                href="mailto:contact@transportforpassengers.ru"
                className="text-[#a6ff6b] underline"
              >
                contact@transportforpassengers.ru
              </a>
              <br />
              Адрес площадки:{" "}
              <a
                href="https://transportforpassengers.ru"
                className="text-[#a6ff6b] underline"
              >
                https://transportforpassengers.ru
              </a>
            </p>
          </section>
        </article>

        <p className="mt-8 text-center text-xs text-[#87a38d]">
          © 2026 TransPort · Сорочинский Н. В. (ИНН 760216536627) · Все права
          защищены
        </p>
      </div>
    </div>
  );
}
