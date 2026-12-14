"use client";

import { useState } from "react";
import { Check, Copy, Download, Printer, X } from "lucide-react";
import type { CarrierOrderItem, OnboardingData } from "./carrier-types";
import { money } from "@/lib/types";

export function CarrierInvoiceModal({
  order,
  carrierData,
  offerAmount,
  offerVat,
  offerPurpose,
  offerRequisites,
  onClose,
}: {
  order: CarrierOrderItem;
  carrierData: OnboardingData;
  offerAmount: number;
  offerVat: string;
  offerPurpose: string;
  offerRequisites: string;
  onClose: () => void;
}) {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copy = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // ignore
    }
  };

  const invoiceNumber = `TP-${String(order.id).padStart(4, "0")}`;
  const today = new Date().toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const profile = carrierData.profile;
  const supplierName = profile?.companyName || "ООО / ИП Перевозчик";
  const supplierInn = profile?.inn || "";
  const supplierOgrn = profile?.ogrn || "";
  const supplierPhone = profile?.phone || "";
  const supplierEmail = profile?.contactEmail || "";

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="carrier-modal-backdrop" onClick={onClose}>
      <div
        className="carrier-modal-card invoice-modal-container"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 840, width: "100%", maxHeight: "90vh", overflowY: "auto" }}
      >
        <div className="invoice-modal-header no-print">
          <div>
            <h3>Бланк счёта на оплату № {invoiceNumber}</h3>
            <p>Готовая печатная форма для заказчика или бухгалтерии</p>
          </div>
          <div className="invoice-header-actions">
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={handlePrint}
            >
              <Printer size={15} /> Печать / Сохранить в PDF
            </button>
            <button type="button" className="carrier-modal-close" onClick={onClose} aria-label="Закрыть">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Печатный лист счёта */}
        <div className="invoice-sheet">
          <div className="invoice-sheet-top">
            <div className="invoice-brand">
              <span className="invoice-brand-title">СЧЁТ НА ОПЛАТУ № {invoiceNumber}</span>
              <span className="invoice-brand-date">от {today} г.</span>
            </div>
          </div>

          <div className="invoice-parties-grid">
            <div className="invoice-party-box">
              <span className="invoice-party-role">Исполнитель (Поставщик):</span>
              <strong>{supplierName}</strong>
              {supplierInn && <span>ИНН: {supplierInn} {supplierOgrn ? `· ОГРН: ${supplierOgrn}` : ""}</span>}
              {supplierPhone && <span>Телефон: {supplierPhone}</span>}
              {supplierEmail && <span>Email: {supplierEmail}</span>}
            </div>

            <div className="invoice-party-box">
              <span className="invoice-party-role">Заказчик (Плательщик):</span>
              <strong>{order.organization || order.contactName}</strong>
              {order.organization && <span>Контактное лицо: {order.contactName}</span>}
              <span>Телефон: {order.phone}</span>
              {order.email && <span>Email: {order.email}</span>}
            </div>
          </div>

          <div className="invoice-requisites-section">
            <div className="invoice-req-head">
              <span>Банковские реквизиты для перечисления средств:</span>
              <button
                type="button"
                className="invoice-copy-inline no-print"
                onClick={() => copy(offerRequisites, "req")}
              >
                {copiedField === "req" ? <Check size={12} /> : <Copy size={12} />}
                {copiedField === "req" ? "Скопировано" : "Скопировать реквизиты"}
              </button>
            </div>
            <p className="invoice-req-text">{offerRequisites || "Реквизиты согласованы сторонами в чате сделки"}</p>
          </div>

          {/* Таблица услуг */}
          <table className="invoice-table">
            <thead>
              <tr>
                <th style={{ width: 40 }}>№</th>
                <th>Товары (работы, услуги)</th>
                <th style={{ width: 70, textAlign: "center" }}>Кол-во</th>
                <th style={{ width: 60, textAlign: "center" }}>Ед.</th>
                <th style={{ width: 110, textAlign: "right" }}>Цена</th>
                <th style={{ width: 120, textAlign: "right" }}>Сумма</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ textAlign: "center" }}>1</td>
                <td>
                  <b>
                    Заказная перевозка пассажиров по маршруту {order.origin} → {order.destination}
                  </b>
                  <div className="invoice-item-sub">
                    Дата поездки: {order.tripDate} в {order.tripTime} · Пассажиров: {order.passengers} чел.
                    {order.isChildrenTrip ? " · Детская перевозка (ПП РФ № 1527)" : ""}
                  </div>
                </td>
                <td style={{ textAlign: "center" }}>1</td>
                <td style={{ textAlign: "center" }}>рейс</td>
                <td style={{ textAlign: "right" }}>{money(offerAmount)}</td>
                <td style={{ textAlign: "right" }}>
                  <b>{money(offerAmount)}</b>
                </td>
              </tr>
            </tbody>
          </table>

          <div className="invoice-totals">
            <div className="invoice-total-row">
              <span>Итого к оплате:</span>
              <strong>{money(offerAmount)}</strong>
            </div>
            <div className="invoice-total-row invoice-vat-row">
              <span>В том числе НДС:</span>
              <span>{offerVat}</span>
            </div>
          </div>

          <div className="invoice-purpose-box">
            <div className="invoice-purpose-head">
              <span>Назначение платежа для платёжного поручения:</span>
              <button
                type="button"
                className="invoice-copy-inline no-print"
                onClick={() => copy(offerPurpose, "purpose")}
              >
                {copiedField === "purpose" ? <Check size={12} /> : <Copy size={12} />}
                {copiedField === "purpose" ? "Скопировано" : "Скопировать назначение"}
              </button>
            </div>
            <p className="invoice-purpose-text">{offerPurpose}</p>
          </div>

          <div className="invoice-signatures">
            <div className="invoice-sign-box">
              <span>Руководитель / ИП: ____________________ / {supplierName} /</span>
              <small>М.П. (при наличии печати)</small>
            </div>
            <div className="invoice-sign-box">
              <span>Бухгалтер: ____________________</span>
            </div>
          </div>
        </div>

        <div className="invoice-modal-footer no-print">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Закрыть
          </button>
          <button type="button" className="btn btn-primary" onClick={handlePrint}>
            <Printer size={15} /> Распечатать / PDF
          </button>
        </div>
      </div>
    </div>
  );
}
