import pytest

from app.services.ai import BusinessError, generate_questions


def test_returns_exact_count():
    result = generate_questions("AI 全栈开发", "负责后端开发与联调", 1)

    assert len(result) == 1


def test_testing_role_gets_testing_questions():
    result = generate_questions("测试开发工程师", "负责自动化测试体系建设", 3)

    assert any("测试" in q for q in result)


def test_zero_count_raises_business_error():
    with pytest.raises(BusinessError):
        generate_questions("AI 全栈开发", "负责后端开发与联调", 0)