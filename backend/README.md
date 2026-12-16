---
title: Fake Image Detection API
emoji: 🕵️
colorFrom: gray
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# Fake Image Detection API

Backend FastAPI untuk model Xception Real vs Fake (wajah FFHQ vs StyleGAN).
Akurasi test 96,32% (TTA flip horizontal + threshold 0,31 dari validasi),
standar tanpa TTA 94,98%, dari 6.000 gambar test.

## Endpoint

- `GET /health` — status server dan apakah model termuat.
- `POST /predict` — multipart form, field `file` (JPG/PNG/WebP, maks 10 MB).
  Respons: `{label, prob_fake, prob_real, confidence, threshold}`.

## Deploy ke Hugging Face Spaces

1. Buat Space baru: SDK **Docker**, template **Blank**, hardware CPU basic (gratis).
2. Upload isi folder `backend/` ini ke repo Space, **termasuk**
   `model_fake_detection_xception.keras` (194 MB — masuk Git LFS; kalau
   push lewat git, jalankan `git lfs track "*.keras"` dulu dan pastikan
   `.gitignore` di root proyek tidak memblokirnya, atau upload lewat web HF).
   Tanpa file model, `/health` melaporkan `model_unavailable` dan
   `/predict` menjawab 503; tidak ada prediksi mock.
3. Space build otomatis dari `Dockerfile`, API jalan di port 7860.
4. URL API = `https://<username>-<nama-space>.hf.space`
   (cek `GET /health` di browser). URL inilah yang diisi ke
   `NEXT_PUBLIC_API_URL` di frontend/Vercel.

Catatan: Space gratis bisa tidur saat tidak dipakai; request pertama
setelah tidur butuh waktu bangun + memuat model (±1 menit).

## Jalan lokal

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
# taruh model_fake_detection_xception.keras di folder ini, atau:
# MODEL_PATH=/path/ke/model.keras uvicorn main:app --port 8000
uvicorn main:app --port 8000
```

Env opsional: `MODEL_PATH`, `THRESHOLD` (default 0.31),
`CORS_ORIGINS` (default `*`, pisahkan koma untuk membatasi domain frontend).
