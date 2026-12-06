import type { Metadata } from "next";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Политика конфиденциальности — TransPort",
  description: "Обработка персональных данных пользователей платформы TransPort.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#0b1f16] px-5 py-8 font-[Manrope,Arial,sans-serif] text-[#f7faf8] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-10 flex items-center justify-between border-b border-[#345342] pb-6">
          <a href="/" className="flex items-center gap-3 text-xl font-extrabold tracking-tight"><img src="/tp-mark.svg" alt="" className="h-9 w-9" />TransPort<span className="text-[#a6ff6b]">.</span></a>
          <a href="/" className="flex items-center gap-2 text-sm text-[#bdd5c3] hover:text-[#a6ff6b]"><ArrowLeft size={16} /> На сайт</a>
        </header>
        <div className="mb-9"><div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-[#a6ff6b]"><ShieldCheck size={17} /> Ваши данные</div><h1 className="break-words text-[26px] font-extrabold tracking-tight sm:text-5xl">Политика конфиденциальности</h1><p className="mt-4 text-sm text-[#a7c0ae]">Как TransPort обрабатывает информацию о заказчиках и перевозчиках.</p></div>
        <div className="mb-7 rounded-xl border border-[#a6ff6b66] bg-[#a6ff6b12] p-5 text-sm leading-7 text-[#dcf2d4]"><strong>Перед публичным запуском:</strong> владелец площадки должен указать здесь свои юридические реквизиты, действующие контакты для запросов о персональных данных и утвердить документ. Без этих сведений документ не считается окончательной политикой оператора.</div>
        <article className="space-y-7 rounded-2xl border border-[#345743] bg-[#102a1e] p-6 text-sm leading-7 text-[#cbded0] sm:p-9">
          <section><h2 className="mb-2 text-xl font-bold text-white">1. Какие данные обрабатываются</h2><p>Для создания аккаунта: имя, email, хеш пароля, при наличии телефон; для перевозчиков дополнительно название компании, ИНН, сведения о лицензии и транспорте. При размещении отзыва сохраняются четыре оценки и комментарий. Для работы входа используется защищённая cookie-сессия. Для подсчёта посещений используется отдельная cookie браузера; фиксируются роль пользователя, раздел сайта, тип браузера и время последней активности. Для статистики поисков сохраняются только названия городов, без улиц и домов. IP-адреса в этой аналитике не сохраняются.</p></section>
          <section><h2 className="mb-2 text-xl font-bold text-white">2. Для чего нужны данные</h2><p>Данные используются для регистрации и входа, работы аккаунта, размещения компании перевозчика, обработки заявок после подключения серверной системы заказов, отображения отзывов и обеспечения безопасности сервиса. Платёжные реквизиты вводятся на стороне платёжного провайдера, а не в формах TransPort.</p></section>
          <section><h2 className="mb-2 text-xl font-bold text-white">3. Кто видит информацию</h2><p>Публично могут отображаться название и сведения о компании перевозчика, транспорт, а также имя автора отзыва в сокращённом виде, оценки и комментарий. Доступ к управлению каталогом имеет только владелец площадки. Пароль и секреты сессий не показываются другим пользователям.</p></section>
          <section><h2 className="mb-2 text-xl font-bold text-white">4. Хранение и защита</h2><p>Аккаунты, сессии и отзывы хранятся в PostgreSQL. Пароли защищены криптографическим хешем; cookie входа недоступна JavaScript и передаётся через HTTPS при боевом размещении. Доступ к данным ограничен ролью пользователя. Записи присутствия и поисковых направлений очищаются через 30 дней при обслуживании аналитики. Сроки хранения аккаунтов и порядок их удаления должны быть закреплены оператором до запуска.</p></section>
          <section><h2 className="mb-2 text-xl font-bold text-white">5. Права пользователя</h2><p>Пользователь вправе запросить доступ к своим данным, исправление или удаление информации и отзыв согласия в пределах применимого законодательства. Владелец площадки должен разместить действующий контакт для таких обращений до начала работы с реальными клиентами.</p></section>
          <section><h2 className="mb-2 text-xl font-bold text-white">6. Демо-функции</h2><p>Чаты, заявки и избранное текущей витрины пока работают в браузере пользователя и не привязаны к серверному аккаунту. Перед боевым запуском эти сценарии будут перенесены на сервер, а документ обновлён.</p></section>
        </article>
        <p className="mt-8 text-center text-xs text-[#87a38d]">© 2026 TransPort · Платформа заказных перевозок</p>
      </div>
    </div>
  );
}
