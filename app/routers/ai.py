from fastapi import APIRouter, Depends, HTTPException

from app.core.exceptions import BusinessError
from app.core.rate_limit import rate_limit_for
from app.schemas import (
    QuestionRequest,
    QuestionResponse,
    ScoreRequest,
    ScoreResponse,
)
from app.services import ai, scoring

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.post(
    "/questions",
    response_model=QuestionResponse,
    dependencies=[Depends(rate_limit_for("questions"))],
)
def create_questions(payload: QuestionRequest) -> QuestionResponse:
    """生成面试题（业务逻辑在 services/ai.py）"""
    try:
        questions = ai.generate_questions(
            job_title=payload.job_title,
            jd=payload.jd,
            count=payload.count,
        )
    except BusinessError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return QuestionResponse(questions=questions)


@router.post(
    "/score",
    response_model=ScoreResponse,
    dependencies=[Depends(rate_limit_for("score"))],
)
def create_score(payload: ScoreRequest) -> ScoreResponse:
    """逐题评分（业务逻辑在 services/scoring.py）"""
    try:
        return scoring.score_answers(
            job_title=payload.job_title,
            jd=payload.jd,
            items=payload.items,
        )
    except BusinessError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
