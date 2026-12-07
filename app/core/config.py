from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """全部配置集中在这里，值来自环境变量或 .env 文件。"""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "dev"
    database_url: str = (
        "postgresql+psycopg://coach:coach_dev_pwd@localhost:5432/interview_coach"
    )

    # LLM 配置（不绑定任何厂商，全部由环境变量注入）
    llm_api_key: str = ""
    llm_base_url: str = ""
    llm_model: str = ""

    @property
    def llm_enabled(self) -> bool:
        """三项齐全才走真模型，否则自动降级 Mock。"""
        return bool(self.llm_api_key and self.llm_base_url and self.llm_model)


settings = Settings()
