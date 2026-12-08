def make_question_payload(**overrides):
    data = {
        "job_title": "AI 全栈开发",
        "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。",
        "count": 2,
    }
    data.update(overrides)
    return data


def test_generate_questions_returns_requested_count(client):
    response = client.post("/api/ai/questions", json=make_question_payload(count=2))

    assert response.status_code == 200
    questions = response.json()["questions"]
    assert len(questions) == 2
    assert all(isinstance(q, str) and q.strip() for q in questions)


def test_generate_questions_returns_testing_questions_for_testing_role(client):
    response = client.post(
        "/api/ai/questions",
        json=make_question_payload(job_title="测试开发工程师"),
    )

    assert response.status_code == 200
    questions = response.json()["questions"]
    assert any("测试" in q for q in questions)


def test_generate_questions_rejects_too_many(client):
    response = client.post("/api/ai/questions", json=make_question_payload(count=11))

    assert response.status_code == 422


def test_generate_questions_rejects_short_jd(client):
    response = client.post("/api/ai/questions", json=make_question_payload(jd="太短"))

    assert response.status_code == 422