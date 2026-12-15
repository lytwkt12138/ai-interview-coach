from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.models.interview import Interview
from app.schemas import InterviewCreate, InterviewRead

router = APIRouter(prefix="/api/interviews", tags=["interviews"])


@router.post("", response_model=InterviewRead, status_code=status.HTTP_201_CREATED)
def create_interview(
    payload: InterviewCreate,
    session: Session = Depends(get_session),
) -> Interview:
    """新建一条面试练习记录"""
    record = Interview(**payload.model_dump())
    session.add(record)      # 放进会话（此时还没落库）
    session.commit()         # 提交事务（此刻真正写入数据库）
    session.refresh(record)  # 从数据库重新读取（拿回 id 和 created_at）
    return record


@router.get("", response_model=list[InterviewRead])
def list_interviews(session: Session = Depends(get_session)) -> list[Interview]:
    """列出全部面试记录（新的在前）"""
    statement = select(Interview).order_by(Interview.id.desc())
    return list(session.exec(statement).all())


@router.get("/{interview_id}", response_model=InterviewRead)
def get_interview(
    interview_id: int,
    session: Session = Depends(get_session),
) -> Interview:
    """按 id 查询单条记录"""
    record = session.get(Interview, interview_id)
    if record is None:
        raise HTTPException(status_code=404, detail="面试记录不存在")
    return record


@router.delete("/{interview_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_interview(
    interview_id: int,
    session: Session = Depends(get_session),
) -> None:
    """按 id 删除一条记录。成功返回 204（无响应体）。"""
    record = session.get(Interview, interview_id)
    if record is None:
        raise HTTPException(status_code=404, detail="面试记录不存在")
    session.delete(record)
    session.commit()