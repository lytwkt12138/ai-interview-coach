"""业务层异常，不依赖任何 Web 框架。

业务层只抛"业务语义"的错误（比如 AI 暂时不可用、参数非法），
由 router 层翻译成 HTTP 状态码。这样业务代码可以被 CLI、定时任务、测试直接复用。
"""


class BusinessError(ValueError):
    """业务层自己的异常类型。"""
