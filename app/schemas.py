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