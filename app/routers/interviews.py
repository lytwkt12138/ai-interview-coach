from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, status

from app.schemas import InterviewCreate, InterviewRead

router = APIRouter(prefix="/api/interviews", tags=["interviews"])

# 临时用内存存数据（明天换成 PostgreSQL）
_db: list[InterviewRead] = []
_next_id = 1


@router.post("", response_model=InterviewRead, status_code=status.HTTP_201_CREATED)
def create_interview(payload: InterviewCreate) -> InterviewRead:
    """新建一条面试练习记录"""
    global _next_id
    record = InterviewRead(
        id=_next_id,
        created_at=datetime.now(timezone.utc),
        **payload.model_dump(),
    )
    _db.append(record)
    _next_id += 1
    return record


@router.get("", response_model=list[InterviewRead])
def list_interviews() -> list[InterviewRead]:
    """列出全部面试记录"""
    return _db


@router.get("/{interview_id}", response_model=InterviewRead)
def get_interview(interview_id: int) -> InterviewRead:
    """按 id 查询单条记录"""
    for item in _db:
        if item.id == interview_id:
            return item
    raise HTTPException(status_code=404, detail="面试记录不存在")