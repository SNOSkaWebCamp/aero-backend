FROM python:3.12-slim
LABEL authors="artemka"

RUN groupadd -r appuser && useradd -r -m -g appuser appuser

COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv

WORKDIR /code
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY . .

RUN chown -R appuser:appuser /code

ENV PATH="/code/.venv/bin:$PATH"
USER appuser

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
