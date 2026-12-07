FROM python:3.13-slim

WORKDIR /app

# 国内直连 PyPI 很慢，默认走清华镜像。
# 切回官方源：docker compose build --build-arg PIP_INDEX_URL=https://pypi.org/simple
ARG PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
        --index-url ${PIP_INDEX_URL} \
        --timeout 60 \
        --retries 5

COPY . .

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
