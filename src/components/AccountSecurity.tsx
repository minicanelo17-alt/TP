"use client";

import { ArrowRight, FileLock2, KeyRound, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import type { PublicUser } from "@/lib/auth";

export default function AccountSecurity({ user }: { user: PublicUser }) {
  return (
    <section className="mx-auto max-w-5xl pb-12 text-[#e9f5ec]">
      <div className="relative overflow-hidden rounded-[22px] border border-[#a6ff6b55] bg-[radial-gradient(circle_at_80%_30%,#24543a,#102a1e_70%)] p-7 shadow-[0_18px_55px_#0005] sm:p-10">
        <div className="mb-4 flex items-center gap-2 text-[11px] font-extrabold tracking-[.15em] text-[#a6ff6b]"><ShieldCheck size={17} /> TRANSPORT SECURITY</div>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Безопасность и данные</h1>
        <p className="mt-3 max-w-xl text-sm leading-7 text-[#adccb5]">Здесь отображаются сведения вашего зарегистрированного аккаунта TransPort и правила доступа к ним.</p>
      </div>
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-[#365940] bg-[#112d20] p-6">
          <div className="mb-4 flex items-center gap-2 text-[#a6ff6b]"><UserRound size={19} /><h2 className="text-lg font-bold text-white">Мой аккаунт</h2></div>
          <dl className="grid gap-4 text-sm">
            <div><dt className="text-[#91ab98]">Имя</dt><dd className="mt-1 font-semibold">{user.name}</dd></div>
            <div><dt className="text-[#91ab98]">Email</dt><dd className="mt-1 break-all font-semibold">{user.email}</dd></div>
            <div><dt className="text-[#91ab98]">Тип аккаунта</dt><dd className="mt-1 font-semibold">{user.role === "carrier" ? "Перевозчик" : "Заказчик"}</dd></div>
            {user.companyName && <div><dt className="text-[#91ab98]">Компания</dt><dd className="mt-1 font-semibold">{user.companyName}</dd></div>}
            <div><dt className="text-[#91ab98]">Аккаунт создан</dt><dd className="mt-1 font-semibold">{new Date(user.createdAt).toLocaleDateString("ru-RU")}</dd></div>
          </dl>
          <a href="/account" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#a6ff6b] hover:underline">Открыть личный кабинет <ArrowRight size={16} /></a>
        </div>
        <div className="rounded-2xl border border-[#365940] bg-[#112d20] p-6">
          <div className="mb-4 flex items-center gap-2 text-[#a6ff6b]"><LockKeyhole size={19} /><h2 className="text-lg font-bold text-white">Защита входа</h2></div>
          <div className="space-y-5 text-sm leading-6 text-[#bdd2c2]">
            <p className="flex items-start gap-3"><KeyRound size={17} className="mt-1 shrink-0 text-[#a6ff6b]" /> Пароль хранится в виде защищённого хеша. Текущая сессия находится в cookie, недоступной JavaScript.</p>
            <p className="flex items-start gap-3"><ShieldCheck size={17} className="mt-1 shrink-0 text-[#a6ff6b]" /> Никому не сообщайте свой пароль и коды из писем — сотрудники TransPort никогда их не спрашивают. Выйти из аккаунта можно на странице профиля.</p>
            <p className="rounded-lg border border-[#a6ff6b33] bg-[#a6ff6b0d] p-3 text-xs">Если вы вошли с чужого устройства или подозреваете, что пароль узнали, смените его через восстановление по email — все прежние сеансы на всех устройствах будут завершены.</p>
          </div>
          <a href="/privacy" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#a6ff6b] hover:underline"><FileLock2 size={17} /> Политика конфиденциальности <ArrowRight size={16} /></a>
        </div>
      </div>
    </section>
  );
}
