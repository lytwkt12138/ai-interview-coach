from datetime import datetime

from pydantic import BaseModel, Field


class InterviewCreate(BaseModel):
    """前端提交上来的数据：一次面试练习的输入"""

    job_title: str = Field(..., min_length=2, max_length=100, description="岗位名称")
    jd: str = Field(..., min_length=10, description="职位描述（JD）原文")
    resume_summary: str = Field(..., min_length=10, description="你的简历要点")


class InterviewRead(InterviewCreate):
    """返回给前端的数据：比输入多了 id 和时间"""

    id: int
    created_at: datetime
class QuestionRequest(BaseModel):
    """生成面试题的请求"""

    job_title: str = Field(..., min_length=2, max_length=100)
    jd: str = Field(..., min_length=10)
    count: int = Field(3, ge=1, le=10, description="生成几道题，1~10")


class QuestionResponse(BaseModel):
    questions: list[str]


class AnswerItem(BaseModel):
    """一道题 + 用户的回答"""

    question: str = Field(..., min_length=1, max_length=2000)
    answer: str = Field(..., min_length=1, max_length=5000)


class ScoreRequest(BaseModel):
    """AI 评分请求"""

    job_title: str = Field(..., min_length=2, max_length=100)
    jd: str = Field(..., min_length=10)
    items: list[AnswerItem] = Field(..., min_length=1, max_length=10)


class ItemScore(BaseModel):
    """单题评分结果"""

    question: str
    answer: str
    score: int = Field(..., ge=0, le=100)
    comment: str


class ScoreResponse(BaseModel):
    """AI 评分响应"""

    total_score: int = Field(..., ge=0, le=100)
    summary: str
    items: list[ItemScore]


class PracticeCreate(BaseModel):
    """保存一次练习（题目、答案、评分结果）"""

    job_title: str = Field(..., min_length=2, max_length=100)
    jd: str = Field(..., min_length=10)
    result: ScoreResponse


class PracticeRead(BaseModel):
    """返回给前端的练习记录"""

    id: int
    job_title: str
    jd: str
    items: list[ItemScore]
    total_score: int
    summary: str
    created_at: datetime