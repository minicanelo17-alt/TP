"use client";

import { useState, type FormEvent } from "react";
import { BusFront, Check, ImagePlus, Plus, Trash2 } from "lucide-react";
import { BUS_CLASSES, KINDS } from "@/lib/types";
import { Button, Field, Modal, Notice } from "@/components/ui";
import { compressImageFile, type CarrierVehicleItem } from "./carrier-types";

export default function VehicleModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: CarrierVehicleItem | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [kind, setKind] = useState<"bus" | "minibus" | "van">(editing?.kind || "bus");
  const [busClass, setBusClass] = useState<"medium" | "large" | "double_decker">(editing?.busClass || "large");
  const [model, setModel] = useState(editing?.model || "");
  const [seats, setSeats] = useState(String(editing?.seats ?? 51));
  const [year, setYear] = useState(String(editing?.year ?? 2023));
  const [pricePerDay, setPricePerDay] = useState(String(editing?.pricePerDay ?? 35000));
  const [photos, setPhotos] = useState<string[]>(
    editing
      ? editing.photos?.length
        ? editing.photos
        : editing.photoUrl
          ? [editing.photoUrl]
          : []
      : [],
  );
  const [manualUrl, setManualUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleFiles(files: FileList | null) {
    if (!files || !files.length) return;
    setUploading(true);
    setError("");
    try {
      const next = [...photos];
      for (const file of Array.from(files).slice(0, 5 - next.length)) {
        const compressed = await compressImageFile(file);
        next.push(compressed);
      }
      setPhotos(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить фото.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/carrier/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: editing ? "updateVehicle" : "vehicle",
          id: editing?.id,
          kind,
          busClass: kind === "bus" ? busClass : "medium",
          model: model.trim(),
          seats: Number(seats),
          year: Number(year),
          pricePerDay: Number(pricePerDay),
          photos,
          photoUrl: manualUrl.trim(),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось сохранить транспорт.");
      await onSaved(editing ? "Данные транспорта обновлены." : "Транспорт добавлен в ваш автопарк.");
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить транспорт.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? "Редактировать транспорт" : "Добавить транспорт в автопарк"}
      subtitle="Вы можете добавить в парк до 20 автобусов, микроавтобусов и минивэнов с реальными фотографиями."
      onClose={() => !busy && !uploading && onClose()}
      wide
    >
      <form className="stack-form" onSubmit={handleSubmit}>
        <h3 className="form-section-title">
          <ImagePlus size={17} />
          Фотографии транспорта (до 5 фото)
        </h3>
        <div className="photo-uploader-block">
          {photos.length > 0 && (
            <div className="uploaded-photos-grid">
              {photos.map((src, idx) => (
                <div className="uploaded-photo-item" key={src.slice(0, 48) + idx}>
                  <img src={src} alt={`Фото ${idx + 1}`} />
                  {idx === 0 ? (
                    <span className="cover-pill">Главное фото</span>
                  ) : (
                    <button
                      type="button"
                      className="make-cover-btn"
                      onClick={() => setPhotos([src, ...photos.filter((_, i) => i !== idx)])}
                    >
                      Сделать главным
                    </button>
                  )}
                  <button
                    type="button"
                    className="remove-photo-btn"
                    aria-label="Удалить фото"
                    onClick={() => setPhotos(photos.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {photos.length < 5 && (
            <label className="upload-zone compact-upload-zone">
              <ImagePlus size={22} />
              <strong>
                {uploading
                  ? "Очищаем метаданные и сжимаем фото…"
                  : "Загрузить фото автобуса с компьютера или телефона"}
              </strong>
              <span>JPG, PNG или WebP до 5 МБ · автоматическая очистка метаданных</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={uploading}
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.currentTarget.value = "";
                }}
              />
            </label>
          )}
          <Field label="Или прямая HTTPS-ссылка на фото (необязательно)" full>
            <input
              type="url"
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
              placeholder="https://…"
            />
          </Field>
        </div>

        <h3 className="form-section-title">
          <BusFront size={17} />
          Характеристики транспорта
        </h3>
        <div className="form-grid">
          <Field label="Тип транспорта">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as "bus" | "minibus" | "van")}
            >
              {Object.entries(KINDS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Класс автобуса">
            <select
              value={busClass}
              disabled={kind !== "bus"}
              onChange={(e) => setBusClass(e.target.value as "medium" | "large" | "double_decker")}
            >
              {Object.entries(BUS_CLASSES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Марка и модель" full>
            <input
              required
              minLength={2}
              maxLength={100}
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Например, Yutong ZK6122 / Mercedes-Benz Sprinter"
            />
          </Field>
          <Field label="Пассажирских мест в салоне">
            <input
              type="number"
              required
              min={1}
              max={100}
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
            />
          </Field>
          <Field label="Год выпуска">
            <input
              type="number"
              required
              min={1990}
              max={new Date().getFullYear() + 1}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
          </Field>
          <Field label="Стоимость заказа от, ₽" full>
            <input
              type="number"
              required
              min={100}
              max={10000000}
              value={pricePerDay}
              onChange={(e) => setPricePerDay(e.target.value)}
            />
          </Field>
        </div>

        {error && <Notice error>{error}</Notice>}
        <Button type="submit" busy={busy} disabled={uploading}>
          {editing ? <Check size={16} /> : <Plus size={16} />}
          {editing ? "Сохранить изменения" : "Добавить в автопарк"}
        </Button>
      </form>
    </Modal>
  );
}
