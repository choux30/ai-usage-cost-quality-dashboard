FROM node:24-bookworm-slim AS web
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG READER_KEY
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv/backend
COPY backend/ ./
RUN pip install --no-cache-dir . && useradd -m relay
COPY --from=web /build/dist /srv/frontend/dist
USER relay
EXPOSE 8000
CMD ["python","-m","uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
