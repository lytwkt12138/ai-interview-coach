/** 后端接口封装：页面只负责展示，URL/请求/错误翻译都收在这里 */

/**
 * 后端地址
 * --------------------------------------------------
 * 默认空字符串 = 用相对路径 /api/...
 *   · 开发期：Vite 的 server.proxy 把 /api 转发到 localhost:8000
 *   · 生产期：nginx 把 /api 转发到 api 容器
 * 这样浏览器永远只访问一个源，不存在跨域问题。
 * 需要直连别的后端时，用 VITE_API_BASE 覆盖。
 */
const API_BASE = import.meta.env.VITE_API_BASE ?? "";

/* ================= 出题 ================= */

export type QuestionRequest = {
  job_title: string;
  jd: string;
  count: number;
};

export type QuestionResponse = {
  questions: string[];
};

/* ================= 历史记录 ================= */

/** 对应后端 schemas.InterviewRead */
export type InterviewRecord = {
  id: number;
  job_title: string;
  jd: string;
  resume_summary: string;
  created_at: string;
};

/* ================= 通用错误 ================= */

type ValidationItem = {
  loc: (string | number)[];
  msg: string;
  type: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function formatValidation(items: ValidationItem[]): string {
  return items
    .map((item) => {
      const field = item.loc.slice(1).join(".");
      return `${field || "参数"}：${item.msg}`;
    })
    .join("；");
}

/** 统一的请求 + 错误处理，避免每个接口重复写一遍 */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError(
      "无法连接后端服务，请确认它已经启动（默认 http://localhost:8000）",
    );
  }

  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);

    if (
      response.status === 422 &&
      data &&
      typeof data === "object" &&
      "detail" in data &&
      Array.isArray((data as { detail: unknown }).detail)
    ) {
      throw new ApiError(
        formatValidation((data as { detail: ValidationItem[] }).detail),
        response.status,
      );
    }

    // 业务错误：后端用 {"detail": "面试记录不存在"} 这样的格式
    const detailMessage =
      data &&
      typeof data === "object" &&
      "detail" in data &&
      typeof (data as { detail: unknown }).detail === "string"
        ? (data as { detail: string }).detail
        : `请求失败（HTTP ${response.status}）`;

    throw new ApiError(detailMessage, response.status);
  }

  // 204 No Content：没有响应体，不能调 response.json()
  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

/** 生成面试题 */
export async function generateQuestions(
  payload: QuestionRequest,
): Promise<string[]> {
  const data = await request<QuestionResponse>("/api/ai/questions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return data.questions;
}

/** 列出历史记录（后端已按 id 倒序，新的在前） */
export async function listInterviews(): Promise<InterviewRecord[]> {
  return request<InterviewRecord[]>("/api/interviews");
}

/** 删除一条记录。成功时后端返回 204（无响应体） */
export async function deleteInterview(id: number): Promise<void> {
  await request<void>(`/api/interviews/${id}`, { method: "DELETE" });
}

/* ================= 评分与练习 ================= */

export type AnswerItem = {
  question: string;
  answer: string;
};

export type ScoreRequest = {
  job_title: string;
  jd: string;
  items: AnswerItem[];
};

export type ItemScore = {
  question: string;
  answer: string;
  score: number;
  comment: string;
};

export type ScoreResponse = {
  total_score: number;
  summary: string;
  items: ItemScore[];
};

export type PracticeRecord = {
  id: number;
  job_title: string;
  jd: string;
  items: ItemScore[];
  total_score: number;
  summary: string;
  created_at: string;
};

/** 提交答案，获取 AI 评分（不存库） */
export async function scoreAnswers(
  payload: ScoreRequest,
): Promise<ScoreResponse> {
  return request<ScoreResponse>("/api/ai/score", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

/** 保存一次练习（题目、答案、评分结果） */
export async function savePractice(payload: {
  job_title: string;
  jd: string;
  result: ScoreResponse;
}): Promise<PracticeRecord> {
  return request<PracticeRecord>("/api/practices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

/** 列出练习历史（新的在前） */
export async function listPractices(): Promise<PracticeRecord[]> {
  return request<PracticeRecord[]>("/api/practices");
}

/** 删除一条练习记录 */
export async function deletePractice(id: number): Promise<void> {
  await request<void>(`/api/practices/${id}`, { method: "DELETE" });
}
