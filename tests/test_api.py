def test_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"

def test_root_returns_welcome(client):
    response = client.get("/")
    body = response.json()
    assert response.status_code == 200
    assert body["message"] == "欢迎使用 AI 面试陪练平台"