// Inferensi Fake Image Detection langsung di browser (TensorFlow.js).
// Model TFJS (kuantisasi float16) dimuat sekali dari /model/model.json
// (atau NEXT_PUBLIC_MODEL_URL bila di-host di Hugging Face), lalu
// di-cache browser. Gambar tidak pernah dikirim ke server.

export const THRESHOLD = 0.31;
const MODEL_URL =
  process.env.NEXT_PUBLIC_MODEL_URL ?? "/model/model.json";

export type HasilPrediksi = {
  label: "Real" | "Fake";
  prob_fake: number;
  prob_real: number;
  confidence: number;
  threshold: number;
};

type Tfjs = typeof import("@tensorflow/tfjs");
type LayersModel = Awaited<ReturnType<Tfjs["loadLayersModel"]>>;

let modelPromise: Promise<LayersModel> | null = null;
let tfPromise: Promise<Tfjs> | null = null;

function muatTf(): Promise<Tfjs> {
  if (!tfPromise) tfPromise = import("@tensorflow/tfjs");
  return tfPromise;
}

/** Muat model (sekali saja). onProgress menerima 0..1. */
export function muatModel(
  onProgress?: (fraksi: number) => void,
): Promise<LayersModel> {
  if (!modelPromise) {
    modelPromise = (async () => {
      const tf = await muatTf();
      const model = await tf.loadLayersModel(MODEL_URL, {
        onProgress: (f) => onProgress?.(f),
      });
      // Warm-up agar prediksi pertama tidak lambat.
      const dummy = tf.zeros([1, 299, 299, 3]);
      const out = model.predict(dummy) as InstanceType<Tfjs["Tensor"]>;
      await out.data();
      dummy.dispose();
      out.dispose();
      return model;
    })().catch((e) => {
      modelPromise = null;
      throw e;
    });
  }
  return modelPromise;
}

async function fileKeTensor(tf: Tfjs, file: File) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = 299;
  canvas.height = 299;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak tersedia di browser ini.");
  ctx.drawImage(bitmap, 0, 0, 299, 299);
  bitmap.close();
  // Preprocessing persis notebook: resize 299x299, normalisasi [-1, 1]
  // (xception.preprocess_input: piksel / 127,5 - 1).
  return tf.tidy(() =>
    tf.browser.fromPixels(canvas).toFloat().div(127.5).sub(1),
  );
}

/** Prediksi satu gambar dengan TTA flip horizontal, threshold 0,31. */
export async function prediksi(
  file: File,
  onProgress?: (fraksi: number) => void,
): Promise<HasilPrediksi> {
  const tf = await muatTf();
  const model = await muatModel(onProgress);
  const img = await fileKeTensor(tf, file);
  try {
    const batch = tf.tidy(() =>
      tf.stack([img, tf.reverse(img, 1)]),
    );
    const out = model.predict(batch) as InstanceType<Tfjs["Tensor"]>;
    const probs = await out.data();
    batch.dispose();
    out.dispose();
    const probFake = (probs[0] + probs[1]) / 2;
    const label = probFake >= THRESHOLD ? "Fake" : "Real";
    return {
      label,
      prob_fake: probFake,
      prob_real: 1 - probFake,
      confidence: label === "Fake" ? probFake : 1 - probFake,
      threshold: THRESHOLD,
    };
  } finally {
    img.dispose();
  }
}
