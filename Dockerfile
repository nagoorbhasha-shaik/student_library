FROM node:22-bookworm-slim AS frontend-build
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/index.html ./
COPY frontend/src ./src
RUN npm run build

FROM python:3.14-slim
WORKDIR /app
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/main.py backend/auth.py backend/web.py ./backend/
COPY --from=frontend-build /build/dist ./frontend/dist
EXPOSE 10000
CMD ["sh", "-c", "exec python -m uvicorn backend.web:app --host 0.0.0.0 --port ${PORT:-10000}"]
