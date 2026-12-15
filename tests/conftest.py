import os

import pytest
from sqlmodel import Session, SQLModel, create_engine

from app.models.interview import Interview  # noqa: F401  ← 没它表不会注册

from sqlalchemy import text

from fastapi.testclient import TestClient

from app.db import get_session
from app.main import app

# 测试库地址：默认指向 interview_coach_test，可用环境变量覆盖（CI 里会用到）
TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://coach:coach_dev_pwd@db:5432/interview_coach_test",
)

# 测试专用引擎，和 app/db.py 里那个引擎完全独立
test_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)


@pytest.fixture(scope="session", autouse=True)
def create_tables():
    """整个测试会话开始时建表，结束时删表。"""
    SQLModel.metadata.create_all(test_engine)
    yield
    SQLModel.metadata.drop_all(test_engine)

def _truncate_all() -> None:
    """清空所有表并重置自增 id。"""
    with Session(test_engine) as session:
        session.exec(text("TRUNCATE TABLE interviews, practices RESTART IDENTITY CASCADE"))
        session.commit()


@pytest.fixture(autouse=True)
def clean_tables():
    """每个测试函数执行前清空数据，保证互不影响。"""
    _truncate_all()
    yield

def get_test_session():
    """测试版的数据会话：连测试库。"""
    with Session(test_engine) as session:
        yield session


@pytest.fixture()
def client():
    """测试客户端，自动把生产会话替换成测试会话。"""
    app.dependency_overrides[get_session] = get_test_session
    yield TestClient(app)
    app.dependency_overrides.clear()

from app.core.config import settings

@pytest.fixture(autouse=True)
def disable_real_llm(monkeypatch):
    """所有测试默认禁用真实 LLM：快、免费、结果确定。"""
    monkeypatch.setattr(settings, "llm_api_key", "")


@pytest.fixture(autouse=True)
def disable_rate_limit(monkeypatch):
    """所有测试默认关闭限流；限流测试会自己打开。"""
    monkeypatch.setattr(settings, "rate_limit_enabled", False)