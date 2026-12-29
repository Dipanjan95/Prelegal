# Build the frontend, which reads the agreements from ../documents and ../templates.
FROM node:24-slim AS frontend
WORKDIR /app/frontend
ENV NEXT_TELEMETRY_DISABLED=1
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY documents /app/documents
COPY templates /app/templates
COPY frontend ./
RUN npm run build

# Serve it, and the API, from the backend.
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/uv
WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 UV_NO_CACHE=1 UV_PYTHON_DOWNLOADS=never
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev
COPY backend/app ./app
COPY documents /app/documents
COPY --from=frontend /app/frontend/out /app/static

# The copied files keep their permissions, which may only let their owner in.
RUN chmod -R a+rX app /app/documents /app/static \
  && useradd --system prelegal \
  && install -d -o prelegal /app/data
USER prelegal
ENV PRELEGAL_STATIC_DIR=/app/static PRELEGAL_DATABASE_PATH=/app/data/prelegal.db

EXPOSE 8000
HEALTHCHECK --start-period=30s --start-interval=1s CMD [".venv/bin/python", "-c", \
  "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/api/health')"]
# Use one process only, because each one recreates the database when it starts.
CMD [".venv/bin/uvicorn", "--factory", "app.main:create_app", "--host", "0.0.0.0"]
