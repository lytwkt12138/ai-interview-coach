from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class Practice(SQLModel, table=True):
    """一次完整的练习：题目、答案、AI 评分结果。

    items 存 JSON 数组，每项形如：
      {"question": "...", "answer": "...", "score": 80, "comment": "..."}
    问题 + 答案 + 评分天然是"一次提交的一组数据"，用 JSON 列存最直观。
    """

    __tablename__ = "practices"

    id: int | None = Field(default=None, primary_key=True)
    job_title: str = Field(index=True, max_length=100)
    jd: str
    items: list[dict[str, Any]] = Field(sa_column=Column(JSON))
    total_score: int = Field(default=0, ge=0, le=100)
    summary: str = ""
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
