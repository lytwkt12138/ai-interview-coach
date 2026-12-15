from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.models.practice import Practice
from app.schemas import PracticeCreate, PracticeRead

router = APIRouter(prefix="/api/practices", tags=["practices"])


@router.post("", response_model=PracticeRead, status_code=status.HTTP_201_CREATED)
def create_practice(
    payload: PracticeCreate,
    session: Session = Depends(get_session),
) -> Practice:
    """保存一次练习（题目、答案、评分结果）"""
    record = Practice(
        job_title=payload.job_title,
        jd=payload.jd,
        items=[item.model_dump() for item in payload.result.items],
        total_score=payload.result.total_score,
        summary=payload.result.summary,
    )
    session.add(record)
    session.commit()
    session.refresh(record)
    return record


@router.get("", response_model=list[PracticeRead])
def list_practices(session: Session = Depends(get_session)) -> list[Practice]:
    """列出全部练习记录（新的在前）"""
    statement = select(Practice).order_by(Practice.id.desc())
    return list(session.exec(statement).all())


@router.get("/{practice_id}", response_model=PracticeRead)
def get_practice(
    practice_id: int,
    session: Session = Depends(get_session),
) -> Practice:
    """按 id 查询一条练习记录"""
    record = session.get(Practice, practice_id)
    if record is None:
        raise HTTPException(status_code=404, detail="练习记录不存在")
    return record


@router.delete("/{practice_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_practice(
    practice_id: int,
    session: Session = Depends(get_session),
) -> None:
    """按 id 删除一条练习记录。成功返回 204。"""
    record = session.get(Practice, practice_id)
    if record is None:
        raise HTTPException(status_code=404, detail="练习记录不存在")
    session.delete(record)
    session.commit()
