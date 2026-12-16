def make_practice_payload(**overrides):
    data = {
        "job_title": "AI 全栈开发",
        "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。",
        "result": {
            "total_score": 85,
            "summary": "整体回答不错，建议补充具体案例。",
            "items": [
                {
                    "question": "请介绍 FastAPI 的路由机制",
                    "answer": "用 APIRouter 注册路由。",
                    "score": 85,
                    "comment": "表述清楚。",
                }
            ],
        },
    }
    data.update(overrides)
    return data


def test_create_practice_returns_201_and_persists(client):
    response = client.post("/api/practices", json=make_practice_payload())

    assert response.status_code == 201
    body = response.json()
    assert body["id"] == 1
    assert body["total_score"] == 85
    assert body["items"][0]["score"] == 85

    fetched = client.get("/api/practices/1")
    assert fetched.status_code == 200
    assert fetched.json()["summary"] == "整体回答不错，建议补充具体案例。"


def test_list_practices_returns_newest_first(client):
    client.post("/api/practices", json=make_practice_payload(job_title="岗位A"))
    client.post("/api/practices", json=make_practice_payload(job_title="岗位B"))

    response = client.get("/api/practices")

    assert response.status_code == 200
    items = response.json()
    assert len(items) == 2
    assert items[0]["job_title"] == "岗位B"


def test_get_missing_practice_returns_404(client):
    response = client.get("/api/practices/999")

    assert response.status_code == 404
    assert response.json()["detail"] == "练习记录不存在"


def test_delete_practice_returns_204_and_removes_record(client):
    created = client.post("/api/practices", json=make_practice_payload()).json()

    response = client.delete(f"/api/practices/{created['id']}")

    assert response.status_code == 204
    assert client.get(f"/api/practices/{created['id']}").status_code == 404


def test_delete_missing_practice_returns_404(client):
    response = client.delete("/api/practices/999")

    assert response.status_code == 404
    assert response.json()["detail"] == "练习记录不存在"


def test_deleted_ids_are_not_reused(client):
    """数据库自增主键不会被复用：删除后新记录的 id 继续往上走。

    这条测试记录的是 PostgreSQL 的行为，避免以后有人误以为
    “列表里第几条就该是 id 几”，把主键当成列表序号去“修复”。
    """
    first = client.post("/api/practices", json=make_practice_payload()).json()
    second = client.post("/api/practices", json=make_practice_payload()).json()
    assert (first["id"], second["id"]) == (1, 2)

    client.delete(f"/api/practices/{first['id']}")

    third = client.post("/api/practices", json=make_practice_payload()).json()
    assert third["id"] == 3
    assert client.get("/api/practices").json()[0]["id"] == 3
