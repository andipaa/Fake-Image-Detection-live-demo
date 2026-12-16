"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { muatModel, prediksi } from "@/lib/model";

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

type Hasil = {
  label: "Real" | "Fake";
  prob_fake: number;
  prob_real: number;
  confidence: number;
  threshold: number;
};

const persen = (v: number) =>
  `${(v * 100).toFixed(2).replace(".", ",")}%`;

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasil, setHasil] = useState<Hasil | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asli, setAsli] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [kamera, setKamera] = useState(false);
  const [modelStatus, setModelStatus] = useState<
    "memuat" | "siap" | "gagal"
  >("memuat");
  const [modelProgres, setModelProgres] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const captureRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  useEffect(() => {
    let hidup = true;
    muatModel((f) => {
      if (hidup) setModelProgres(Math.round(f * 100));
    })
      .then(() => hidup && setModelStatus("siap"))
      .catch(() => hidup && setModelStatus("gagal"));
    return () => {
      hidup = false;
    };
  }, []);

  const pilihFile = useCallback((f: File | undefined | null) => {
    if (!f) return;
    setHasil(null);
    if (!ACCEPTED.includes(f.type)) {
      setError("Format tidak didukung. Pakai gambar JPG, PNG, atau WebP.");
      return;
    }
    if (f.size > MAX_BYTES) {
      setError("Ukuran gambar melebihi 10 MB.");
      return;
    }
    setError(null);
    setFile(f);
    const url = URL.createObjectURL(f);
    setPreview(url);
    setAsli(url);
    setCropOpen(true);
  }, []);

  const matikanKamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setKamera(false);
  }, []);

  useEffect(() => () => matikanKamera(), [matikanKamera]);

  useEffect(() => {
    if (kamera && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [kamera]);

  async function bukaKamera() {
    setError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no-api");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      setKamera(true);
    } catch {
      setError(
        "Kamera tidak bisa dibuka (izin ditolak atau tidak tersedia). Coba izinkan kamera di browser, atau pakai tombol kamera bawaan / unggah gambar biasa.",
      );
      captureRef.current?.click();
    }
  }

  function jepret() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        matikanKamera();
        if (blob) {
          pilihFile(
            new File([blob], `foto-kamera-${Date.now()}.jpg`, {
              type: "image/jpeg",
            }),
          );
        }
      },
      "image/jpeg",
      0.92,
    );
  }

  function pakaiCrop(f: File) {
    setHasil(null);
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setCropOpen(false);
  }

  async function analisis() {
    if (!file || loading) return;
    setLoading(true);
    setError(null);
    setHasil(null);
    try {
      const hasil = await prediksi(file, (f) =>
        setModelProgres(Math.round(f * 100)),
      );
      setModelStatus("siap");
      setHasil(hasil);
    } catch {
      setError(
        "Model gagal dimuat atau dijalankan di browser ini. Periksa koneksi internet (model diunduh sekali lalu di-cache), lalu coba lagi.",
      );
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    matikanKamera();
    setFile(null);
    setPreview(null);
    setAsli(null);
    setCropOpen(false);
    setHasil(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <>
      <div className="bg-grid" aria-hidden="true" />
      <div className="page-scan" aria-hidden="true" />
      <main className="mx-auto max-w-2xl px-5 pb-20 pt-12 text-center sm:px-8">
        {/* Kepala halaman */}
        <header>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#60a5fa]">
            Fake Image Detection · Xception
          </p>
          <h1 className="mt-6 text-4xl font-light leading-tight text-[#e0ecff] sm:text-5xl">
            Apakah wajah ini <strong className="font-extrabold">nyata?</strong>
          </h1>
          <p className="mt-3 text-sm text-[#8fb0d8]">
            Satu gambar. Satu jawaban.
          </p>
        </header>

        {/* Lingkaran unggah */}
        <section aria-label="Unggah gambar" className="mt-10">
          <div
            role="button"
            tabIndex={0}
            aria-label="Pilih atau jatuhkan gambar wajah"
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pilihFile(e.dataTransfer.files?.[0]);
            }}
            className={`relative mx-auto flex h-64 w-64 cursor-pointer items-center justify-center overflow-hidden rounded-full border-[1.5px] border-dashed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60a5fa] sm:h-72 sm:w-72 ${
              dragging
                ? "border-[#60a5fa] bg-[#2563eb]/20"
                : "border-[#2b4f7e] bg-[#071224]/65 hover:border-[#60a5fa]/70"
            }`}
          >
            {kamera ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="absolute inset-0 h-full w-full rounded-full object-cover"
              />
            ) : preview ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={preview}
                  alt="Pratinjau gambar yang akan dianalisis"
                  className="absolute inset-0 h-full w-full rounded-full object-cover"
                />
                {loading && <span className="circle-scan" aria-hidden="true" />}
              </>
            ) : (
              <span className="px-8">
                <span className="block text-3xl font-light text-[#60a5fa]">+</span>
                <span className="mt-1 block text-sm font-medium text-[#c7dcf7]">
                  foto wajah
                </span>
                <span className="mt-1 block text-xs text-[#8fb0d8]">
                  seret ke sini atau klik · JPG, PNG, WebP · maks 10 MB
                </span>
              </span>
            )}
          </div>

          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => pilihFile(e.target.files?.[0])}
          />
          <input
            ref={captureRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={(e) => pilihFile(e.target.files?.[0])}
          />

          {file && (
            <p className="mx-auto mt-4 max-w-sm truncate font-mono text-xs text-[#8fb0d8]">
              {file.name} · {(file.size / 1024).toFixed(0)} KB
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {kamera ? (
              <>
                <button
                  type="button"
                  onClick={jepret}
                  className="rounded-full bg-[#2563eb] px-10 py-3 font-bold text-white shadow-[0_0_24px_rgba(37,99,235,0.45)]"
                >
                  Jepret
                </button>
                <button
                  type="button"
                  onClick={matikanKamera}
                  className="rounded-full border border-[#2b4f7e] px-6 py-3 font-medium text-[#c7dcf7]"
                >
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={bukaKamera}
                disabled={loading}
                className="rounded-full border border-[#2b4f7e] px-6 py-3 font-medium text-[#c7dcf7] transition-colors hover:border-[#60a5fa] disabled:opacity-30"
              >
                Foto pakai kamera
              </button>
            )}
            <button
              type="button"
              onClick={analisis}
              disabled={!file || loading}
              className="rounded-full bg-[#2563eb] px-10 py-3 font-bold text-white shadow-[0_0_24px_rgba(37,99,235,0.45)] transition-opacity disabled:cursor-not-allowed disabled:opacity-30 disabled:shadow-none"
            >
              {loading ? "Memindai…" : "Pindai"}
            </button>
            {file && asli && !kamera && (
              <button
                type="button"
                onClick={() => setCropOpen(true)}
                disabled={loading}
                className="rounded-full border border-[#2b4f7e] px-6 py-3 font-medium text-[#c7dcf7] transition-colors hover:border-[#60a5fa] disabled:opacity-30"
              >
                Pangkas
              </button>
            )}
            {file && (
              <button
                type="button"
                onClick={reset}
                disabled={loading}
                className="rounded-full border border-[#2b4f7e] px-6 py-3 font-medium text-[#c7dcf7] transition-colors hover:border-[#60a5fa] disabled:opacity-30"
              >
                Ganti gambar
              </button>
            )}
          </div>

          {loading && (
            <p className="mt-4 font-mono text-xs text-[#60a5fa]" aria-live="polite">
              memindai wajah… TTA flip horizontal · threshold 0,31
            </p>
          )}

          <p className="mt-4 font-mono text-xs text-[#8fb0d8]" aria-live="polite">
            {modelStatus === "memuat" &&
              `memuat model ke browser… ${modelProgres}% (sekali saja, lalu di-cache)`}
            {modelStatus === "siap" &&
              "model siap di browser · gambar tidak dikirim ke server"}
            {modelStatus === "gagal" &&
              "model belum termuat · periksa koneksi lalu muat ulang halaman"}
          </p>

          {error && (
            <p
              role="alert"
              className="mx-auto mt-5 max-w-md border-l-4 border-[#fb923c] bg-[#fb923c]/10 px-4 py-3 text-left text-sm text-[#fed7aa]"
            >
              {error}
            </p>
          )}
        </section>

        {/* Hasil */}
        <section aria-label="Hasil prediksi" aria-live="polite" className="mt-12">
          {hasil ? (
            <div className="fade-up mx-auto max-w-md">
              <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#8fb0d8]">
                Jawaban
              </p>
              <p
                className={`mt-2 text-6xl font-extrabold ${
                  hasil.label === "Fake" ? "text-[#fb923c]" : "text-[#60a5fa]"
                }`}
              >
                {hasil.label}
              </p>
              <p className="mt-2 text-sm text-[#c7dcf7]">
                {hasil.label === "Fake"
                  ? "Model menilai wajah ini hasil generate AI."
                  : "Model menilai wajah ini foto asli."}{" "}
                Keyakinan {persen(hasil.confidence)}.
              </p>

              <div className="mt-7 space-y-4 text-left">
                <BarProb
                  nama="Real (foto asli)"
                  nilai={hasil.prob_real}
                  warna="bg-[#60a5fa]"
                />
                <BarProb
                  nama="Fake (hasil AI)"
                  nilai={hasil.prob_fake}
                  warna="bg-[#fb923c]"
                />
              </div>

              <p className="mt-5 font-mono text-xs leading-relaxed text-[#8fb0d8]">
                prob_fake {hasil.prob_fake.toFixed(4)} · threshold{" "}
                {String(hasil.threshold).replace(".", ",")} (dari validasi) ·
                TTA flip horizontal
              </p>
            </div>
          ) : (
            !loading && (
              <p className="mx-auto max-w-sm text-sm leading-relaxed text-[#8fb0d8]">
                Belum ada hasil. Pilih gambar wajah lalu tekan “Pindai”.
                Hasil terbaik: satu wajah, menghadap kamera, tidak buram.
              </p>
            )
          )}
        </section>

        {/* Angka jujur */}
        <section
          className="mt-16 border-t border-[#1e3a5f] pt-8"
          aria-label="Performa model"
        >
          <h2 className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#8fb0d8]">
            Performa pada data test (6.000 gambar, tidak dipakai training)
          </h2>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
            <Angka nilai="96,32%" label="Akurasi test final — TTA + threshold 0,31" />
            <Angka nilai="94,98%" label="Akurasi standar — threshold 0,5, tanpa TTA" />
            <Angka nilai="40.000" label="Subset seimbang 20rb Real + 20rb Fake, split 70/15/15" />
            <Angka nilai="221" label="Gambar test yang salah dari 6.000" />
          </dl>

          <div className="mt-8 overflow-x-auto">
            <table className="mx-auto w-full max-w-xl border-collapse text-left text-sm text-[#c7dcf7]">
              <caption className="pb-2 text-left font-medium text-[#e0ecff]">
                Confusion matrix (baris = aktual, kolom = prediksi)
              </caption>
              <thead>
                <tr className="border-b-2 border-[#2b4f7e]">
                  <th className="py-2 pr-4 font-medium" />
                  <th className="py-2 pr-4 font-medium">Prediksi Real</th>
                  <th className="py-2 font-medium">Prediksi Fake</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <tr className="border-b border-[#1e3a5f]">
                  <th className="py-2 pr-4 text-left font-sans font-medium">Aktual Real</th>
                  <td className="py-2 pr-4">2.894</td>
                  <td className="py-2">106</td>
                </tr>
                <tr className="border-b border-[#1e3a5f]">
                  <th className="py-2 pr-4 text-left font-sans font-medium">Aktual Fake</th>
                  <td className="py-2 pr-4">115</td>
                  <td className="py-2">2.885</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Cara kerja + keterbatasan */}
        <section className="mt-12 grid gap-10 border-t border-[#1e3a5f] pt-8 text-left sm:grid-cols-2">
          <div>
            <h2 className="font-semibold text-[#e0ecff]">Cara model dilatih</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#a9c4e4]">
              <li>
                Dataset 140K Real and Fake Faces: Real dari FFHQ, Fake hasil
                StyleGAN. Dipakai subset seimbang 40.000 gambar.
              </li>
              <li>
                Xception pre-trained ImageNet → GlobalAveragePooling → Dropout
                0,3 → Dense sigmoid. Feature extraction 4 epoch, lalu
                fine-tuning 60 layer terakhir.
              </li>
              <li>
                Threshold dipilih dari data validasi, bukan data test. Data test
                hanya dipakai sekali untuk angka di atas.
              </li>
            </ul>
          </div>
          <div>
            <h2 className="font-semibold text-[#e0ecff]">
              Keterbatasan — baca ini dulu
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#a9c4e4]">
              <li>
                Model hanya belajar membedakan <em>wajah StyleGAN</em> vs{" "}
                <em>foto FFHQ</em>. Ini <strong>bukan</strong> detektor deepfake
                umum: wajah hasil Midjourney, Stable Diffusion, atau face-swap
                video bisa lolos atau salah nilai.
              </li>
              <li>
                Foto asli yang sangat terkompresi, buram, miring, atau wajahnya
                kecil bisa dinilai Fake — dan sebaliknya.
              </li>
              <li>
                Hasil di halaman ini adalah perkiraan model, bukan bukti
                keaslian. Jangan jadikan satu-satunya dasar keputusan penting.
              </li>
            </ul>
          </div>
        </section>

        <footer className="mt-16 border-t border-[#1e3a5f] pt-5 font-mono text-xs text-[#8fb0d8]">
          Fake Image Detection · Xception transfer learning · demo untuk portfolio
        </footer>
      </main>
      {cropOpen && asli && (
        <CropModal
          src={asli}
          onBatal={() => setCropOpen(false)}
          onPakai={pakaiCrop}
        />
      )}
    </>
  );
}

function CropModal({
  src,
  onBatal,
  onPakai,
}: {
  src: string;
  onBatal: () => void;
  onPakai: (f: File) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [ukuran, setUkuran] = useState(320);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const ukur = () =>
      setUkuran(Math.min(340, Math.floor(window.innerWidth * 0.84)));
    ukur();
    window.addEventListener("resize", ukur);
    return () => window.removeEventListener("resize", ukur);
  }, []);

  const skala = nat ? Math.max(ukuran / nat.w, ukuran / nat.h) * zoom : 1;
  const dispW = nat ? nat.w * skala : ukuran;
  const dispH = nat ? nat.h * skala : ukuran;

  const jepit = useCallback(
    (x: number, y: number, z: number) => {
      if (!nat) return { x, y };
      const sc = Math.max(ukuran / nat.w, ukuran / nat.h) * z;
      return {
        x: Math.min(0, Math.max(ukuran - nat.w * sc, x)),
        y: Math.min(0, Math.max(ukuran - nat.h * sc, y)),
      };
    },
    [nat, ukuran],
  );

  function saatGambarMuat(e: React.SyntheticEvent<HTMLImageElement>) {
    const img = e.currentTarget;
    const n = { w: img.naturalWidth, h: img.naturalHeight };
    setNat(n);
    const sc = Math.max(ukuran / n.w, ukuran / n.h);
    setOff({ x: (ukuran - n.w * sc) / 2, y: (ukuran - n.h * sc) / 2 });
    setZoom(1);
  }

  function gantiZoom(z: number) {
    if (!nat) return;
    const scLama = Math.max(ukuran / nat.w, ukuran / nat.h) * zoom;
    const scBaru = Math.max(ukuran / nat.w, ukuran / nat.h) * z;
    const cx = (ukuran / 2 - off.x) / scLama;
    const cy = (ukuran / 2 - off.y) / scLama;
    setZoom(z);
    setOff(jepit(ukuran / 2 - cx * scBaru, ukuran / 2 - cy * scBaru, z));
  }

  async function pakai() {
    if (!nat) return;
    const img = new Image();
    img.src = src;
    await img.decode();
    const sisi = Math.min(1024, Math.round(ukuran / skala));
    const canvas = document.createElement("canvas");
    canvas.width = sisi;
    canvas.height = sisi;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(
      img,
      -off.x / skala,
      -off.y / skala,
      ukuran / skala,
      ukuran / skala,
      0,
      0,
      sisi,
      sisi,
    );
    canvas.toBlob(
      (blob) => {
        if (blob) {
          onPakai(
            new File([blob], `pangkas-${Date.now()}.jpg`, {
              type: "image/jpeg",
            }),
          );
        }
      },
      "image/jpeg",
      0.92,
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pangkas gambar"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02060f]/85 px-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#2b4f7e] bg-[#071224] p-5 text-center shadow-[0_0_40px_rgba(37,99,235,0.35)]">
        <h2 className="text-lg font-bold text-[#e0ecff]">Pangkas wajah</h2>
        <p className="mt-1 text-xs text-[#8fb0d8]">
          Geser gambar, atur zoom. Area persegi ini yang dianalisis model.
        </p>
        <div
          ref={boxRef}
          className="relative mx-auto mt-4 touch-none select-none overflow-hidden rounded-xl border border-[#2b4f7e] bg-black"
          style={{ width: ukuran, height: ukuran }}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            dragRef.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y };
          }}
          onPointerMove={(e) => {
            const d = dragRef.current;
            if (!d) return;
            setOff(jepit(d.ox + e.clientX - d.x, d.oy + e.clientY - d.y, zoom));
          }}
          onPointerUp={() => (dragRef.current = null)}
          onPointerCancel={() => (dragRef.current = null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt="Gambar yang dipangkas"
            draggable={false}
            onLoad={saatGambarMuat}
            className="absolute max-w-none cursor-grab active:cursor-grabbing"
            style={{
              width: dispW,
              height: dispH,
              left: off.x,
              top: off.y,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full border border-dashed border-[#60a5fa]/70"
          />
        </div>
        <label className="mt-4 flex items-center gap-3 text-xs text-[#8fb0d8]">
          Zoom
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => gantiZoom(Number(e.target.value))}
            className="w-full accent-[#2563eb]"
            aria-label="Zoom gambar"
          />
        </label>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={pakai}
            className="rounded-full bg-[#2563eb] px-7 py-2.5 font-bold text-white"
          >
            Pakai hasil pangkas
          </button>
          <button
            type="button"
            onClick={onBatal}
            className="rounded-full border border-[#2b4f7e] px-6 py-2.5 font-medium text-[#c7dcf7]"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}

function BarProb({
  nama,
  nilai,
  warna,
}: {
  nama: string;
  nilai: number;
  warna: string;
}) {
  const [lebar, setLebar] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      setLebar(Math.min(Math.max(nilai, 0), 1) * 100),
    );
    return () => cancelAnimationFrame(id);
  }, [nilai]);

  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium text-[#e0ecff]">{nama}</span>
        <span className="font-mono text-[#c7dcf7]">{persen(nilai)}</span>
      </div>
      <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-[#1e3a5f]">
        <div
          className={`h-full rounded-full ${warna} transition-[width] duration-700 ease-out`}
          style={{ width: `${lebar}%` }}
        />
      </div>
    </div>
  );
}

function Angka({ nilai, label }: { nilai: string; label: string }) {
  return (
    <div>
      <dd className="text-3xl font-extrabold text-[#e0ecff]">{nilai}</dd>
      <dt className="mt-1 text-xs leading-relaxed text-[#8fb0d8]">{label}</dt>
    </div>
  );
}
