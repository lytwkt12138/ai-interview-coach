import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import {
  ApiError,
  savePractice,
  scoreAnswers,
  type PracticeRecord,
  type ScoreResponse,
} from "../lib/api";

/**
 * 答题页
 * --------------------------------------------------
 * 流程：接收出题页的题目 → 逐题作答 → 提交 AI 评分 → 展示结果 → 保存到历史
 * 题目来源优先级：路由 state（来自出题页） → localStorage（刷新/直接打开也能恢复）
 */

type Draft = {
  jobTitle: string;
  jd: string;
  questions: string[];
};

function isValidDraft(value: unknown): value is Draft {
  if (!value || typeof value !== "object") return false;
  const d = value as Partial<Draft>;
  return (
    typeof d.jobTitle === "string" &&
    typeof d.jd === "string" &&
    Array.isArray(d.questions) &&
    d.questions.length > 0 &&
    d.questions.every((q) => typeof q === "string")
  );
}

function loadDraft(state: unknown): Draft | null {
  if (isValidDraft(state)) return state;
  try {
    const raw = localStorage.getItem("practice:draft");
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export default function PracticePage() {
  const location = useLocation();
  const draft = useMemo(() => loadDraft(location.state), [location.state]);

  const [answers, setAnswers] = useState<string[]>(() =>
    draft ? draft.questions.map(() => "") : [],
  );
  const [result, setResult] = useState<ScoreResponse | null>(null);
  const [isScoring, setIsScoring] = useState(false);
  const [scoreError, setScoreError] = useState("");

  const [saved, setSaved] = useState<PracticeRecord | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  if (!draft) {
    return (
      <div>
        <header className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            答题
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
            还没有题目。先到「出题」页生成一套面试题，再回来作答。
          </p>
        </header>
        <Link
          to="/"
          className="inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          去出题
        </Link>
      </div>
    );
  }

  const canSubmit =
    answers.length === draft.questions.length &&
    answers.every((a) => a.trim().length > 0);

  async function handleScore(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !canSubmit || isScoring) return;

    setIsScoring(true);
    setScoreError("");
    try {
      const data = await scoreAnswers({
        job_title: draft.jobTitle,
        jd: draft.jd,
        items: draft.questions.map((question, index) => ({
          question,
          answer: answers[index].trim(),
        })),
      });
      setResult(data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setScoreError(
        error instanceof ApiError ? error.message : "评分失败，请稍后重试",
      );
    } finally {
      setIsScoring(false);
    }
  }

  async function handleSave() {
    if (!draft || !result || saved || isSaving) return;
    setIsSaving(true);
    setSaveError("");
    try {
      const record = await savePractice({
        job_title: draft.jobTitle,
        jd: draft.jd,
        result,
      });
      setSaved(record);
    } catch (error) {
      setSaveError(
        error instanceof ApiError ? error.message : "保存失败，请稍后重试",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function handleRetryAnswers() {
    setResult(null);
    setSaved(null);
    setScoreError("");
    setSaveError("");
  }

  /* ---------------- 已评分：展示结果 ---------------- */
  if (result) {
    return (
      <div>
        <header className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            评分结果
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            岗位：{draft.jobTitle}
          </p>
        </header>

        <section className="mb-6 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-4xl font-bold tabular-nums text-brand-700">
              {result.total_score}
            </span>
            <span className="text-sm text-slate-500">/ 100 总分</span>
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-700">
            {result.summary}
          </p>
        </section>

        <h2 className="mb-3 text-lg font-semibold text-slate-900">逐题评价</h2>
        <ol className="space-y-3">
          {result.items.map((item, index) => (
            <li
              key={item.question}
              className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium leading-relaxed text-slate-900">
                  {index + 1}. {item.question}
                </p>
                <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-brand-700">
                  {item.score} 分
                </span>
              </div>
              <p className="mt-3 whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm leading-relaxed text-slate-600">
                {item.answer}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-700">
                {item.comment}
              </p>
            </li>
          ))}
        </ol>

        {saveError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-700"
          >
            {saveError}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          {saved ? (
            <>
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
              >
                ✅ 已保存到历史记录（编号 {saved.id}）
              </div>
              <Link
                to="/history"
                className="inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
              >
                查看历史记录
              </Link>
            </>
          ) : (
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {isSaving ? "正在保存…" : "保存到历史记录"}
            </button>
          )}

          <button
            type="button"
            onClick={handleRetryAnswers}
            disabled={isSaving}
            className="text-sm font-medium text-slate-500 underline-offset-4 hover:text-slate-700 hover:underline disabled:text-slate-300"
          >
            修改答案重新评分
          </button>
        </div>
      </div>
    );
  }

  /* ---------------- 作答中：展示题目表单 ---------------- */
  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          答题
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
          岗位：{draft.jobTitle} · 共 {draft.questions.length} 题。全部作答后提交 AI 评分。
        </p>
      </header>

      <form onSubmit={handleScore} className="space-y-6">
        {draft.questions.map((question, index) => (
          <div
            key={question}
            className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
          >
            <label
              htmlFor={`answer-${index}`}
              className="block text-sm font-medium leading-relaxed text-slate-900"
            >
              {index + 1}. {question}
            </label>
            <textarea
              id={`answer-${index}`}
              rows={5}
              value={answers[index] ?? ""}
              onChange={(event) =>
                setAnswers((list) => {
                  const next = [...list];
                  next[index] = event.target.value;
                  return next;
                })
              }
              disabled={isScoring}
              placeholder="写下你的回答（尽量结合项目经验，说清思路和取舍）"
              className="mt-3 w-full resize-y rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>
        ))}

        {scoreError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-700"
          >
            {scoreError}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            {canSubmit ? "所有题目已作答，可以提交评分" : "请先回答全部题目"}
          </p>
          <button
            type="submit"
            disabled={!canSubmit || isScoring}
            className="inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isScoring ? "正在评分…" : "提交评分"}
          </button>
        </div>
      </form>
    </div>
  );
}
