"""AI 相关业务逻辑。

注意：这个文件里没有 request、没有 response、没有 HTTP 状态码。
它只是"给输入，返回结果"的纯函数——所以它能被复用、被单元测试。
"""


def generate_questions(job_title: str, jd: str, count: int = 3) -> list[str]:
    """根据岗位和 JD 生成面试题。

    TODO: 目前是假数据，明天接入真实 LLM。
    """
    topics = [f"{job_title} 的核心职责是什么？", "你如何设计高并发下的接口？", "讲一个你解决过的最难的问题"]
    return topics[:count]