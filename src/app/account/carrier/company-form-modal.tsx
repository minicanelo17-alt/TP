"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Building2,
  BusFront,
  Check,
  ImagePlus,
  MapPin,
  Plus,
  Trash2,
} from "lucide-react";
import type { PublicUser } from "@/lib/auth";
import {
  ALL_CHILDREN_EQUIPMENT_KEYS,
  CHILDREN_EQUIPMENT,
} from "@/lib/children-opgd";
import { AMENITIES, BUS_CLASSES, CITIES, KINDS } from "@/lib/types";
import { Button, Field, Modal, Notice } from "@/components/ui";
import {
  compressImageFile,
  type CarrierProfileItem,
} from "./carrier-types";

type DraftVehicle = {
  kind: "bus" | "minibus" | "van";
  busClass: "medium" | "large" | "double_decker";
  model: string;
  seats: string;
  year: string;
  pricePerDay: string;
  photos: string[];
  photoUrl: string;
};

const emptyVehicle = (): DraftVehicle => ({
  kind: "bus",
  busClass: "large",
  model: "",
  seats: "51",
  year: "2023",
  pricePerDay: "35000",
  photos: [],
  photoUrl: "",
});

export default function CompanyFormModal({
  user,
  editing,
  hasVehicles,
  onClose,
  onSaved,
}: {
  user: PublicUser;
  editing: CarrierProfileItem | null;
  hasVehicles: boolean;
  onClose: () => void;
  onSaved: (message: string, goToSubscription?: boolean) => Promise<void>;
}) {
  const [cities, setCities] = useState<string[]>(
    editing?.cities?.length ? [...editing.cities] : [""],
  );
  const [amenities, setAmenities] = useState<string[]>(
    editing?.amenities
      ? [...editing.amenities]
      : ["climate", "luggage", "glonass", "safety"],
  );
  const [corporateShuttle, setCorporateShuttle] = useState<boolean>(
    Boolean(editing?.corporateShuttle),
  );
  const [childrenAllowed, setChildrenAllowed] = useState<boolean>(
    Boolean(editing?.childrenAllowed),
  );
  const [gaiSupport, setGaiSupport] = useState<boolean>(
    editing ? Boolean(editing.gaiNotificationSupport) : true,
  );
  const [childrenEquipment, setChildrenEquipment] = useState<string[]>(
    editing?.childrenEquipment?.length
      ? [...editing.childrenEquipment]
      : [...ALL_CHILDREN_EQUIPMENT_KEYS],
  );
  const [initialVehicles, setInitialVehicles] = useState<DraftVehicle[]>(
    hasVehicles ? [] : [emptyVehicle()],
  );
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lastCityRef = useRef<HTMLInputElement | null>(null);

  const toggleItem = (list: string[], value: string, set: (v: string[]) => void) => {
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const updateVehicle = (idx: number, patch: Partial<DraftVehicle>) => {
    setInitialVehicles((prev) => prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  };

  async function handleVehiclePhotos(idx: number, files: FileList | null) {
    if (!files || !files.length) return;
    setUploadingIdx(idx);
    setError("");
    try {
      const current = initialVehicles[idx]?.photos || [];
      const next = [...current];
      for (const file of Array.from(files).slice(0, 5 - next.length)) {
        next.push(await compressImageFile(file));
      }
      updateVehicle(idx, { photos: next });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить фото.");
    } finally {
      setUploadingIdx(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedCities = cities.map((c) => c.trim()).filter(Boolean);
    if (!cleanedCities.length) {
      setError("Укажите хотя бы один город, в который вы ездите.");
      return;
    }

    const preparedVehicles = initialVehicles
      .filter((v) => v.model.trim().length > 0)
      .map((v) => ({
        kind: v.kind,
        busClass: v.kind === "bus" ? v.busClass : "medium",
        model: v.model.trim(),
        seats: Number(v.seats),
        year: Number(v.year),
        pricePerDay: Number(v.pricePerDay),
        photos: v.photos,
        photoUrl: v.photoUrl.trim(),
      }));

    if (!hasVehicles && !preparedVehicles.length) {
      setError("Укажите модель хотя бы одного транспорта в вашем автопарке.");
      return;
    }

    setBusy(true);
    setError("");
    const f = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const response = await fetch("/api/carrier/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "profile",
          companyName: String(f.companyName || ""),
          inn: String(f.inn || ""),
          ogrn: String(f.ogrn || ""),
          licenseNumber: String(f.licenseNumber || ""),
          experienceYears: Number(f.experienceYears || 1),
          contactName: String(f.contactName || user.name),
          phone: String(f.phone || ""),
          contactEmail: String(f.contactEmail || user.email),
          website: String(f.website || ""),
          paymentTerms: String(f.paymentTerms || ""),
          directPaymentUrl: String(f.directPaymentUrl || ""),
          paymentRequisites: String(f.paymentRequisites || ""),
          description: String(f.description || ""),
          cities: cleanedCities,
          amenities,
          corporateShuttle,
          childrenAllowed,
          gaiNotificationSupport: childrenAllowed && gaiSupport,
          childrenEquipment: childrenAllowed ? childrenEquipment : [],
          initialVehicles: preparedVehicles,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось сохранить анкету.");
      await onSaved(
        editing
          ? "Анкета компании обновлена."
          : "Анкета компании и автопарк сохранены! Теперь выберите подписку или бесплатный период.",
        !editing,
      );
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить анкету.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? "Редактировать анкету компании" : "Анкета перевозчика и автопарка"}
      subtitle="Заполните данные компании, добавьте транспорт с фотографиями и укажите города вашей работы."
      onClose={() => !busy && uploadingIdx === null && onClose()}
      wide
    >
      <form className="stack-form" onSubmit={handleSubmit}>
        <h3 className="form-section-title">
          <Building2 size={17} />
          О компании и реквизитах
        </h3>
        <div className="form-grid">
          <Field label="Название компании / ИП">
            <input
              name="companyName"
              required
              minLength={2}
              maxLength={150}
              defaultValue={editing?.companyName || user.companyName || ""}
              placeholder="ООО «СеверАвтобус»"
            />
          </Field>
          <Field label="ИНН организации или ИП">
            <input
              name="inn"
              required
              inputMode="numeric"
              pattern="[0-9]{10}|[0-9]{12}"
              maxLength={12}
              defaultValue={editing?.inn || user.inn || ""}
              placeholder="10 или 12 цифр"
            />
          </Field>
          <Field label="ОГРН / ОГРНИП (необязательно)">
            <input
              name="ogrn"
              inputMode="numeric"
              maxLength={15}
              defaultValue={editing?.ogrn || ""}
              placeholder="13 или 15 цифр"
            />
          </Field>
          <Field label="Лицензия Минтранса / Ространснадзора">
            <input
              name="licenseNumber"
              required
              minLength={5}
              maxLength={100}
              defaultValue={editing?.licenseNumber || ""}
              placeholder="Например, АК-78-001425"
            />
          </Field>
          <Field label="Стаж работы на рынке, лет">
            <input
              type="number"
              name="experienceYears"
              min={0}
              max={80}
              required
              defaultValue={editing?.experienceYears ?? 5}
            />
          </Field>
          <Field label="Контактное лицо">
            <input
              name="contactName"
              required
              maxLength={120}
              defaultValue={editing?.contactName || user.name}
              placeholder="Имя руководителя / диспетчера"
            />
          </Field>
          <Field label="Телефон диспетчерской (для клиентов)">
            <input
              name="phone"
              type="tel"
              required
              minLength={7}
              maxLength={40}
              defaultValue={editing?.phone || user.phone || ""}
              placeholder="+7 (999) 000-00-00"
            />
          </Field>
          <Field label="Email для заявок">
            <input
              type="email"
              name="contactEmail"
              required
              maxLength={254}
              defaultValue={editing?.contactEmail || user.email}
              placeholder="dispatch@company.ru"
            />
          </Field>
          <Field label="Сайт или Telegram (@username)" full>
            <input
              name="website"
              maxLength={200}
              defaultValue={editing?.website || ""}
              placeholder="https://... или @company_bus"
            />
          </Field>
        </div>

        {!hasVehicles && (
          <>
            <h3 className="form-section-title">
              <BusFront size={17} />
              Ваш автопарк (можно добавить сразу несколько машин)
            </h3>
            <div className="draft-vehicles-stack">
              {initialVehicles.map((v, idx) => (
                <div className="draft-vehicle-card" key={idx}>
                  <div className="draft-vehicle-head">
                    <strong>Транспорт #{idx + 1}</strong>
                    {initialVehicles.length > 1 && (
                      <button
                        type="button"
                        className="carrier-city-remove"
                        title="Убрать этот транспорт"
                        onClick={() => setInitialVehicles((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>

                  <div className="photo-uploader-block">
                    {v.photos.length > 0 && (
                      <div className="uploaded-photos-grid">
                        {v.photos.map((src, pIdx) => (
                          <div className="uploaded-photo-item" key={src.slice(0, 40) + pIdx}>
                            <img src={src} alt={`Фото ${pIdx + 1}`} />
                            {pIdx === 0 ? (
                              <span className="cover-pill">Главное фото</span>
                            ) : (
                              <button
                                type="button"
                                className="make-cover-btn"
                                onClick={() =>
                                  updateVehicle(idx, {
                                    photos: [src, ...v.photos.filter((_, i) => i !== pIdx)],
                                  })
                                }
                              >
                                Сделать главным
                              </button>
                            )}
                            <button
                              type="button"
                              className="remove-photo-btn"
                              aria-label="Удалить фото"
                              onClick={() =>
                                updateVehicle(idx, {
                                  photos: v.photos.filter((_, i) => i !== pIdx),
                                })
                              }
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {v.photos.length < 5 && (
                      <label className="upload-zone compact-upload-zone">
                        <ImagePlus size={22} />
                        <strong>
                          {uploadingIdx === idx
                            ? "Проверяем и сжимаем фото…"
                            : "Загрузить фото автобуса с компьютера или телефона (до 5 фото)"}
                        </strong>
                        <span>JPG, PNG или WebP до 5 МБ · автоматическая очистка метаданных</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          multiple
                          disabled={uploadingIdx !== null}
                          onChange={(e) => {
                            void handleVehiclePhotos(idx, e.target.files);
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                    )}
                    <Field label="Или прямая HTTPS-ссылка на фото (необязательно)" full>
                      <input
                        type="url"
                        value={v.photoUrl}
                        onChange={(e) => updateVehicle(idx, { photoUrl: e.target.value })}
                        placeholder="https://…"
                      />
                    </Field>
                  </div>

                  <div className="form-grid">
                    <Field label="Тип транспорта">
                      <select
                        value={v.kind}
                        onChange={(e) =>
                          updateVehicle(idx, { kind: e.target.value as "bus" | "minibus" | "van" })
                        }
                      >
                        {Object.entries(KINDS).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Класс автобуса">
                      <select
                        value={v.busClass}
                        disabled={v.kind !== "bus"}
                        onChange={(e) =>
                          updateVehicle(idx, {
                            busClass: e.target.value as "medium" | "large" | "double_decker",
                          })
                        }
                      >
                        {Object.entries(BUS_CLASSES).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Марка и модель" full>
                      <input
                        required={idx === 0}
                        minLength={2}
                        maxLength={100}
                        value={v.model}
                        onChange={(e) => updateVehicle(idx, { model: e.target.value })}
                        placeholder="Например, Yutong ZK6122 / Mercedes Sprinter"
                      />
                    </Field>
                    <Field label="Пассажирских мест в салоне">
                      <input
                        type="number"
                        required={idx === 0}
                        min={1}
                        max={100}
                        value={v.seats}
                        onChange={(e) => updateVehicle(idx, { seats: e.target.value })}
                      />
                    </Field>
                    <Field label="Год выпуска">
                      <input
                        type="number"
                        required={idx === 0}
                        min={1990}
                        max={new Date().getFullYear() + 1}
                        value={v.year}
                        onChange={(e) => updateVehicle(idx, { year: e.target.value })}
                      />
                    </Field>
                    <Field label="Стоимость заказа от, ₽" full>
                      <input
                        type="number"
                        required={idx === 0}
                        min={100}
                        max={10000000}
                        value={v.pricePerDay}
                        onChange={(e) => updateVehicle(idx, { pricePerDay: e.target.value })}
                      />
                    </Field>
                  </div>
                </div>
              ))}
              {initialVehicles.length < 10 && (
                <button
                  type="button"
                  className="carrier-city-add"
                  onClick={() => setInitialVehicles((prev) => [...prev, emptyVehicle()])}
                >
                  <Plus size={15} />
                  Добавить ещё транспорт в парк
                </button>
              )}
            </div>
          </>
        )}

        <h3 className="form-section-title">
          <MapPin size={17} />
          Города, в которых вы работаете
        </h3>
        <div className="carrier-cities-box">
          <p className="carrier-muted">
            Одна строчка — один город. По этим городам заказчики найдут вашу компанию в поиске.
          </p>
          <div className="carrier-cities-list">
            {cities.map((city, idx) => (
              <div className="carrier-city-row" key={idx}>
                <input
                  ref={idx === cities.length - 1 ? lastCityRef : null}
                  type="text"
                  list="tp-form-cities-datalist"
                  maxLength={100}
                  value={city}
                  onChange={(e) =>
                    setCities((prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))
                  }
                  placeholder={idx === 0 ? "Например: Санкт-Петербург" : "Введите название города"}
                  aria-label={`Город ${idx + 1}`}
                />
                <button
                  type="button"
                  className="carrier-city-remove"
                  title="Удалить город"
                  aria-label={`Удалить город ${idx + 1}`}
                  onClick={() =>
                    setCities((prev) => (prev.length <= 1 ? [""] : prev.filter((_, i) => i !== idx)))
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
          <datalist id="tp-form-cities-datalist">
            {CITIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {cities.length < 50 && (
            <button
              type="button"
              className="carrier-city-add"
              onClick={() => {
                setCities((prev) => [...prev, ""]);
                requestAnimationFrame(() => lastCityRef.current?.focus());
              }}
            >
              <Plus size={15} />
              Добавить город
            </button>
          )}
        </div>

        <h3 className="form-section-title">
          <Building2 size={17} />
          Оплата, описание и оснащение
        </h3>
        <div className="form-grid">
          <Field label="Условия расчёта с заказчиками" full>
            <input
              name="paymentTerms"
              maxLength={240}
              defaultValue={
                editing?.paymentTerms || "Безналичный расчёт (с НДС / без НДС), СБП, ЭДО"
              }
            />
          </Field>
          <Field
            label="Прямая ссылка вашего банка / СБП на оплату (необязательно)"
            hint="Будет подставляться в карточку оплаты в чате с заказчиком"
          >
            <input
              type="url"
              name="directPaymentUrl"
              defaultValue={editing?.directPaymentUrl || ""}
              placeholder="https://pay.tbank.ru/... или ссылка СБП"
            />
          </Field>
          <Field
            label="Реквизиты вашей компании для прямой оплаты от клиентов"
            hint="Р/с ООО/ИП или номер СБП — заказчик сможет скопировать их в чате в 1 клик"
          >
            <input
              name="paymentRequisites"
              maxLength={450}
              defaultValue={editing?.paymentRequisites || ""}
              placeholder="ООО «...», ИНН ..., Р/с ..., Банк ... / СБП +7..."
            />
          </Field>
          <Field label="Подробная информация о перевозчике и автопарке" full>
            <textarea
              name="description"
              rows={3}
              maxLength={2500}
              defaultValue={editing?.description || ""}
              placeholder="Расскажите о моделях автобусов в вашем парке, опыте водителей, детских и корпоративных перевозках, наличии лицензий и страхования."
            />
          </Field>
        </div>

        <div className="registration-amenities">
          {Object.entries(AMENITIES).map(([key, label]) => (
            <label className="check-row" key={key}>
              <input
                type="checkbox"
                checked={amenities.includes(key)}
                onChange={() => toggleItem(amenities, key, setAmenities)}
              />
              {label}
            </label>
          ))}
        </div>

        <label className="check-row carrier-corp-row">
          <input
            type="checkbox"
            checked={corporateShuttle}
            onChange={(e) => setCorporateShuttle(e.target.checked)}
          />
          <span>
            <b>Выполняем корпоративную развозку сотрудников</b> (постоянные рейсы для компаний и предприятий)
          </span>
        </label>

        <div className="carrier-opgd-reg-box">
          <label className="check-row opgd-master-check">
            <input
              type="checkbox"
              checked={childrenAllowed}
              onChange={(e) => setChildrenAllowed(e.target.checked)}
            />
            <span>
              <b>
                Выполняем организованные перевозки групп детей (ОПГД по Постановлению Правительства РФ № 1527)
              </b>
            </span>
          </label>
          <p className="opgd-reg-sub">
            Школьные экскурсии, выезды детских секций, лагерей и классов (группы от 8 детей). Ваша карточка получит специальную отметку «Дети · ГАИ».
          </p>

          {childrenAllowed && (
            <div className="carrier-opgd-expanded">
              <label className="check-row opgd-gai-support-check">
                <input
                  type="checkbox"
                  checked={gaiSupport}
                  onChange={(e) => setGaiSupport(e.target.checked)}
                />
                <span>
                  <b>Подаём уведомление / заявку в Госавтоинспекцию (ГИБДД) под ключ за заказчика</b>{" "}
                  (за 24 ч по городу / за 48 ч межгород)
                </span>
              </label>

              <small className="opgd-eq-heading">
                Подтвердите наличие знаков, проблескового маячка и допуска водителей:
              </small>
              <div className="opgd-eq-checks">
                {Object.entries(CHILDREN_EQUIPMENT).map(([eqKey, eqLabel]) => (
                  <label className="check-row" key={eqKey}>
                    <input
                      type="checkbox"
                      checked={childrenEquipment.includes(eqKey)}
                      onChange={() => toggleItem(childrenEquipment, eqKey, setChildrenEquipment)}
                    />
                    <span>{eqLabel}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="carrier-modal-consents">
          <label className="consent">
            <input type="checkbox" required />
            <span>
              Подтверждаю достоверность реквизитов организации/ИП, сведений о лицензии Минтранса и согласен на размещение компании в базе TransPort по подписке.
            </span>
          </label>
          <label className="consent">
            <input type="checkbox" required />
            <span>
              Даю согласие на обработку персональных данных контактного лица и согласен с{" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer">
                Политикой конфиденциальности и условиями оплаты
              </a>
            </span>
          </label>
        </div>

        {error && <Notice error>{error}</Notice>}
        <Button type="submit" busy={busy} disabled={uploadingIdx !== null}>
          {editing ? (
            <>
              <Check size={16} />
              Сохранить изменения
            </>
          ) : (
            <>
              Сохранить и перейти к подписке
              <ArrowRight size={16} />
            </>
          )}
        </Button>
      </form>
    </Modal>
  );
}
