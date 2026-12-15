import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError, generateQuestions } from "../lib/api";

/**
 * 出题页
 * --------------------------------------------------
 * 唯一主操作：「生成面试题」
 * 四种状态：idle 空态 / loading 骨架 / error 提示 / success 题目列表
 */

type Status = "idle" | "loading" | "success" | "error";

const SAMPLE_JD =
  "负责大模型应用的 Web 后端与前端开发：设计并实现高可用的 RESTful 接口，" +
  "完成 React 前端与流式输出的联调，参与 Docker 化与 CI/CD 流水线建设，" +
  "要求熟悉 Python、FastAPI、TypeScript，有测试意识。";

export default function GeneratePage() {
  const [jobTitle, setJobTitle] = useState("");
  const [jd, setJd] = useState("");
  const [count, setCount] = useState(3);

  const [questions, setQuestions] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const navigate = useNavigate();

  async function handleStartPractice() {
    const draft = {
      jobTitle: jobTitle.trim(),
      jd: jd.trim(),
      questions,
    };
    // 存到 localStorage：刷新页面/直接输网址也能恢复
    try {
      localStorage.setItem("practice:draft", JSON.stringify(draft));
    } catch {
      // 隐私模式等可能禁用 storage，忽略即可（路由 state 仍可工作）
    }
    navigate("/practice", { state: draft });
  }

  const isLoading = status === "loading";
  const canSubmit = jobTitle.trim().length >= 2 && jd.trim().length >= 10;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || isLoading) return;

    setStatus("loading");
    setErrorMessage("");

    try {
      const result = await generateQuestions({
        job_title: jobTitle.trim(),
        jd: jd.trim(),
        count,
      });
      setQuestions(result);
      setStatus("success");
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "发生未知错误，请重试",
      );
      setStatus("error");
    }
  }

  function handleFillSample() {
    setJobTitle("AI 全栈开发");
    setJd(SAMPLE_JD);
    setCount(3);
    setQuestions([]);
    setStatus("idle");
    setErrorMessage("");
  }

  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          出题
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
          粘贴目标岗位的职位描述，AI 会针对这份 JD 生成面试题。
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="space-y-2">
          <label
            htmlFor="job-title"
            className="block text-sm font-medium text-slate-700"
          >
            岗位名称
          </label>
          <input
            id="job-title"
            type="text"
            value={jobTitle}
            onChange={(event) => setJobTitle(event.target.value)}
            placeholder="例如：AI 全栈开发"
            disabled={isLoading}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <label
              htmlFor="jd"
              className="block text-sm font-medium text-slate-700"
            >
              职位描述（JD）
            </label>
            <span className="text-xs tabular-nums text-slate-500">
              {jd.trim().length} / 至少 10 字
            </span>
          </div>
          <textarea
            id="jd"
            rows={6}
            value={jd}
            onChange={(event) => setJd(event.target.value)}
            placeholder="把招聘网站上的职位描述整段粘贴进来，越具体生成的题越准"
            disabled={isLoading}
            className="w-full resize-y rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-500 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="count"
            className="block text-sm font-medium text-slate-700"
          >
            题目数量
          </label>
          <select
            id="count"
            value={count}
            onChange={(event) => setCount(Number(event.target.value))}
            disabled={isLoading}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 focus:outline-none disabled:bg-slate-50 sm:w-40"
          >
            {[1, 2, 3, 4, 5].map((value) => (
              <option key={value} value={value}>
                {value} 道
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={!canSubmit || isLoading}
            className="inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isLoading ? "正在生成…" : "生成面试题"}
          </button>
          <button
            type="button"
            onClick={handleFillSample}
            disabled={isLoading}
            className="text-sm font-medium text-slate-500 underline-offset-4 hover:text-slate-700 hover:underline disabled:text-slate-300"
          >
            填入示例 JD
          </button>
        </div>
      </form>

      <section aria-live="polite" aria-busy={isLoading} className="mt-8">
        {status === "idle" && <EmptyState />}
        {status === "loading" && <LoadingState />}
        {status === "error" && <ErrorState message={errorMessage} />}
        {status === "success" && (
          <QuestionList
            jobTitle={jobTitle.trim()}
            questions={questions}
            onStart={handleStartPractice}
          />
        )}
      </section>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center">
      <p className="text-sm font-medium text-slate-600">
        填好 JD 并点击「生成面试题」
      </p>
      <p className="mt-1 text-xs text-slate-500">
        生成后题目会显示在这里，你能看到它们和这份 JD 的对应关系
      </p>
    </div>
  );
}

function LoadingState() {
  return (
    <div>
      <p className="mb-4 text-sm text-slate-500">
        正在调用 AI 生成题目，通常需要 3~5 秒…
      </p>
      <ul className="space-y-3">
        {[0, 1, 2].map((index) => (
          <li
            key={index}
            className="animate-pulse rounded-lg border border-slate-200 bg-white p-4"
          >
            <div className="h-3 w-3/4 rounded bg-slate-200" />
            <div className="mt-2 h-3 w-1/2 rounded bg-slate-100" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-4 py-3"
    >
      <p className="text-sm font-medium text-red-800">生成失败</p>
      <p className="mt-1 text-sm leading-relaxed text-red-700">{message}</p>
    </div>
  );
}

function QuestionList({
  jobTitle,
  questions,
  onStart,
}: {
  jobTitle: string;
  questions: string[];
  onStart: () => void;
}) {
  return (
    <div>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">
          为你生成的面试题
        </h2>
        <span className="text-xs text-slate-500">{questions.length} 道</span>
      </div>

      <ol className="space-y-3">
        {questions.map((question, index) => (
          <li
            key={question}
            className="flex gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
          >
            <span className="mt-0 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold leading-none text-brand-700">
              {index + 1}
            </span>
            <p className="text-sm leading-relaxed text-slate-800">{question}</p>
          </li>
        ))}
      </ol>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">
          基于岗位「{jobTitle}」生成
        </p>
        <button
          type="button"
          onClick={onStart}
          className="inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          开始答题 →
        </button>
      </div>
    </div>
  );
}
