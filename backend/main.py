"""API prediksi Fake Image Detection (Xception).

Preprocessing mengikuti notebook retrain persis:
RGB -> resize 299x299 (tf.image.resize) -> xception.preprocess_input ([-1, 1]),
lalu TTA: rata-rata probabilitas gambar asli + flip horizontal.
Label dataset: 0 = Real, 1 = Fake, jadi output sigmoid = probabilitas Fake.
Threshold 0,31 dipilih dari data validasi (bukan data test).
"""

import io
import os
import threading
from contextlib import asynccontextmanager

import numpy as np
import tensorflow as tf
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError

MODEL_PATH = os.environ.get("MODEL_PATH", "./model_fake_detection_xception.keras")
THRESHOLD = float(os.environ.get("THRESHOLD", "0.31"))
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
IMG_SIZE = (299, 299)
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}

# Tolak gambar raksasa (decompression bomb); foto wajah normal jauh di bawah ini.
Image.MAX_IMAGE_PIXELS = 25_000_000

@asynccontextmanager
async def lifespan(_app: FastAPI):
    _load_model()
    yield


app = FastAPI(title="Fake Image Detection API", version="1.0.0", lifespan=lifespan)

_cors = os.environ.get("CORS_ORIGINS", "*").strip()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _cors == "*" else [o.strip() for o in _cors.split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_model = None
_model_error: str | None = None
_predict_lock = threading.Lock()


def _load_model() -> None:
    global _model, _model_error
    if not os.path.isfile(MODEL_PATH):
        _model_error = f"File model tidak ditemukan di MODEL_PATH={MODEL_PATH}"
        print(f"[startup] {_model_error}")
        return
    try:
        _model = tf.keras.models.load_model(MODEL_PATH)
        # Warm-up sekali supaya request pertama tidak kena biaya inisialisasi graf.
        _model.predict(np.zeros((1, *IMG_SIZE, 3), dtype=np.float32), verbose=0)
        print(f"[startup] Model dimuat dari {MODEL_PATH}")
    except Exception as exc:  # server tetap hidup agar /health bisa melaporkan masalahnya
        _model_error = f"Gagal memuat model: {exc}"
        print(f"[startup] {_model_error}")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok" if _model is not None else "model_unavailable",
        "model_loaded": _model is not None,
        "model_path": MODEL_PATH,
        "threshold": THRESHOLD,
        "error": _model_error,
    }


def _prob_fake_tta(image: Image.Image) -> float:
    arr = tf.image.resize(np.asarray(image, dtype=np.float32), IMG_SIZE)
    flipped = tf.image.flip_left_right(arr)
    batch = tf.keras.applications.xception.preprocess_input(
        tf.stack([arr, flipped]).numpy()
    )
    with _predict_lock:
        probs = _model.predict(batch, verbose=0).ravel()
    return float(np.mean(probs))


@app.post("/predict")
async def predict(file: UploadFile = File(...)) -> dict:
    if _model is None:
        raise HTTPException(
            status_code=503,
            detail=_model_error or "Model belum dimuat di server.",
        )
    if file.content_type and file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Format tidak didukung. Unggah gambar JPG, PNG, atau WebP.",
        )

    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="File kosong.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Ukuran gambar melebihi 10 MB.")

    try:
        image = Image.open(io.BytesIO(data))
        if image.format not in ALLOWED_FORMATS:
            raise HTTPException(
                status_code=415,
                detail="Format tidak didukung. Unggah gambar JPG, PNG, atau WebP.",
            )
        image = image.convert("RGB")
        image.load()
    except HTTPException:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
        raise HTTPException(
            status_code=400, detail="File tidak bisa dibaca sebagai gambar yang valid."
        )

    prob_fake = min(max(_prob_fake_tta(image), 0.0), 1.0)
    prob_real = 1.0 - prob_fake
    label = "Fake" if prob_fake >= THRESHOLD else "Real"

    return {
        "label": label,
        "prob_fake": round(prob_fake, 6),
        "prob_real": round(prob_real, 6),
        "confidence": round(prob_fake if label == "Fake" else prob_real, 6),
        "threshold": THRESHOLD,
    }
