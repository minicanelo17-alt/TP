"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert } from "lucide-react";
import { AdminArea, type AdminData } from "@/components/PartnerArea";
import { setSandboxRole } from "@/lib/client";
import { mockGet } from "@/lib/mock-server";
import type { Workspace } from "@/lib/types";

export default function LegacyOwnerTools() {
  const [state, setState] = useState<Workspace | null>(null);
  const [initialData, setInitialData] = useState<AdminData | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setSandboxRole("admin");
    const [workspace, admin] = await Promise.all([
      mockGet("state", {}, "admin"),
      mockGet("admin", {}, "admin"),
    ]);
    setState(workspace as Workspace);
    setInitialData(admin as AdminData);
  }, []);

  useEffect(() => {
    void refresh().catch(() => setError("Не удалось открыть инструменты прежней версии."));
  }, [refresh]);

  return (
    <section className="legacy-owner-tools" aria-label="Инструменты прежней версии">
      <div className="legacy-owner-warning" role="note">
        <CircleAlert size={22} />
        <div>
          <strong>Прежняя панель сохранена — это демо-инструменты</strong>
          <p>Здесь доступны знакомые вкладки: аналитика, бухгалтерия и акты, реклама, шапка сайта, реквизиты, перевозчики, импорт CSV, заявки, чаты и поддержка. Их данные пока хранятся только в этом браузере: действия здесь не меняют серверную базу PostgreSQL и не показываются другим посетителям. Для настоящих тарифов, каталога, отзывов и статистики используйте «Рабочую панель».</p>
        </div>
      </div>
      {error && <p className="legacy-owner-error" role="alert">{error}</p>}
      {notice && <p className="legacy-owner-notice" role="status">{notice}</p>}
      {state && initialData ? (
        <AdminArea
          state={state}
          initialData={initialData}
          forceOpen
          refresh={refresh}
          notify={(message, isError) => {
            setNotice(isError ? "Ошибка: " + message : message);
            window.setTimeout(() => setNotice(""), 6000);
          }}
          toSearch={() => window.location.assign("/")}
        />
      ) : !error ? (
        <div className="owner-card">Загружаем инструменты прежней версии…</div>
      ) : null}
    </section>
  );
}
