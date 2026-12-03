import os

from sqlmodel import Session, SQLModel, create_engine

# 优先读环境变量（compose 里传的），本地直接跑时用默认值
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://coach:coach_dev_pwd@localhost:5432/interview_coach",
)

# echo=True 会把执行的 SQL 打印到日志——开发时非常有用
engine = create_engine(DATABASE_URL, echo=True, pool_pre_ping=True)


def init_db() -> None:
    """建表。生产环境要换成 Alembic 迁移，今天先用最简单的。"""
    SQLModel.metadata.create_all(engine)


def get_session():
    """FastAPI 依赖注入：每个请求拿一个会话，用完自动关闭。"""
    with Session(engine) as session:
        yield session