"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert } from "lucide-react";
import { AdminArea, type AdminData } from "@/components/PartnerArea";
import { setSandboxRole } from "@/lib/client";
import { forceRefreshAdmin, mockGet } from "@/lib/mock-server";
import type { Workspace } from "@/lib/types";
import "./owner-tools.css";

export default function LegacyOwnerTools({ refreshKey = 0 }: { refreshKey?: number }) {
  const [state, setState] = useState<Workspace | null>(null);
  const [initialData, setInitialData] = useState<AdminData | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setSandboxRole("admin");
    await forceRefreshAdmin();
    const [workspace, admin] = await Promise.all([
      mockGet("state", {}, "admin"),
      mockGet("admin", {}, "admin"),
    ]);
    setState(workspace as Workspace);
    setInitialData(admin as AdminData);
  }, []);

  useEffect(() => {
    void refresh().catch(() => setError("Не удалось открыть инструменты управления площадкой."));
  }, [refresh, refreshKey]);

  return (
    <section id="owner-tools" className="owner-tools" aria-label="Инструменты управления площадкой">
      <div className="owner-tools-note" role="note">
        <CircleAlert size={20} />
        <div>
          <strong>Изменения сохраняются на сервере и сразу видны посетителям сайта</strong>
          <p>
            Перевозчики (в том числе импорт CSV), реклама, шапка сайта, реквизиты и подписки, бухгалтерия и закрывающие акты,
            а также обращения поддержки сохраняются в базе PostgreSQL. Заявки и чаты заказчиков и их избранное пока
            остаются в браузере.
          </p>
        </div>
      </div>
      {error && <p className="legacy-owner-error" role="alert">{error}</p>}
      {notice && <p className="legacy-owner-notice" role="status">{notice}</p>}
      {state && initialData ? (
        <AdminArea
          state={state}
          initialData={initialData}
          forceOpen
          embedded
          hiddenTabs={["analytics", "support"]}
          refresh={refresh}
          notify={(message, isError) => {
            setNotice(isError ? "Ошибка: " + message : message);
            window.setTimeout(() => setNotice(""), 6000);
          }}
          toSearch={() => window.location.assign("/")}
        />
      ) : !error ? (
        <div className="owner-card">Загружаем инструменты управления площадкой…</div>
      ) : null}
    </section>
  );
}
