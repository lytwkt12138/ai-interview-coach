import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError, deleteInterview, listInterviews, type InterviewRecord } from "../lib/api";

/**
 * 历史页（Day 1 版本 + 可展开详情）
 * --------------------------------------------------
 * 数据源：GET /api/interviews
 * 状态：loading / error / empty / list
 * 交互：点击「查看完整 JD」展开完整内容与简历要点
 */

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
});

type LoadState = "loading" | "error" | "ready";

export default function HistoryPage() {
  const [records, setRecords] = useState<InterviewRecord[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState("");

  async function handleDelete(record: InterviewRecord) {
    const confirmed = window.confirm(
      `删除「${record.job_title}」这条记录？此操作不可撤销。`,
    );
    if (!confirmed) return;

    setDeletingId(record.id);
    setActionError("");
    try {
      await deleteInterview(record.id);
      setRecords((list) => list.filter((item) => item.id !== record.id));
    } catch (error) {
      setActionError(
        error instanceof ApiError ? error.message : "删除失败，请稍后重试",
      );
    } finally {
      setDeletingId(null);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setState("loading");
      try {
        const data = await listInterviews();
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

  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          历史记录
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
          这里保存你每次练习的岗位与 JD，点开可以看完整内容。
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
        去「出题」页粘贴一份 JD，开始第一次练习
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
  records: InterviewRecord[];
  onDelete: (record: InterviewRecord) => void;
  deletingId: number | null;
}) {
  return (
    <div>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">全部记录</h2>
        <span className="text-xs text-slate-500">{records.length} 条</span>
      </div>

      <ul className="space-y-3">
        {records.map((record) => (
          <RecordItem
            key={record.id}
            record={record}
            onDelete={onDelete}
            deleting={deletingId === record.id}
          />
        ))}
      </ul>
    </div>
  );
}

/** 单条记录：默认折叠（JD 截两行），点按钮展开完整内容 */
function RecordItem({
  record,
  onDelete,
  deleting,
}: {
  record: InterviewRecord;
  onDelete: (record: InterviewRecord) => void;
  deleting: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = `record-details-${record.id}`;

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

        <p
          className={
            expanded
              ? "mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700"
              : "mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600"
          }
        >
          {record.jd}
        </p>

        <div className="mt-3 flex items-center justify-between gap-3">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((value) => !value)}
            className="inline-flex items-center gap-1 rounded text-xs font-medium text-brand-700 underline-offset-4 hover:text-brand-800 hover:underline focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            {expanded ? "收起" : "查看完整 JD"}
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
          <div
            id={panelId}
            className="mt-3 space-y-3 rounded-md bg-slate-50 p-3"
          >
            <div>
              <p className="text-xs font-medium text-slate-500">简历要点</p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {record.resume_summary}
              </p>
            </div>
            <p className="text-xs text-slate-500">记录 ID：{record.id}</p>
          </div>
        )}
      </div>
    </li>
  );
}
