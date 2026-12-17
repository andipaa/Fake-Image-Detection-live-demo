# Fake Image Detection — Demo Live

Web demo model Xception v2 untuk membedakan wajah **Real** dan
**Fake** hasil generate AI lintas generator (StyleGAN, Midjourney,
Stable Diffusion, DALL-E 3). Upload / foto pakai kamera → pangkas →
dapat label + probabilitas.

**Arsitektur: prediksi jalan di browser pengunjung** (TensorFlow.js).
Tidak ada server model: Hugging Face Docker Space sekarang berbayar,
jadi model dikonversi ke TFJS dan web-nya cukup di-deploy ke Vercel saja.
Gambar pengunjung tidak pernah dikirim ke server mana pun.

**Hasil retrain v2 (17–18 Des 2026, Colab GPU T4):**

| Metrik | Nilai |
|---|---|
| Akurasi test final (TTA flip + threshold 0,30 dari validasi) | **91,02%** |
| Akurasi test standar (threshold 0,5, tanpa TTA) | 88,85% |
| Akurasi validasi (TTA, threshold 0,30) | 90,71% |
| Confusion matrix (3.498 test) | Real benar 1.633 · Real→Fake 117 · Fake→Real 197 · Fake benar 1.551 |

Akurasi per sumber di test: DALL-E 3 98,33% (n=60), Midjourney 95,45%
(n=66), FFHQ Real 95,23% (n=1.699), SDXL 92,00% (n=150), SD2.1 89,26%
(n=121), StyleGAN 87,75% (n=1.200), SD3 86,09% (n=151), COCO Real
29,41% (n=51).

Dataset: 23.316 gambar seimbang (11.658 Real + 11.658 Fake) — FFHQ
11.321 + COCO 337 vs StyleGAN 8.000 + SD3 1.006 + SDXL 1.002 + SD2.1
808 + Midjourney 441 + DALL-E 3 401. Wajah modern disaring dari
Defactify (caption + deteksi Haar + crop rapat), digabung dataset
140K Real and Fake Faces. Split stratified 70/15/15 menurut
label+sumber. Xception transfer learning: feature extraction 4 epoch +
fine-tuning 60 layer terakhir (val terbaik epoch 4 = 88,39%).
Augmentasi training: flip, crop longgar, brightness/contrast,
grayscale 15%, kompresi JPEG, blur ringan.

Notebook v2: https://colab.research.google.com/drive/1bpaN6kOCkUqkiBIXhackiivd8c0yt8tS

> Keterbatasan: v2 kenal wajah AI lintas generator modern, tapi foto
> asli di luar gaya FFHQ (mis. crop kecil/blur ala COCO) rawan dinilai
> Fake, dan generator terbaru tetap bisa lolos. Bukan bukti keaslian.
> (Versi sebelumnya, v1, hanya StyleGAN vs FFHQ dengan akurasi test
> 96,32% pada tugas yang lebih sempit.)

## Ukuran download model (jujur)

Model TFJS hasil konversi + kuantisasi float16: **±41,8 MB**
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
│   ├── public/model/        model TFJS float16 (±41,8 MB)
│   └── src/
│       ├── app/page.tsx     UI B-2 biru grid elektrik + kamera + crop
│       └── lib/model.ts     muat model + inferensi browser (TTA, thr 0,30)
└── backend/    FastAPI + TensorFlow — OPSIONAL / ARSIP
    ├── main.py              API lama, tidak dipakai frontend lagi
    └── model_fake_detection_xception_v2.keras  model v2 asli 194 MB (gitignored)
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
   (±41,8 MB, shard maks 4 MB per file) ikut ter-push biasa —
   di bawah batas 100 MB/file GitHub, tidak perlu Git LFS.
   Model `.keras` 194 MB tetap gitignored, jangan dipush.
2. Import ke Vercel, Root Directory = `frontend`, deploy.
   Tidak ada env wajib.
3. Selesai: buka URL Vercel, tunggu model termuat, upload wajah, pindai.

## Cara prediksi di browser

Preprocessing persis notebook: RGB → resize 299×299 → normalisasi
Xception `preprocess_input` ([-1, 1]) → TTA rata-rata probabilitas
gambar asli + flip horizontal → label Fake bila `prob_fake >= 0,30`
(threshold dipilih dari data validasi).

Konversi model: `.keras` (Keras 3) → arsitektur dibangun ulang dengan
tf_keras (Keras 2) tanpa layer augmentasi (tidak aktif saat inferensi),
bobot ditransfer per layer (paritas Python v2: selisih maks 0,0) →
`tensorflowjs` LayersModel kuantisasi float16. `model.json` dipatch
menghapus 306 field initializer/regularizer/constraint pada
SeparableConv2D agar termuat di TFJS 4.22. Verifikasi Node TFJS vs
Python pada 3 gambar uji sintetis yang sama: probabilitas Python
[0,993006, 0,993162, 0,953244] vs TFJS [0,993036, 0,993158, 0,953698],
selisih maks. 4,5e-4 (efek kuantisasi float16), label sama.

## Backend FastAPI (arsip)

Folder `backend/` dipertahankan sebagai referensi API Python lama
(`GET /health`, `POST /predict`). Frontend tidak lagi memanggilnya.
Kalau suatu saat punya server Python sendiri, backend itu masih bisa
dijalankan: `pip install -r backend/requirements.txt` lalu
`uvicorn main:app --port 8000` dari folder `backend/`.
