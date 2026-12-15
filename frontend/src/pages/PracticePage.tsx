import { Link } from "react-router-dom";

/**
 * 答题页（Day 1 占位）
 * --------------------------------------------------
 * Day 2 会有后端 POST /api/ai/score
 * Day 3 这里会变成：逐题作答 → 提交 → 显示分数与改进建议
 */

export default function PracticePage() {
  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          答题
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
          逐题写下你的答案并提交，AI 会给出分数和改进建议。
        </p>
      </header>

      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-medium text-slate-700">这一页正在建设中</p>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          后端还需要一个评分接口（<code>POST /api/ai/score</code>）。
          完成后你会在这里看到：题目 → 作答框 → 提交 → 总分与逐题建议。
        </p>

        <ul className="mt-4 space-y-2 text-sm text-slate-500">
          <li>· 评分维度：总分（0~100）+ 每题得分 + 文字建议</li>
          <li>· 每次练习会保存到数据库，可在「历史」里回看</li>
          <li>· 评分走真实的 LLM，配置缺失时自动降级为本地 Mock</li>
        </ul>

        <Link
          to="/"
          className="mt-6 inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          先去出题
        </Link>
      </div>
    </div>
  );
}
