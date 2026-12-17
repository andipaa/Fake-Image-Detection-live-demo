"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";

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
  const [dragHalaman, setDragHalaman] = useState(false);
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
  const dragCounterRef = useRef(0);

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

  // Seret gambar ke mana saja di halaman, atau tempel dengan Ctrl+V:
  // gambar langsung terpasang di lingkaran scan dan masuk alur crop biasa.
  useEffect(() => {
    const sibuk = cropOpen || kamera || loading;

    function adaFile(e: DragEvent) {
      return Array.from(e.dataTransfer?.types ?? []).includes("Files");
    }

    function saatPaste(e: ClipboardEvent) {
      if (sibuk) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const item = Array.from(e.clipboardData?.items ?? []).find(
        (i) => i.kind === "file" && i.type.startsWith("image/"),
      );
      const f = item?.getAsFile();
      if (!f) return;
      e.preventDefault();
      pilihFile(f);
    }

    function saatDragEnter(e: DragEvent) {
      if (!adaFile(e)) return;
      e.preventDefault();
      dragCounterRef.current += 1;
      if (!sibuk) setDragHalaman(true);
    }

    function saatDragOver(e: DragEvent) {
      if (!adaFile(e)) return;
      // Cegah browser membuka file yang diseret.
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      if (!sibuk) setDragHalaman(true);
    }

    function saatDragLeave(e: DragEvent) {
      if (!adaFile(e)) return;
      dragCounterRef.current -= 1;
      if (dragCounterRef.current <= 0 || e.relatedTarget === null) {
        dragCounterRef.current = 0;
        setDragHalaman(false);
      }
    }

    function saatDrop(e: DragEvent) {
      if (!adaFile(e)) return;
      // Drop tepat di lingkaran sudah ditangani handler lingkaran
      // (handler itu memanggil preventDefault lebih dulu).
      const sudahDitangani = e.defaultPrevented;
      e.preventDefault();
      dragCounterRef.current = 0;
      setDragHalaman(false);
      setDragging(false);
      if (sibuk || sudahDitangani) return;
      const files = Array.from(e.dataTransfer?.files ?? []);
      pilihFile(files.find((f) => f.type.startsWith("image/")) ?? files[0]);
    }

    function saatBlur() {
      dragCounterRef.current = 0;
      setDragHalaman(false);
    }

    window.addEventListener("paste", saatPaste);
    window.addEventListener("dragenter", saatDragEnter);
    window.addEventListener("dragover", saatDragOver);
    window.addEventListener("dragleave", saatDragLeave);
    window.addEventListener("drop", saatDrop);
    window.addEventListener("blur", saatBlur);
    return () => {
      window.removeEventListener("paste", saatPaste);
      window.removeEventListener("dragenter", saatDragEnter);
      window.removeEventListener("dragover", saatDragOver);
      window.removeEventListener("dragleave", saatDragLeave);
      window.removeEventListener("drop", saatDrop);
      window.removeEventListener("blur", saatBlur);
    };
  }, [pilihFile, cropOpen, kamera, loading]);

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
      {dragHalaman && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#071224]/70 p-4 sm:p-6"
        >
          <div className="flex h-full w-full items-center justify-center rounded-3xl border-2 border-dashed border-[#60a5fa] bg-[#2563eb]/10 shadow-[inset_0_0_60px_rgba(37,99,235,0.35)]">
            <div className="fade-up px-6 text-center">
              <p className="text-2xl font-extrabold text-[#e0ecff] sm:text-3xl">
                Lepas untuk memindai
              </p>
              <p className="mt-2 font-mono text-xs text-[#8fb0d8]">
                gambar langsung terpasang di tempat scan · JPG, PNG, WebP ·
                maks 10 MB
              </p>
            </div>
          </div>
        </div>
      )}
      <main className="mx-auto max-w-6xl overflow-x-clip px-5 pb-20 pt-12 text-center sm:px-8">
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

        {/* HUD samping + lingkaran unggah */}
        <div className="mt-10 grid items-start gap-8 lg:grid-cols-[1fr_minmax(0,34rem)_1fr]">
          <PanelPerforma />
          <div className="order-first min-w-0 lg:order-none">
        <section aria-label="Unggah gambar">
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
              // Jangan sampai handler drop global ikut memproses gambar ini.
              e.stopPropagation();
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

          <p className="mt-3 font-mono text-xs text-[#8fb0d8]">
            atau seret gambar ke halaman · Ctrl+V untuk tempel
          </p>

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

          <div className="mx-auto mt-6 flex w-full max-w-md flex-wrap items-center justify-center gap-2 sm:gap-3 xl:max-w-none xl:flex-nowrap">
            {kamera ? (
              <>
                <button
                  type="button"
                  onClick={jepret}
                  className="min-w-0 flex-1 basis-[calc(50%-0.25rem)] whitespace-nowrap rounded-full bg-[#2563eb] px-6 py-3 font-bold text-white shadow-[0_0_24px_rgba(37,99,235,0.45)] sm:flex-none sm:basis-auto sm:px-10"
                >
                  Jepret
                </button>
                <button
                  type="button"
                  onClick={matikanKamera}
                  className="min-w-0 flex-1 basis-[calc(50%-0.25rem)] whitespace-nowrap rounded-full border border-[#2b4f7e] px-3 py-3 text-sm font-medium text-[#c7dcf7] sm:flex-none sm:basis-auto sm:px-6 sm:text-base"
                >
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={bukaKamera}
                disabled={loading}
                className="min-w-0 flex-1 basis-[calc(50%-0.25rem)] whitespace-nowrap rounded-full border border-[#2b4f7e] px-3 py-3 text-sm font-medium text-[#c7dcf7] transition-colors hover:border-[#60a5fa] disabled:opacity-30 sm:flex-none sm:basis-auto sm:px-6 sm:text-base"
              >
                Foto pakai kamera
              </button>
            )}
            <button
              type="button"
              onClick={analisis}
              disabled={!file || loading}
              className="min-w-0 flex-1 basis-[calc(50%-0.25rem)] whitespace-nowrap rounded-full bg-[#2563eb] px-6 py-3 font-bold text-white shadow-[0_0_24px_rgba(37,99,235,0.45)] transition-opacity disabled:cursor-not-allowed disabled:opacity-30 disabled:shadow-none sm:flex-none sm:basis-auto sm:px-10"
            >
              {loading ? "Memindai…" : "Pindai"}
            </button>
            {file && asli && !kamera && (
              <button
                type="button"
                onClick={() => setCropOpen(true)}
                disabled={loading}
                className="min-w-0 flex-1 basis-[calc(50%-0.25rem)] whitespace-nowrap rounded-full border border-[#2b4f7e] px-3 py-3 text-sm font-medium text-[#c7dcf7] transition-colors hover:border-[#60a5fa] disabled:opacity-30 sm:flex-none sm:basis-auto sm:px-6 sm:text-base"
              >
                Pangkas
              </button>
            )}
            {file && (
              <button
                type="button"
                onClick={reset}
                disabled={loading}
                className="min-w-0 flex-1 basis-[calc(50%-0.25rem)] whitespace-nowrap rounded-full border border-[#2b4f7e] px-3 py-3 text-sm font-medium text-[#c7dcf7] transition-colors hover:border-[#60a5fa] disabled:opacity-30 sm:flex-none sm:basis-auto sm:px-6 sm:text-base"
              >
                Ganti gambar
              </button>
            )}
          </div>

          {loading && (
            <p className="mt-4 font-mono text-xs text-[#60a5fa]" aria-live="polite">
              memindai wajah… TTA flip horizontal · threshold 0,30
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

          </div>
          <PanelConfusion />
        </div>

        <DokumentasiTraining />

        {/* Keterbatasan */}
        <section className="mt-12 border-t border-[#1e3a5f] pt-8 text-left">
          <div>
            <h2 className="font-semibold text-[#e0ecff]">
              Keterbatasan — baca ini dulu
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#a9c4e4]">
              <li>
                Model v2 dilatih lintas generator (StyleGAN, Midjourney,
                Stable Diffusion, DALL-E 3), jadi wajah AI modern jauh lebih
                sering ketangkap. Tapi ini tetap <strong>bukan</strong> bukti
                keaslian: generator terbaru atau face-swap video masih bisa
                lolos.
              </li>
              <li>
                Foto asli di luar gaya FFHQ — misalnya crop wajah kecil/blur
                ala COCO — rawan dinilai Fake (di data test cuma 29,41% yang
                benar, n=51). Foto terkompresi, hitam-putih, miring, atau
                wajahnya kecil juga bisa salah nilai, dan sebaliknya.
              </li>
              <li>
                Hasil di halaman ini adalah perkiraan model, bukan bukti
                keaslian. Jangan jadikan satu-satunya dasar keputusan penting.
              </li>
            </ul>
          </div>
        </section>

        <footer className="mt-16 border-t border-[#1e3a5f] pt-5 font-mono text-xs text-[#8fb0d8]">
          Fake Image Detection · Xception · Next.js + TensorFlow.js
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


/* ===== Dokumentasi training v2 (grafik dari metrik run asli 17–18 Des 2026) ===== */

function DokumentasiTraining() {
  return (
    <section
      className="mt-16 border-t border-[#1e3a5f] pt-8 text-left"
      aria-label="Dokumentasi training"
    >
      <h2 className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#8fb0d8]">
        Dokumentasi training
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#a9c4e4]">
        Model v2 dilatih ulang di Google Colab (GPU T4) dengan dataset
        campuran lintas generator, menggantikan v1 yang hanya belajar
        StyleGAN vs FFHQ. Grafik di bawah dibuat dari metrik run asli
        tersebut — bukan screenshot.
      </p>

      <div className="mx-auto mt-8 max-w-xl">
        <div className="rounded-2xl border border-[#1e3a5f] bg-[#0a1a33]/70 p-5">
          <h3 className="font-semibold text-[#e0ecff]">
            Perbandingan akurasi
          </h3>
          <p className="mt-1 text-xs text-[#8fb0d8]">
            Threshold 0,30 dipilih dari validasi, bukan dari data test
          </p>
          <BarAkurasi />
        </div>
      </div>

      <div className="mx-auto mt-6 max-w-xl">
        <div className="rounded-2xl border border-[#1e3a5f] bg-[#0a1a33]/70 p-5">
          <h3 className="font-semibold text-[#e0ecff]">
            Akurasi per sumber (data test)
          </h3>
          <p className="mt-1 text-xs text-[#8fb0d8]">
            TTA + threshold 0,30 · n = jumlah gambar test per sumber
          </p>
          <BarPerSumber />
        </div>
      </div>

      <h3 className="mt-10 font-semibold text-[#e0ecff]">
        Dua fase training
      </h3>
      <ol className="mt-4 grid gap-4 md:grid-cols-2">
        <li className="rounded-2xl border border-[#1e3a5f] bg-[#0a1a33]/70 p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#60a5fa]">
            Fase 1 · Feature extraction
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[#a9c4e4]">
            Base Xception (pre-trained ImageNet) dibekukan, hanya kepala
            klasifikasi yang dilatih selama <strong className="text-[#e0ecff]">4 epoch</strong>:
            GlobalAveragePooling → Dropout 0,3 → Dense sigmoid.
          </p>
        </li>
        <li className="rounded-2xl border border-[#1e3a5f] bg-[#0a1a33]/70 p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#60a5fa]">
            Fase 2 · Fine-tuning
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[#a9c4e4]">
            <strong className="text-[#e0ecff]">60 layer terakhir</strong> dibuka,
            learning rate 1e-5, maks. 4 epoch + EarlyStopping. Val accuracy
            terbaik <strong className="text-[#e0ecff]">88,39%</strong> di epoch 4;
            akurasi train epoch 4 sebesar 88,54%.
          </p>
        </li>
      </ol>

      <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <KartuKonfig
          judul="Dataset"
          isi="23.316 gambar seimbang (11.658 Real + 11.658 Fake): FFHQ 11.321 + COCO 337 vs StyleGAN 8.000 + SD3 1.006 + SDXL 1.002 + SD2.1 808 + Midjourney 441 + DALL-E 3 401. Wajah modern disaring dari Defactify (caption + deteksi Haar + crop rapat)."
        />
        <KartuKonfig
          judul="Split & input"
          isi="Stratified 70% train (16.320) / 15% validasi (3.498) / 15% test (3.498) menurut label+sumber, seed 42. Input 299×299, normalisasi Xception ke rentang [-1, 1]."
        />
        <KartuKonfig
          judul="Augmentasi"
          isi="Flip horizontal, crop longgar (padding acak), brightness/contrast, grayscale 15%, kompresi JPEG acak, dan blur ringan — hanya aktif saat training, tidak mengubah data validasi/test."
        />
        <KartuKonfig
          judul="Threshold & TTA"
          isi="Threshold 0,30 dipilih dari validasi (akurasi validasi 90,71% dengan TTA). Prediksi memakai TTA: rata-rata probabilitas gambar asli + versi flip horizontal."
        />
        <KartuKonfig
          judul="Hasil test"
          isi="Standar (threshold 0,5, tanpa TTA): 88,85%, loss 0,2900. Final (TTA + threshold 0,30): 91,02% dari 3.498 gambar test, 314 salah."
        />
        <KartuKonfig
          judul="Model di web ini"
          isi="Dikonversi ke TensorFlow.js float16, 41,8 MB, jalan di browser pengunjung. Selisih probabilitas vs model asli maks. 4,5e-4 pada gambar uji sintetis."
        />
      </dl>

      <p className="mt-8 flex flex-wrap gap-3 text-sm">
        <a
          href="https://colab.research.google.com/drive/1bpaN6kOCkUqkiBIXhackiivd8c0yt8tS"
          target="_blank"
          rel="noreferrer"
          className="rounded-full bg-[#2563eb] px-6 py-2.5 font-bold text-white shadow-[0_0_24px_rgba(37,99,235,0.45)]"
        >
          Notebook Colab ↗
        </a>
      </p>
    </section>
  );
}

function HeatmapConfusion() {
  const sel = [
    { aktual: "Real", prediksi: "Real", nilai: 1633, persen: "93,31%", benar: true },
    { aktual: "Real", prediksi: "Fake", nilai: 117, persen: "6,69%", benar: false },
    { aktual: "Fake", prediksi: "Real", nilai: 197, persen: "11,27%", benar: false },
    { aktual: "Fake", prediksi: "Fake", nilai: 1551, persen: "88,73%", benar: true },
  ];
  return (
    <div className="mt-5">
      <div
        className="grid grid-cols-[auto_1fr_1fr] items-stretch gap-1.5 text-center"
        role="img"
        aria-label="Confusion matrix: Real benar 1.633, Real dikira Fake 117, Fake dikira Real 197, Fake benar 1.551"
      >
        <span />
        <span className="pb-1 font-mono text-[11px] uppercase tracking-wider text-[#8fb0d8]">
          Prediksi Real
        </span>
        <span className="pb-1 font-mono text-[11px] uppercase tracking-wider text-[#8fb0d8]">
          Prediksi Fake
        </span>
        {sel.map((s, i) => (
          <Fragment key={`${s.aktual}-${s.prediksi}`}>
            {i % 2 === 0 && (
              <span
                key={`label-${s.aktual}`}
                className="flex items-center pr-1 font-mono text-[11px] uppercase tracking-wider text-[#8fb0d8]"
              >
                {s.aktual}
              </span>
            )}
            <div
              key={`${s.aktual}-${s.prediksi}`}
              className={`rounded-lg px-2 py-4 ${
                s.benar
                  ? "bg-[#2563eb] text-white shadow-[0_0_18px_rgba(37,99,235,0.45)]"
                  : "bg-[#132c4f] text-[#8fb0d8]"
              }`}
            >
              <div className="font-mono text-xl font-extrabold">
                {s.nilai.toLocaleString("id-ID")}
              </div>
              <div className="mt-0.5 font-mono text-xs">{s.persen}</div>
            </div>
          </Fragment>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-[#8fb0d8]">
        Persen per baris. Diagonal biru terang = prediksi benar; dua sel gelap
        adalah 314 gambar yang salah dari 3.498 test.
      </p>
    </div>
  );
}

function BarAkurasi() {
  const data = [
    { label: "Test standar", detail: "thr 0,5 · tanpa TTA", nilai: 88.85, warna: "#2b4f7e" },
    { label: "Validasi", detail: "TTA · thr 0,30", nilai: 90.71, warna: "#60a5fa" },
    { label: "Test final", detail: "TTA · thr 0,30", nilai: 91.02, warna: "#2563eb" },
  ];
  const min = 85;
  return (
    <div className="mt-5">
      <svg
        viewBox="0 0 320 190"
        className="w-full"
        role="img"
        aria-label="Grafik batang akurasi: test standar 88,85 persen, validasi 90,71 persen, test final 91,02 persen"
      >
        {data.map((d, i) => {
          const x = 28 + i * 102;
          const tinggi = ((d.nilai - min) / (100 - min)) * 118;
          const y = 140 - tinggi;
          return (
            <g key={d.label}>
              <rect x={x} y={y} width="58" height={tinggi} rx="6" fill={d.warna} />
              <text
                x={x + 29}
                y={y - 8}
                textAnchor="middle"
                fill="#e0ecff"
                fontSize="14"
                fontWeight="800"
                fontFamily="ui-monospace, monospace"
              >
                {d.nilai.toFixed(2).replace(".", ",")}%
              </text>
              <text
                x={x + 29}
                y="160"
                textAnchor="middle"
                fill="#c7dcf7"
                fontSize="11.5"
                fontWeight="600"
              >
                {d.label}
              </text>
              <text
                x={x + 29}
                y="176"
                textAnchor="middle"
                fill="#8fb0d8"
                fontSize="10"
                fontFamily="ui-monospace, monospace"
              >
                {d.detail}
              </text>
            </g>
          );
        })}
        <line x1="14" y1="140" x2="308" y2="140" stroke="#2b4f7e" strokeWidth="1.5" />
      </svg>
      <p className="mt-1 text-xs leading-relaxed text-[#8fb0d8]">
        Sumbu batang mulai dari 85% agar selisihnya terbaca. TTA + threshold
        dari validasi menaikkan akurasi test dari 88,85% ke 91,02%.
      </p>
    </div>
  );
}

function BarPerSumber() {
  const data = [
    { sumber: "DALL-E 3 (Fake)", nilai: 98.33, n: 60 },
    { sumber: "Midjourney (Fake)", nilai: 95.45, n: 66 },
    { sumber: "FFHQ (Real)", nilai: 95.23, n: 1699 },
    { sumber: "SDXL (Fake)", nilai: 92.0, n: 150 },
    { sumber: "SD 2.1 (Fake)", nilai: 89.26, n: 121 },
    { sumber: "StyleGAN (Fake)", nilai: 87.75, n: 1200 },
    { sumber: "SD3 (Fake)", nilai: 86.09, n: 151 },
    { sumber: "COCO (Real)", nilai: 29.41, n: 51 },
  ];
  return (
    <div className="mt-4 space-y-2.5">
      {data.map((d) => (
        <div key={d.sumber}>
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-[#c7dcf7]">
              {d.sumber} <span className="font-mono text-[#8fb0d8]">n={d.n.toLocaleString("id-ID")}</span>
            </span>
            <span className="font-mono font-bold text-[#e0ecff]">
              {d.nilai.toFixed(2).replace(".", ",")}%
            </span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#1e3a5f]">
            <div
              className={`h-full rounded-full ${d.nilai < 50 ? "bg-[#fb923c]" : "bg-[#2563eb]"}`}
              style={{ width: `${d.nilai}%` }}
            />
          </div>
        </div>
      ))}
      <p className="pt-1 text-xs leading-relaxed text-[#8fb0d8]">
        Wajah AI modern mayoritas ketangkap. Kelemahan terbesar: wajah asli
        COCO yang crop-nya kecil/blur cuma 29,41% benar (sampel kecil, n=51).
      </p>
    </div>
  );
}

function KartuKonfig({ judul, isi }: { judul: string; isi: string }) {
  return (
    <div className="rounded-2xl border border-[#1e3a5f] bg-[#0a1a33]/70 p-5">
      <dt className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#60a5fa]">
        {judul}
      </dt>
      <dd className="mt-2 leading-relaxed text-[#a9c4e4]">{isi}</dd>
    </div>
  );
}

/* ===== Panel HUD samping lingkaran unggah ===== */

function useCountUp(target: number, durasi = 1400) {
  const [nilai, setNilai] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setNilai(target);
      return;
    }
    let raf = 0;
    const mulai = performance.now();
    const langkah = (t: number) => {
      const p = Math.min((t - mulai) / durasi, 1);
      setNilai(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(langkah);
    };
    raf = requestAnimationFrame(langkah);
    return () => cancelAnimationFrame(raf);
  }, [target, durasi]);
  return nilai;
}

function AngkaHitung({
  target,
  format,
  label,
}: {
  target: number;
  format: (v: number) => string;
  label: string;
}) {
  const nilai = useCountUp(target);
  return (
    <div>
      <dd className="font-mono text-3xl font-extrabold text-[#e0ecff]">
        {format(nilai)}
      </dd>
      <dt className="mt-1 text-xs leading-relaxed text-[#8fb0d8]">{label}</dt>
    </div>
  );
}

function PanelPerforma() {
  return (
    <aside
      aria-label="Performa model pada data test"
      className="slide-left min-w-0 rounded-2xl border border-[#1e3a5f] bg-[#0a1a33]/70 p-5 text-left lg:sticky lg:top-8"
    >
      <h2 className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#60a5fa]">
        Performa · data test
      </h2>
      <p className="mt-1 text-xs text-[#8fb0d8]">
        3.498 gambar, tidak dipakai training
      </p>
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-1">
        <AngkaHitung
          target={91.02}
          format={(v) => `${v.toFixed(2).replace(".", ",")}%`}
          label="Akurasi test final — TTA + threshold 0,30"
        />
        <AngkaHitung
          target={88.85}
          format={(v) => `${v.toFixed(2).replace(".", ",")}%`}
          label="Akurasi standar — threshold 0,5, tanpa TTA"
        />
        <AngkaHitung
          target={23316}
          format={(v) => Math.round(v).toLocaleString("id-ID")}
          label="Dataset seimbang lintas generator, split 70/15/15"
        />
        <AngkaHitung
          target={314}
          format={(v) => String(Math.round(v))}
          label="Gambar test yang salah dari 3.498"
        />
      </dl>
    </aside>
  );
}

function PanelConfusion() {
  return (
    <aside
      aria-label="Confusion matrix data test"
      className="slide-right min-w-0 rounded-2xl border border-[#1e3a5f] bg-[#0a1a33]/70 p-5 text-left lg:sticky lg:top-8"
    >
      <h2 className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#60a5fa]">
        Confusion matrix
      </h2>
      <p className="mt-1 text-xs text-[#8fb0d8]">
        Baris = aktual, kolom = prediksi
      </p>
      <HeatmapConfusion />
    </aside>
  );
}
