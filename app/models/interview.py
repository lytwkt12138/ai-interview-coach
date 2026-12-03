from datetime import datetime, timezone

from sqlmodel import Field, SQLModel


class Interview(SQLModel, table=True):
    """面试练习记录表"""

    __tablename__ = "interviews"

    id: int | None = Field(default=None, primary_key=True)
    job_title: str = Field(index=True, max_length=100)
    jd: str
    resume_summary: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))