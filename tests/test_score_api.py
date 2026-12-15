def make_score_payload(**overrides):
    data = {
        "job_title": "AI 全栈开发",
        "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。",
        "items": [
            {
                "question": "请介绍 FastAPI 的路由机制",
                "answer": "FastAPI 用 APIRouter 注册路由，支持依赖注入和自动生成接口文档。",
            },
            {
                "question": "如何设计高并发接口？",
                "answer": "用异步 IO、连接池、缓存和限流，并通过压测验证瓶颈。",
            },
        ],
    }
    data.update(overrides)
    return data


def test_score_returns_total_and_per_item(client):
    response = client.post("/api/ai/score", json=make_score_payload())

    assert response.status_code == 200
    body = response.json()
    assert 0 <= body["total_score"] <= 100
    assert body["summary"]
    assert len(body["items"]) == 2
    for item in body["items"]:
        assert 0 <= item["score"] <= 100
        assert item["comment"]
        assert item["question"]


def test_score_rejects_empty_items(client):
    response = client.post("/api/ai/score", json=make_score_payload(items=[]))

    assert response.status_code == 422


def test_score_rejects_empty_answer(client):
    payload = make_score_payload()
    payload["items"][0]["answer"] = ""

    response = client.post("/api/ai/score", json=payload)

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail[0]["loc"] == ["body", "items", 0, "answer"]
