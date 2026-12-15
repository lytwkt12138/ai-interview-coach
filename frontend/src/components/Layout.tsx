import { NavLink, Outlet } from "react-router-dom";

/** 导航项：end=true 表示只有精确匹配才高亮（用于首页 /） */
const NAV_ITEMS = [
  { to: "/", label: "出题", end: true },
  { to: "/practice", label: "答题", end: false },
  { to: "/history", label: "历史", end: false },
] as const;

export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* 顶部导航：sticky 让滚动时也可见 */}
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-6 px-4 py-3 sm:px-6">
          <span className="text-sm font-semibold tracking-tight text-slate-900">
            AI 面试陪练
          </span>

          <nav aria-label="主导航" className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  [
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-brand-50 text-brand-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                  ].join(" ")
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      {/* 页面内容由各页面通过 <Outlet /> 渲染 */}
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <Outlet />
      </main>

      <footer className="mx-auto w-full max-w-3xl px-4 pb-10 sm:px-6">
        <p className="border-t border-slate-200 pt-6 text-xs leading-relaxed text-slate-500">
          AI 生成内容仅供练习参考。题目由服务端调用大模型生成并缓存 1 小时。
        </p>
      </footer>
    </div>
  );
}
