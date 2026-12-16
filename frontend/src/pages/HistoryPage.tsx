import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  ApiError,
  deletePractice,
  listPractices,
  type PracticeRecord,
} from "../lib/api";

/**
 * 历史页（练习记录）
 * --------------------------------------------------
 * 数据源：GET /api/practices
 * 每条显示：岗位、时间、总分、整体评价；可展开看逐题答案与评语；可删除
 */

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
});

type LoadState = "loading" | "error" | "ready";

export default function HistoryPage() {
  const [records, setRecords] = useState<PracticeRecord[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setState("loading");
      try {
        const data = await listPractices();
        if (cancelled) return;
        setRecords(data);
        setState("ready");
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(
          error instanceof ApiError ? error.message : "加载失败，请稍后重试",
        );
        setState("error");
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleDelete(record: PracticeRecord) {
    const confirmed = window.confirm(
      `删除「${record.job_title}」这次练习记录？此操作不可撤销。`,
    );
    if (!confirmed) return;

    setDeletingId(record.id);
    setActionError("");
    try {
      await deletePractice(record.id);
      setRecords((list) => list.filter((item) => item.id !== record.id));
    } catch (error) {
      setActionError(
        error instanceof ApiError ? error.message : "删除失败，请稍后重试",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          历史记录
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
          每次练习的评分结果都在这里，点开可以回看你的答案和评语。
        </p>
      </header>

      {actionError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-700"
        >
          {actionError}
        </div>
      )}

      {state === "loading" && <LoadingState />}
      {state === "error" && <ErrorState message={errorMessage} />}
      {state === "ready" && records.length === 0 && <EmptyState />}
      {state === "ready" && records.length > 0 && (
        <RecordList
          records={records}
          onDelete={handleDelete}
          deletingId={deletingId}
        />
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <ul className="space-y-3">
      {[0, 1].map((index) => (
        <li
          key={index}
          className="animate-pulse rounded-lg border border-slate-200 bg-white p-4"
        >
          <div className="h-3 w-1/3 rounded bg-slate-200" />
          <div className="mt-3 h-3 w-3/4 rounded bg-slate-100" />
        </li>
      ))}
    </ul>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-4 py-3"
    >
      <p className="text-sm font-medium text-red-800">加载失败</p>
      <p className="mt-1 text-sm leading-relaxed text-red-700">{message}</p>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center">
      <p className="text-sm font-medium text-slate-600">还没有练习记录</p>
      <p className="mt-1 text-xs text-slate-500">
        去「出题」页生成题目，答题并评分后保存，就会出现在这里
      </p>
      <Link
        to="/"
        className="mt-4 inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
      >
        去出题
      </Link>
    </div>
  );
}

function RecordList({
  records,
  onDelete,
  deletingId,
}: {
  records: PracticeRecord[];
  onDelete: (record: PracticeRecord) => void;
  deletingId: number | null;
}) {
  return (
    <div>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">全部记录</h2>
        <span className="text-xs text-slate-500">{records.length} 条</span>
      </div>

      <ul className="space-y-3">
        {records.map((record, index) => (
          <RecordItem
            key={record.id}
            record={record}
            position={index + 1}
            onDelete={onDelete}
            deleting={deletingId === record.id}
          />
        ))}
      </ul>
    </div>
  );
}

function RecordItem({
  record,
  position,
  onDelete,
  deleting,
}: {
  record: PracticeRecord;
  position: number;
  onDelete: (record: PracticeRecord) => void;
  deleting: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = `practice-details-${record.id}`;

  return (
    <li className="rounded-lg border border-slate-200 bg-white shadow-sm transition-colors hover:border-slate-300">
      <div className="p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            {record.job_title}
          </h3>
          <time dateTime={record.created_at} className="text-xs text-slate-500">
            {dateFormatter.format(new Date(record.created_at))}
          </time>
        </div>

        <div className="mt-2 flex flex-wrap items-baseline gap-2">
          <span className="text-xs font-medium tabular-nums text-slate-500">
            第 {position} 条
          </span>
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-700">
            总分 {record.total_score}
          </span>
          <span className="text-xs text-slate-500">
            共 {record.items.length} 题
          </span>
        </div>

        <p
          className={
            expanded
              ? "mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700"
              : "mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600"
          }
        >
          {record.summary}
        </p>

        <div className="mt-3 flex items-center justify-between gap-3">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((value) => !value)}
            className="inline-flex items-center gap-1 rounded text-xs font-medium text-brand-700 underline-offset-4 hover:text-brand-800 hover:underline focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            {expanded ? "收起详情" : "查看详情"}
            <span aria-hidden="true">{expanded ? "↑" : "↓"}</span>
          </button>

          <button
            type="button"
            onClick={() => onDelete(record)}
            disabled={deleting}
            className="rounded text-xs font-medium text-red-600 underline-offset-4 hover:text-red-700 hover:underline focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          >
            {deleting ? "删除中…" : "删除"}
          </button>
        </div>

        {expanded && (
          <div id={panelId} className="mt-3 space-y-3 rounded-md bg-slate-50 p-3">
            <div>
              <p className="text-xs font-medium text-slate-500">职位描述（JD）</p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {record.jd}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">
                整体评价
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {record.summary}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">逐题答案与评语</p>
              <ol className="mt-2 space-y-3">
                {record.items.map((item, index) => (
                  <li
                    key={item.question}
                    className="rounded-md border border-slate-200 bg-white p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium leading-relaxed text-slate-900">
                        {index + 1}. {item.question}
                      </p>
                      <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-700">
                        {item.score} 分
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">
                      {item.answer}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-slate-700">
                      {item.comment}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <p className="text-xs text-slate-500">
              记录编号：#{record.id}（数据库主键；删除记录后编号可能不连续）
            </p>
          </div>
        )}
      </div>
    </li>
  );
}
