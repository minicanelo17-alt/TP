"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BadgeCheck, CircleAlert, MessageSquareText, Star, Trash2 } from "lucide-react";

const criteria = [
  ["cleanliness", "Чистота салона"],
  ["driving", "Комфортное вождение"],
  ["politeness", "Вежливый водитель"],
  ["punctuality", "Своевременная подача"],
] as const;
type Criterion = (typeof criteria)[number][0];
type Scores = Record<Criterion, number>;
type Review = Scores & {
  id: string; name: string; comment: string; createdAt: string;
  edited: boolean; tripConfirmed: boolean; mine: boolean;
};
type Data = {
  reviews: Review[]; averages: Scores; rating: number; count: number;
  distribution: { stars: number; count: number }[];
  viewer: "guest" | "customer" | "carrier"; canReview: boolean; myTripConfirmed: boolean;
};

const empty: Scores = { cleanliness: 0, driving: 0, politeness: 0, punctuality: 0 };
const scoreWords = ["", "Плохо", "Ниже ожиданий", "Нормально", "Хорошо", "Отлично"];
const decimal = (value: number) => value.toFixed(1).replace(".", ",");
const plural = (n: number, forms: [string, string, string]) =>
  forms[n % 10 === 1 && n % 100 !== 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 1 : 2];

async function fetchReviews(carrierId: number) {
  const response = await fetch(`/api/reviews?carrierId=${carrierId}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Не удалось загрузить отзывы.");
  return await response.json() as Data;
}

function StarPicker({ name, label, value, onChange, disabled }: {
  name: Criterion; label: string; value: number; onChange: (value: number) => void; disabled: boolean;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <fieldset className="star-picker" disabled={disabled}>
      <legend>{label}</legend>
      <div className="star-picker-row" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((score) => (
          <label key={score} className={score <= shown ? "on" : ""} onMouseEnter={() => setHover(score)}>
            <input type="radio" name={name} value={score} checked={value === score} required
              onChange={() => onChange(score)} aria-label={`${label}: ${score} из 5`} />
            <Star size={22} fill={score <= shown ? "currentColor" : "none"} strokeWidth={1.8} />
          </label>
        ))}
        <span className="star-picker-word">{shown ? scoreWords[shown] : "Не выбрано"}</span>
      </div>
    </fieldset>
  );
}

export default function RealReviews({ carrierId, onChanged, formOnly = false }: {
  carrierId: number;
  onChanged?: (summary: { rating: number; count: number }) => void;
  /** Compact mode for the deal chat: only the rating form, without the summary and other reviews. */
  formOnly?: boolean;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [scores, setScores] = useState<Scores>(empty);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const apply = useCallback((next: Data) => {
    setData(next);
    const mine = next.reviews.find((review) => review.mine);
    setScores(mine ? { cleanliness: mine.cleanliness, driving: mine.driving, politeness: mine.politeness, punctuality: mine.punctuality } : empty);
    setComment(mine?.comment ?? "");
    setEditing(!mine);
  }, []);
  const load = useCallback(async () => apply(await fetchReviews(carrierId)), [apply, carrierId]);

  useEffect(() => {
    let alive = true;
    fetchReviews(carrierId)
      .then((next) => { if (alive) apply(next); })
      .catch(() => { if (alive) setError("Не удалось загрузить отзывы."); });
    return () => { alive = false; };
  }, [apply, carrierId]);

  const send = async (method: "POST" | "DELETE", body: object, done: string) => {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/reviews", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Не удалось сохранить отзыв.");
      await load();
      onChanged?.({ rating: result.rating, count: result.count });
      setMessage(done);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить отзыв.");
    } finally { setBusy(false); }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const missing = criteria.find(([key]) => !scores[key]);
    if (missing) { setError(`Поставьте оценку: «${missing[1]}».`); return; }
    if (comment.trim().length < 10) { setError("Напишите комментарий хотя бы из 10 символов."); return; }
    void send("POST", { carrierId, ...scores, comment }, mine ? "Отзыв обновлён." : "Спасибо! Ваша оценка опубликована.");
  };

  const mine = data?.reviews.find((review) => review.mine);
  const overall = criteria.every(([key]) => scores[key])
    ? criteria.reduce((sum, [key]) => sum + scores[key], 0) / criteria.length : 0;
  const returnTo = `/account?role=customer&mode=login&next=${encodeURIComponent(`/?carrier=${carrierId}&tab=reviews`)}`;

  return <div className={`real-reviews${formOnly ? " real-reviews-compact" : ""}`}>
    {!formOnly && <div className="real-reviews-heading"><MessageSquareText size={20} /><div><h4>Оценки заказчиков</h4><small>Ставят только зарегистрированные заказчики · один отзыв на перевозчика</small></div></div>}

    {!data && !error && <p className="real-no-reviews">Загружаем отзывы…</p>}

    {data && <>
      {!formOnly && <><div className="real-summary">
        <div className="real-summary-score">
          <strong>{data.count ? decimal(data.rating / 10) : "—"}</strong>
          <span className="real-summary-stars" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((s) => <Star key={s} size={15} fill={data.rating / 10 >= s - 0.25 ? "currentColor" : "none"} />)}
          </span>
          <small>{data.count ? `${data.count} ${plural(data.count, ["оценка", "оценки", "оценок"])}` : "Пока нет оценок"}</small>
        </div>
        <div className="real-summary-bars">
          {data.distribution.map(({ stars, count }) => (
            <div key={stars}><span>{stars} ★</span><i><b style={{ width: data.count ? `${(count / data.count) * 100}%` : 0 }} /></i><em>{count}</em></div>
          ))}
        </div>
      </div>

      <div className="real-rating-grid">{criteria.map(([key, label]) => <div key={key}><span>{label}</span><strong><Star size={14} fill="currentColor" /> {data.count ? decimal(data.averages[key]) : "—"}</strong></div>)}</div></>}

      {data.canReview ? (
        editing ? (
          <form onSubmit={submit} className="real-review-form" noValidate>
            {!formOnly && <h4>{mine ? "Изменить мою оценку" : "Оцените перевозчика"}</h4>}
            {data.myTripConfirmed && !formOnly && <p className="real-trip-note"><BadgeCheck size={15} /> Вы подтвердили поездку с этим перевозчиком — отзыв получит отметку «Поездка подтверждена».</p>}
            <div className="real-review-fields">
              {criteria.map(([key, label]) => (
                <StarPicker key={key} name={key} label={label} value={scores[key]} disabled={busy}
                  onChange={(value) => { setScores((current) => ({ ...current, [key]: value })); setError(""); }} />
              ))}
            </div>
            {overall > 0 && <p className="real-overall">Итоговая оценка: <b>{decimal(overall)} из 5</b></p>}
            <label>Ваш комментарий
              <textarea name="comment" minLength={10} maxLength={2000} rows={3} required value={comment} disabled={busy}
                onChange={(event) => { setComment(event.target.value); setError(""); }}
                placeholder="Расскажите о поездке: что понравилось и что можно улучшить" />
              <small className="real-counter">{comment.trim().length} / 2000</small>
            </label>
            <div className="real-form-actions">
              <button disabled={busy} type="submit">{busy ? "Сохраняем…" : mine ? "Сохранить изменения" : "Опубликовать оценку"}</button>
              {mine && <button type="button" className="real-ghost" disabled={busy} onClick={() => { void load(); setEditing(false); setError(""); }}>Отмена</button>}
            </div>
          </form>
        ) : (
          <div className="real-mine-actions">
            <span>Вы уже оценили этого перевозчика.</span>
            <button type="button" onClick={() => { setEditing(true); setMessage(""); }}>Изменить оценку</button>
            <button type="button" className="real-ghost" disabled={busy}
              onClick={() => { if (window.confirm("Удалить вашу оценку и отзыв?")) void send("DELETE", { carrierId }, "Ваш отзыв удалён."); }}>
              <Trash2 size={14} /> Удалить
            </button>
          </div>
        )
      ) : data.viewer === "carrier" ? (
        <div className="real-review-login">Оценки ставят заказчики. В аккаунте перевозчика оценивать компании нельзя.</div>
      ) : (
        <div className="real-review-login">Чтобы поставить оценку, <a href={returnTo}>войдите как заказчик</a> или <a href={`/account?role=customer&next=${encodeURIComponent(`/?carrier=${carrierId}&tab=reviews`)}`}>зарегистрируйтесь</a> — это бесплатно.</div>
      )}

      {error && <p className="real-review-error" role="alert"><CircleAlert size={15} />{error}</p>}
      {message && <p className="real-review-success" role="status">{message}</p>}

      {formOnly ? null : data.reviews.length ? <div className="real-review-list">{data.reviews.map((review) => (
        <article key={review.id} className={review.mine ? "mine" : ""}>
          <div><b>{review.name}{review.mine && <em> · ваш отзыв</em>}</b><time>{new Date(review.createdAt).toLocaleDateString("ru-RU")}{review.edited ? " · изменён" : ""}</time></div>
          <span className="real-review-stars">
            {[1, 2, 3, 4, 5].map((s) => <Star key={s} size={13} fill={(review.cleanliness + review.driving + review.politeness + review.punctuality) / 4 >= s - 0.25 ? "currentColor" : "none"} />)}
            <b>{decimal((review.cleanliness + review.driving + review.politeness + review.punctuality) / 4)}</b>
            {review.tripConfirmed && <small className="real-trip-badge"><BadgeCheck size={12} /> Поездка подтверждена</small>}
          </span>
          <ul className="real-review-scores">{criteria.map(([key, label]) => <li key={key}>{label}: <b>{review[key]}</b></li>)}</ul>
          <p>{review.comment}</p>
        </article>
      ))}</div> : <p className="real-no-reviews">Пока никто не оценил этого перевозчика. Ваш отзыв может стать первым.</p>}
    </>}

    {!data && error && <p className="real-review-error" role="alert"><CircleAlert size={15} />{error}</p>}
  </div>;
}
