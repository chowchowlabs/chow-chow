FROM node:22-bookworm-slim AS studio
WORKDIR /build/studio
COPY website/assets/chow-chow-mark.svg website/assets/theme-tokens.css /build/website/assets/
COPY studio/patient-studio/package*.json patient-studio/
RUN npm ci --prefix patient-studio
COPY studio .
RUN CHOW_CHOW_HOSTED=1 npm run build --prefix patient-studio

FROM debian:bookworm-slim AS whisper
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /build
RUN curl -fsSL --retry 3 'https://huggingface.co/ggerganov/whisper.cpp/resolve/f281eb45af861ab5e5297d23694b7d46e090c02c/ggml-base-q5_1.bin' -o model.bin \
    && echo '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898  model.bin' | sha256sum -c -

FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY --from=whisper /build/model.bin /app/studio/public/whisper/base-q5_1.bin
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -M -u 10001 companion
ARG FOOD_GRAPH=0
RUN if [ "$FOOD_GRAPH" = "1" ]; then pip install --no-cache-dir ladybug==0.23.1; fi
COPY --from=studio /usr/local/bin/node /usr/local/bin/node
COPY --from=studio /build/studio/web/patient/studio /app/studio/public
COPY --from=studio /build/studio/web/inflammation /app/studio/web/inflammation
COPY --from=studio /build/studio/web/records.mjs /app/studio/web/
COPY --from=studio /build/studio/chow-chow-host /app/studio/chow-chow-host
COPY --from=studio /build/studio/patient-studio/*.mjs /app/studio/patient-studio/
COPY --from=studio /build/studio/patient-studio/library /app/studio/patient-studio/library
COPY --from=studio /build/studio/actions.mjs /app/studio/
COPY LICENSE NOTICE THIRD_PARTY_NOTICES.md /usr/share/doc/chow-chow/
COPY companion companion
COPY tests tests
USER companion
CMD ["gunicorn","--no-control-socket","--bind=0.0.0.0:8000","--workers=2","--threads=4","--timeout=100","companion.web:app"]
