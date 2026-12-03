from fastapi import APIRouter

from app.schemas import QuestionRequest, QuestionResponse
from app.services import ai

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.post("/questions", response_model=QuestionResponse)
def create_questions(payload: QuestionRequest) -> QuestionResponse:
    """生成面试题（业务逻辑在 services/ai.py）"""
    questions = ai.generate_questions(
        job_title=payload.job_title,
        jd=payload.jd,
        count=payload.count,
    )
    return QuestionResponse(questions=questions)