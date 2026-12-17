/**
 * 答题草稿的持久化
 * --------------------------------------------------
 * 草稿只在"本次答题会话"内有效：
 *   - 存 sessionStorage（刷新保留；新标签页 / 关浏览器清空）
 *   - 带过期时间（默认 2 小时）：过期自动清理，避免第二天打开答题页还看到上次的题
 *   - 路由 state 也带时间戳：刷新 /practice 时浏览器会恢复 history.state，同样校验过期
 *   - 旧版本曾把草稿写进 localStorage（无过期时间）：加载时顺手清掉，避免旧残留继续展示
 */

export type PracticeDraft = {
  jobTitle: string;
  jd: string;
  questions: string[];
  savedAt: number;
  expiresAt: number;
};

const STORAGE_KEY = "practice:draft";

/** 草稿有效期：2 小时 */
export const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

type DraftContent = { jobTitle: string; jd: string; questions: string[] };

function hasValidContent(value: unknown): value is DraftContent {
  if (!value || typeof value !== "object") return false;
  const draft = value as Record<string, unknown>;
  return (
    typeof draft.jobTitle === "string" &&
    typeof draft.jd === "string" &&
    Array.isArray(draft.questions) &&
    draft.questions.length > 0 &&
    draft.questions.every((question) => typeof question === "string")
  );
}

function isFresh(value: unknown): value is PracticeDraft {
  if (!hasValidContent(value)) return false;
  const draft = value as Record<string, unknown>;
  return (
    typeof draft.savedAt === "number" &&
    typeof draft.expiresAt === "number" &&
    draft.expiresAt > Date.now()
  );
}

function toDraft(value: PracticeDraft): PracticeDraft {
  return {
    jobTitle: value.jobTitle,
    jd: value.jd,
    questions: value.questions,
    savedAt: value.savedAt,
    expiresAt: value.expiresAt,
  };
}

/** 清掉旧版本写入 localStorage 的无过期时间草稿 */
function clearLegacyDraft(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 隐私模式等可能禁用 storage，忽略
  }
}

/** 新建并保存草稿，返回带时间戳的对象供路由 state 使用 */
export function saveDraft(draft: DraftContent): PracticeDraft {
  const now = Date.now();
  const stored: PracticeDraft = {
    ...draft,
    savedAt: now,
    expiresAt: now + DRAFT_TTL_MS,
  };
  clearLegacyDraft();
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // 存不进去也能靠路由 state
  }
  return stored;
}

/** 读取草稿：先看路由 state，再看 sessionStorage；过期/非法一律视为没有 */
export function loadDraft(state: unknown): PracticeDraft | null {
  clearLegacyDraft();

  if (isFresh(state)) return toDraft(state);

  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isFresh(parsed)) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return toDraft(parsed);
  } catch {
    return null;
  }
}

/** 清空草稿（保存成功 / 放弃练习时调用） */
export function clearDraft(): void {
  clearLegacyDraft();
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略
  }
}
