FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TF_CPP_MIN_LOG_LEVEL=2 \
    MODEL_PATH=/app/model_fake_detection_xception.keras \
    THRESHOLD=0.31

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py .
# File model (194 MB) ikut ter-copy bila ada di folder ini saat build.
# Di HF Spaces, upload model_fake_detection_xception.keras ke repo Space
# (Git LFS) sejajar dengan Dockerfile ini.
COPY . .

# HF Spaces menjalankan container sebagai user 1000.
RUN useradd -m -u 1000 appuser && chown -R appuser /app
USER appuser

EXPOSE 7860
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]
