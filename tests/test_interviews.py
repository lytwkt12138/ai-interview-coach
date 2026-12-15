def make_payload(**overrides):
    """构造一份合法的请求体，可按需覆盖字段。"""
    data = {
        "job_title": "AI 全栈开发",
        "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。",
        "resume_summary": "会用 FastAPI 写接口，做过 Docker 容器化，正在学 React。",
    }
    data.update(overrides)
    return data

def test_create_interview_returns_201_and_persists(client):
    response = client.post("/api/interviews", json=make_payload())

    assert response.status_code == 201
    body = response.json()
    assert body["id"] == 1
    assert body["job_title"] == "AI 全栈开发"
    assert body["created_at"] is not None

    # 关键：再查一次，证明数据真的进了数据库（不是只在内存里）
    fetched = client.get(f"/api/interviews/{body['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["id"] == 1

def test_list_interviews_returns_newest_first(client):
    client.post("/api/interviews", json=make_payload(job_title="AI 全栈开发"))
    client.post("/api/interviews", json=make_payload(job_title="测试开发工程师"))

    response = client.get("/api/interviews")

    assert response.status_code == 200
    items = response.json()
    assert len(items) == 2
    assert items[0]["job_title"] == "测试开发工程师"
    assert items[1]["job_title"] == "AI 全栈开发"

def test_get_missing_interview_returns_404(client):
    response = client.get("/api/interviews/999")

    assert response.status_code == 404
    assert response.json()["detail"] == "面试记录不存在"

def test_create_interview_rejects_too_short_jd(client):
    response = client.post("/api/interviews", json=make_payload(jd="太短"))

    assert response.status_code == 422

def test_create_interview_reports_which_field_failed(client):
    response = client.post("/api/interviews", json=make_payload(jd="太短"))

    assert response.status_code == 422
    errors = {tuple(e["loc"]): e for e in response.json()["detail"]}
    assert ("body", "jd") in errors
    assert errors[("body", "jd")]["type"] == "string_too_short"


def test_delete_interview_returns_204_and_removes_record(client):
    created = client.post("/api/interviews", json=make_payload()).json()

    response = client.delete(f"/api/interviews/{created['id']}")

    assert response.status_code == 204
    assert client.get(f"/api/interviews/{created['id']}").status_code == 404


def test_delete_missing_interview_returns_404(client):
    response = client.delete("/api/interviews/999")

    assert response.status_code == 404
    assert response.json()["detail"] == "面试记录不存在"