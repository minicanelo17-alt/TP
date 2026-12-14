"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Edit3,
  LogIn,
  MessageSquareText,
  Star,
  Trash2,
  UserCheck,
} from "lucide-react";

type Review = {
  id: string;
  name: string;
  cleanliness: number;
  driving: number;
  politeness: number;
  punctuality: number;
  overall: number;
  comment: string;
  createdAt: string;
  isMine?: boolean;
};

type ReviewData = {
  reviews: Review[];
  averages: {
    cleanliness: number;
    driving: number;
    politeness: number;
    punctuality: number;
    overall: number;
  };
  count: number;
  canReview: boolean;
  userRole: "customer" | "carrier" | null;
  isLoggedIn: boolean;
  myReview: string | null;
  myReviewData: {
    cleanliness: number;
    driving: number;
    politeness: number;
    punctuality: number;
    comment: string;
  } | null;
};

const CRITERIA = [
  {
    key: "cleanliness" as const,
    label: "Чистота автобуса и салона",
    hint: "Ухоженность кресел, окон, отсутствие мусора",
  },
  {
    key: "driving" as const,
    label: "Комфортное и безопасное вождение",
    hint: "Плавность хода, соблюдение ПДД и скоростного режима",
  },
  {
    key: "politeness" as const,
    label: "Вежливость и сервис водителя",
    hint: "Помощь с багажом, корректное общение, сервис",
  },
  {
    key: "punctuality" as const,
    label: "Своевременная подача и точность",
    hint: "Прибытие без опозданий к назначенному времени",
  },
];

const SCORE_LABELS: Record<number, string> = {
  1: "Ужасно (1/5)",
  2: "Плохо (2/5)",
  3: "Нормально (3/5)",
  4: "Хорошо (4/5)",
  5: "Отлично (5/5)",
};

interface StarRatingProps {
  value: number;
  onChange: (score: number) => void;
  label: string;
}

function StarRatingSelector({ value, onChange, label }: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const activeScore = hovered ?? value;

  return (
    <div className="real-star-selector" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((score) => {
        const isFilled = score <= activeScore;
        return (
          <button
            key={score}
            type="button"
            className={`real-star-btn ${isFilled ? "is-active" : ""}`}
            onClick={() => onChange(score)}
            onMouseEnter={() => setHovered(score)}
            onMouseLeave={() => setHovered(null)}
            aria-label={`${label}: ${score} из 5 звёзд`}
            aria-pressed={value === score}
          >
            <Star
              size={20}
              fill={isFilled ? "currentColor" : "none"}
              strokeWidth={isFilled ? 0 : 1.75}
            />
          </button>
        );
      })}
    </div>
  );
}

export default function RealReviews({
  carrierId,
  formOnly = false,
  onChanged,
  onReviewChanged,
}: {
  carrierId: number;
  formOnly?: boolean;
  onChanged?: () => void;
  onReviewChanged?: () => void;
}) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isEditing, setIsEditing] = useState(false);

  // Form ratings state
  const [scores, setScores] = useState({
    cleanliness: 5,
    driving: 5,
    politeness: 5,
    punctuality: 5,
  });
  const [comment, setComment] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/reviews?carrierId=${carrierId}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Не удалось загрузить отзывы.");
      const json = (await response.json()) as ReviewData;
      setData(json);

      if (json.myReviewData) {
        setScores({
          cleanliness: json.myReviewData.cleanliness,
          driving: json.myReviewData.driving,
          politeness: json.myReviewData.politeness,
          punctuality: json.myReviewData.punctuality,
        });
        setComment(json.myReviewData.comment || "");
      } else {
        setScores({ cleanliness: 5, driving: 5, politeness: 5, punctuality: 5 });
        setComment("");
        setIsEditing(false);
      }
    } catch {
      setError("Не удалось загрузить отзывы.");
    } finally {
      setLoading(false);
    }
  }, [carrierId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          carrierId,
          cleanliness: scores.cleanliness,
          driving: scores.driving,
          politeness: scores.politeness,
          punctuality: scores.punctuality,
          comment: comment.trim(),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось сохранить отзыв.");
      await load();
      setIsEditing(false);
      setMessage(body.message || "Спасибо! Ваш отзыв сохранён.");
      onChanged?.();
      onReviewChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить отзыв.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Удалить ваш отзыв и оценки об этом перевозчике?")) return;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/reviews", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carrierId }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось удалить отзыв.");
      await load();
      setIsEditing(false);
      setMessage("Ваш отзыв удалён.");
      onChanged?.();
      onReviewChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось удалить отзыв.");
    } finally {
      setBusy(false);
    }
  };

  const liveAverage = (
    (scores.cleanliness +
      scores.driving +
      scores.politeness +
      scores.punctuality) /
    4
  )
    .toFixed(1)
    .replace(".", ",");

  const hasMyReview = Boolean(data?.myReview);
  const showForm = data?.canReview && (!hasMyReview || isEditing);

  if (formOnly) {
    if (loading) return <p className="real-no-reviews">Загружаем форму оценки…</p>;
    if (!data) return null;
    return (
      <div className="real-reviews real-reviews-form-only">
        {showForm ? (
          <form className="real-review-form-box" onSubmit={handleSubmit}>
            <div className="real-review-form-header">
              <h4>
                {hasMyReview
                  ? "Редактирование вашей оценки"
                  : "Поставить оценку перевозчику"}
              </h4>
              <div className="real-review-overall-live">
                <Star size={15} fill="currentColor" />
                <span>Общий балл: {liveAverage} из 5</span>
              </div>
            </div>

            <div className="real-criteria-stack">
              {CRITERIA.map((criterion) => {
                const score = scores[criterion.key];
                return (
                  <div key={criterion.key} className="real-criterion-row">
                    <div className="real-criterion-title">
                      <span>{criterion.label}</span>
                      <span className="real-criterion-score-label">
                        {SCORE_LABELS[score]}
                      </span>
                    </div>
                    <StarRatingSelector
                      value={score}
                      label={criterion.label}
                      onChange={(newScore) =>
                        setScores((prev) => ({ ...prev, [criterion.key]: newScore }))
                      }
                    />
                  </div>
                );
              })}
            </div>

            <label className="real-review-textarea-label">
              <span>Ваш комментарий (по желанию)</span>
              <textarea
                rows={3}
                maxLength={2000}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Расскажите о впечатлениях: состояние автобуса, пунктуальность, общение с водителем и соблюдение маршрута..."
              />
              <span className="real-review-counter">{comment.length} / 2000</span>
            </label>

            <p style={{ margin: "2px 0 0", fontSize: "11px", color: "#8aa995", lineHeight: 1.5 }}>
              Нажимая кнопку, вы подтверждаете достоверность отзыва и даёте согласие на обработку персональных данных и публикацию отзыва в соответствии с{" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: "#a6ff6b", textDecoration: "underline" }}>
                Политикой конфиденциальности
              </a>.
            </p>

            <div className="real-review-form-actions">
              <button
                type="submit"
                className="real-review-submit-btn"
                disabled={busy}
              >
                <Star size={15} fill="currentColor" />
                {busy
                  ? "Сохраняем…"
                  : hasMyReview
                    ? "Обновить оценку"
                    : "Опубликовать отзыв"}
              </button>

              {hasMyReview && isEditing && (
                <button
                  type="button"
                  className="real-review-cancel-btn"
                  onClick={() => {
                    setIsEditing(false);
                    setError("");
                  }}
                  disabled={busy}
                >
                  Отмена
                </button>
              )}

              {hasMyReview && (
                <button
                  type="button"
                  className="real-review-delete-btn"
                  onClick={handleDelete}
                  disabled={busy}
                >
                  <Trash2 size={14} /> Удалить отзыв
                </button>
              )}
            </div>
          </form>
        ) : !data.isLoggedIn ? (
          <div className="real-review-auth-card">
            <div>
              <p>
                <b>Хотите оценить перевозчика?</b>
              </p>
              <p className="text-xs text-[#a3c3b2]">
                Оценки и отзывы могут оставлять зарегистрированные заказчики
                TransPort.
              </p>
            </div>
            <a
              href="/account?mode=login&role=customer"
              className="real-review-auth-link"
            >
              <LogIn size={15} /> Войти как заказчик <ArrowRight size={14} />
            </a>
          </div>
        ) : data.userRole === "carrier" ? (
          <div className="real-review-carrier-notice">
            Вы вошли в аккаунт перевозчика. Публиковать отзывы и оценки могут
            только заказчики.
          </div>
        ) : null}

        {error && (
          <p className="real-review-error" role="alert">
            <CircleAlert size={16} /> {error}
          </p>
        )}
        {message && (
          <p className="real-review-success" role="status">
            <CheckCircle2 size={16} /> {message}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="real-reviews">
      <div className="real-reviews-heading">
        <div className="real-reviews-heading-left">
          <MessageSquareText size={22} />
          <div>
            <h4>Оценки и отзывы заказчиков</h4>
            <small>
              Реальные оценки зарегистрированных пользователей TransPort по 4
              критериям
            </small>
          </div>
        </div>
        {data && data.count > 0 && (
          <div className="real-reviews-score-badge">
            <Star size={16} fill="currentColor" />
            <span>{data.averages.overall.toFixed(1).replace(".", ",")} из 5</span>
            <small>({data.count})</small>
          </div>
        )}
      </div>

      {loading && <p className="real-no-reviews">Загружаем оценки перевозчика…</p>}

      {data && (
        <>
          {/* Сводка по критериям */}
          {data.count > 0 && (
            <div className="real-rating-grid">
              {CRITERIA.map((criterion) => {
                const val = data.averages[criterion.key];
                return (
                  <div key={criterion.key} className="real-rating-card">
                    <span>{criterion.label}</span>
                    <strong>
                      <Star size={14} fill="currentColor" />
                      {val > 0 ? val.toFixed(1).replace(".", ",") : "—"}
                    </strong>
                  </div>
                );
              })}
            </div>
          )}

          {/* Список отзывов */}
          {data.reviews.length > 0 ? (
            <div className="real-review-list">
              {data.reviews.map((rev) => (
                <article
                  key={rev.id}
                  className={`real-review-item ${rev.isMine ? "is-mine" : ""}`}
                >
                  <div className="real-review-meta">
                    <div className="real-review-author">
                      <UserCheck size={16} className="text-[#a6ff6b]" />
                      <b>{rev.name}</b>
                      {rev.isMine && (
                        <span className="real-review-badge">Ваш отзыв</span>
                      )}
                    </div>
                    <time className="real-review-time">
                      {new Date(rev.createdAt).toLocaleDateString("ru-RU", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </time>
                  </div>

                  <div className="real-review-stars-row">
                    <span className="real-review-stars">
                      <Star size={14} fill="currentColor" />
                      {rev.overall.toFixed(1).replace(".", ",")}
                    </span>
                    <div className="real-review-scores-chips">
                      <span className="real-review-score-chip">
                        Чистота: <b>{rev.cleanliness}</b>
                      </span>
                      <span className="real-review-score-chip">
                        Вождение: <b>{rev.driving}</b>
                      </span>
                      <span className="real-review-score-chip">
                        Сервис: <b>{rev.politeness}</b>
                      </span>
                      <span className="real-review-score-chip">
                        Подача: <b>{rev.punctuality}</b>
                      </span>
                    </div>
                  </div>

                  {rev.comment && (
                    <p className="real-review-comment">{rev.comment}</p>
                  )}

                  {rev.isMine && !isEditing && (
                    <div className="mt-1 flex items-center gap-3">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#a6ff6b] hover:underline"
                        onClick={() => {
                          setIsEditing(true);
                          setMessage("");
                          setError("");
                        }}
                      >
                        <Edit3 size={13} /> Редактировать мою оценку
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-xs text-[#ffb8b0] hover:underline"
                        onClick={handleDelete}
                        disabled={busy}
                      >
                        <Trash2 size={13} /> Удалить отзыв
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="real-no-reviews">
              У этого перевозчика пока нет опубликованных оценок.
              {data.canReview
                ? " Вы можете стать первым, кто оценит качество поездки!"
                : " Войдите как заказчик, чтобы поставить первую оценку."}
            </p>
          )}

          {/* Форма отзыва или приглашение ко входу */}
          {showForm ? (
            <form className="real-review-form-box" onSubmit={handleSubmit}>
              <div className="real-review-form-header">
                <h4>
                  {hasMyReview
                    ? "Редактирование вашей оценки"
                    : "Поставить оценку перевозчику"}
                </h4>
                <div className="real-review-overall-live">
                  <Star size={15} fill="currentColor" />
                  <span>Общий балл: {liveAverage} из 5</span>
                </div>
              </div>

              <div className="real-criteria-stack">
                {CRITERIA.map((criterion) => {
                  const score = scores[criterion.key];
                  return (
                    <div key={criterion.key} className="real-criterion-row">
                      <div className="real-criterion-title">
                        <span>{criterion.label}</span>
                        <span className="real-criterion-score-label">
                          {SCORE_LABELS[score]}
                        </span>
                      </div>
                      <StarRatingSelector
                        value={score}
                        label={criterion.label}
                        onChange={(newScore) =>
                          setScores((prev) => ({ ...prev, [criterion.key]: newScore }))
                        }
                      />
                    </div>
                  );
                })}
              </div>

              <label className="real-review-textarea-label">
                <span>Ваш комментарий (по желанию)</span>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Расскажите о впечатлениях: состояние автобуса, пунктуальность, общение с водителем и соблюдение маршрута..."
                />
                <span className="real-review-counter">{comment.length} / 2000</span>
              </label>

              <p style={{ margin: "2px 0 0", fontSize: "11px", color: "#8aa995", lineHeight: 1.5 }}>
                Нажимая кнопку, вы подтверждаете достоверность отзыва и даёте согласие на обработку персональных данных и публикацию отзыва в соответствии с{" "}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: "#a6ff6b", textDecoration: "underline" }}>
                  Политикой конфиденциальности
                </a>.
              </p>

              <div className="real-review-form-actions">
                <button
                  type="submit"
                  className="real-review-submit-btn"
                  disabled={busy}
                >
                  <Star size={15} fill="currentColor" />
                  {busy
                    ? "Сохраняем…"
                    : hasMyReview
                      ? "Обновить оценку"
                      : "Опубликовать отзыв"}
                </button>

                {hasMyReview && isEditing && (
                  <button
                    type="button"
                    className="real-review-cancel-btn"
                    onClick={() => {
                      setIsEditing(false);
                      setError("");
                    }}
                    disabled={busy}
                  >
                    Отмена
                  </button>
                )}

                {hasMyReview && (
                  <button
                    type="button"
                    className="real-review-delete-btn"
                    onClick={handleDelete}
                    disabled={busy}
                  >
                    <Trash2 size={14} /> Удалить отзыв
                  </button>
                )}
              </div>
            </form>
          ) : !data.isLoggedIn ? (
            <div className="real-review-auth-card">
              <div>
                <p>
                  <b>Хотите оценить перевозчика?</b>
                </p>
                <p className="text-xs text-[#a3c3b2]">
                  Оценки и отзывы могут оставлять зарегистрированные заказчики
                  TransPort.
                </p>
              </div>
              <a
                href="/account?mode=login&role=customer"
                className="real-review-auth-link"
              >
                <LogIn size={15} /> Войти как заказчик <ArrowRight size={14} />
              </a>
            </div>
          ) : data.userRole === "carrier" ? (
            <div className="real-review-carrier-notice">
              Вы вошли в аккаунт перевозчика. Публиковать отзывы и оценки могут
              только заказчики.
            </div>
          ) : null}
        </>
      )}

      {error && (
        <p className="real-review-error" role="alert">
          <CircleAlert size={16} /> {error}
        </p>
      )}
      {message && (
        <p className="real-review-success" role="status">
          <CheckCircle2 size={16} /> {message}
        </p>
      )}
    </div>
  );
}
