# Fake Image Detection — Demo Live

Web demo model Xception untuk membedakan wajah **Real** (foto FFHQ) dan
**Fake** (hasil generate StyleGAN). Upload / foto pakai kamera → pangkas →
dapat label + probabilitas.

**Arsitektur: prediksi jalan di browser pengunjung** (TensorFlow.js).
Tidak ada server model: Hugging Face Docker Space sekarang berbayar,
jadi model dikonversi ke TFJS dan web-nya cukup di-deploy ke Vercel saja.
Gambar pengunjung tidak pernah dikirim ke server mana pun.

**Hasil retrain (16 Des 2026, Colab GPU T4):**

| Metrik | Nilai |
|---|---|
| Akurasi test final (TTA flip + threshold 0,31 dari validasi) | **96,32%** |
| Akurasi test standar (threshold 0,5, tanpa TTA) | 94,98% |
| Confusion matrix (6.000 test) | Real benar 2.894 · Real→Fake 106 · Fake→Real 115 · Fake benar 2.885 |

Dataset: subset seimbang 40.000 gambar (20rb Real + 20rb Fake) dari
140K Real and Fake Faces, split stratified 70/15/15. Xception transfer
learning: feature extraction 4 epoch + fine-tuning 60 layer terakhir.

> Keterbatasan: model ini membedakan wajah StyleGAN vs foto FFHQ.
> Bukan detektor deepfake umum.

## Ukuran download model (jujur)

Model TFJS hasil konversi + kuantisasi float16: **±41,9 MB**
(`frontend/public/model/model.json` + 10 shard `.bin`).
Pengunjung mengunduhnya otomatis sekali saat halaman dibuka
(status progres tampil di halaman), lalu tersimpan di cache browser
untuk kunjungan berikutnya. Di koneksi lambat / HP kentang, muat
pertama dan prediksi bisa terasa berat — itu trade-off tanpa server.

Model bisa juga di-host di repo model Hugging Face (gratis) dan
diarahkan lewat env `NEXT_PUBLIC_MODEL_URL` (lihat
`frontend/.env.example`); bawaan-nya memakai file di `public/model/`.

## Struktur

```
fake-image-live-app/
├── frontend/   Next.js App Router + TypeScript + Tailwind + TFJS (deploy: Vercel)
│   ├── public/model/        model TFJS float16 (±41,9 MB)
│   └── src/
│       ├── app/page.tsx     UI B-2 biru grid elektrik + kamera + crop
│       └── lib/model.ts     muat model + inferensi browser (TTA, thr 0,31)
└── backend/    FastAPI + TensorFlow — OPSIONAL / ARSIP
    ├── main.py              API lama, tidak dipakai frontend lagi
    └── model_fake_detection_xception.keras   model asli 194 MB (gitignored)
```

## Jalan lokal

```bash
cd frontend
npm install
npm run dev    # http://localhost:3000
```

Tidak perlu backend, tidak perlu env apa pun. Kamera butuh
HTTPS/localhost (di Vercel otomatis HTTPS).

## Deploy (Vercel saja)

1. Push repo ke GitHub. Catatan: folder `frontend/public/model/`
   (±41,9 MB, shard maks 4 MB per file) ikut ter-push biasa —
   di bawah batas 100 MB/file GitHub, tidak perlu Git LFS.
   Model `.keras` 194 MB tetap gitignored, jangan dipush.
2. Import ke Vercel, Root Directory = `frontend`, deploy.
   Tidak ada env wajib.
3. Selesai: buka URL Vercel, tunggu model termuat, upload wajah, pindai.

## Cara prediksi di browser

Preprocessing persis notebook: RGB → resize 299×299 → normalisasi
Xception `preprocess_input` ([-1, 1]) → TTA rata-rata probabilitas
gambar asli + flip horizontal → label Fake bila `prob_fake >= 0,31`
(threshold dipilih dari data validasi).

Konversi model: `.keras` (Keras 3) → arsitektur dibangun ulang dengan
tf_keras (Keras 2) tanpa layer augmentasi (tidak aktif saat inferensi),
bobot ditransfer per layer (paritas Python: selisih maks 7e-10) →
`tensorflowjs` LayersModel kuantisasi float16. `model.json` dipatch
menghapus field `kernel_initializer/regularizer/constraint` pada
SeparableConv2D agar termuat di TFJS 4.22. Verifikasi Node TFJS vs
Python pada gambar uji sintetis yang sama: 0,008502 vs 0,008515
(selisih 1,3e-5, efek kuantisasi float16).

## Backend FastAPI (arsip)

Folder `backend/` dipertahankan sebagai referensi API Python lama
(`GET /health`, `POST /predict`). Frontend tidak lagi memanggilnya.
Kalau suatu saat punya server Python sendiri, backend itu masih bisa
dijalankan: `pip install -r backend/requirements.txt` lalu
`uvicorn main:app --port 8000` dari folder `backend/`.
