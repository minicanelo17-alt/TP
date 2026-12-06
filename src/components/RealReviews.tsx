"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, MessageSquareText, Star } from "lucide-react";

type Review = { id: string; name: string; cleanliness: number; driving: number; politeness: number; punctuality: number; comment: string; createdAt: string };
type Data = { reviews: Review[]; averages: Record<string, number>; count: number; canReview: boolean; myReview: string | null };
const criteria = [
  ["cleanliness", "Чистота"],
  ["driving", "Комфортное вождение"],
  ["politeness", "Вежливый водитель"],
  ["punctuality", "Своевременная подача"],
] as const;

export default function RealReviews({ carrierId }: { carrierId: number }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = async () => {
    const response = await fetch(`/api/reviews?carrierId=${carrierId}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить отзывы.");
    setData(await response.json());
  };
  useEffect(() => { load().catch(() => setError("Не удалось загрузить отзывы.")); }, [carrierId]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget).entries());
      const response = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, carrierId }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось сохранить отзыв.");
      await load(); setMessage("Спасибо! Ваш отзыв сохранён.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось сохранить отзыв."); }
    finally { setBusy(false); }
  };
  const mine = data?.reviews.find((review) => review.id === data.myReview);
  return <div className="real-reviews">
    <div className="real-reviews-heading"><MessageSquareText size={20} /><div><h4>Оценки заказчиков</h4><small>Отзывы зарегистрированных пользователей · поездка не подтверждена</small></div></div>
    {data && <><div className="real-rating-grid">{criteria.map(([key, label]) => <div key={key}><span>{label}</span><strong><Star size={14} fill="currentColor" /> {data.count ? data.averages[key].toFixed(1).replace(".", ",") : "—"}</strong></div>)}</div>
      {data.reviews.length ? <div className="real-review-list">{data.reviews.map((review) => <article key={review.id}><div><b>{review.name}</b><time>{new Date(review.createdAt).toLocaleDateString("ru-RU")}</time></div><span className="real-review-stars">{((review.cleanliness + review.driving + review.politeness + review.punctuality) / 4).toFixed(1).replace(".", ",")} ★</span><p>{review.comment}</p></article>)}</div> : <p className="real-no-reviews">Пока нет оценок. Вы можете оставить первый отзыв.</p>}
      {data.canReview ? <form onSubmit={submit} key={mine?.id || "new"} className="real-review-form"><h4>{mine ? "Изменить мой отзыв" : "Оценить перевозчика"}</h4><div className="real-review-fields">{criteria.map(([key, label]) => <label key={key}>{label}<select name={key} defaultValue={mine?.[key] || 5}>{[5,4,3,2,1].map((score) => <option key={score} value={score}>{score} / 5</option>)}</select></label>)}</div><label>Ваш комментарий<textarea name="comment" minLength={10} maxLength={2000} rows={3} required defaultValue={mine?.comment || ""} placeholder="Расскажите, что понравилось и что можно улучшить" /></label><button disabled={busy} type="submit">{busy ? "Сохраняем…" : mine ? "Обновить отзыв" : "Опубликовать отзыв"}</button></form> : <div className="real-review-login">Чтобы поставить оценки, <a href="/account?role=customer">войдите как заказчик</a>.</div>}
    </>}
    {error && <p className="real-review-error" role="alert"><CircleAlert size={15} />{error}</p>}
    {message && <p className="real-review-success" role="status">{message}</p>}
  </div>;
}
