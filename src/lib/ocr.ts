// On-device label reading (web). The photo is prepared and read entirely in the
// browser with Tesseract (self-hosted with the app under /ocr/); it is never
// uploaded. Only the text the person confirms is saved, and only if they choose to.
import { fieldsRead, linesFromTsv, pickFuller, readLabel } from './label';
import { BASE_URL } from './supabase';

interface TesseractWorker {
  recognize: (image: HTMLCanvasElement, options?: object, output?: object) => Promise<{ data: { tsv?: string; text?: string } }>;
  setParameters: (params: Record<string, string>) => Promise<unknown>;
  terminate: () => Promise<void>;
}
interface TesseractGlobal {
  createWorker: (lang: string, oem: number, options: object) => Promise<TesseractWorker>;
}
declare global {
  interface Window {
    Tesseract?: TesseractGlobal;
  }
}

let loading: Promise<TesseractGlobal> | null = null;
let worker: Promise<TesseractWorker> | null = null;
let progressHandler: ((p: number, status: string) => void) | null = null;

function loadScript(): Promise<TesseractGlobal> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `${BASE_URL}/ocr/tesseract.min.js`;
      s.async = true;
      s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('The label reader didn’t load.')));
      s.onerror = () => {
        loading = null;
        reject(new Error('The label reader couldn’t be downloaded. Check the connection and try again.'));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

function getWorker(): Promise<TesseractWorker> {
  if (!worker) {
    worker = loadScript()
      .then((T) =>
        T.createWorker('eng', 1, {
          workerPath: `${BASE_URL}/ocr/worker.min.js`,
          corePath: `${BASE_URL}/ocr/core`,
          langPath: `${BASE_URL}/ocr/lang`,
          gzip: true,
          logger: (m: { status: string; progress: number }) => progressHandler?.(m.progress, m.status),
        }),
      )
      .catch((e) => {
        worker = null;
        throw e;
      });
  }
  return worker;
}

/** Start downloading the reader early (e.g. when the scan screen opens). */
export function warmUpReader() {
  getWorker().catch(() => undefined);
}

/**
 * Prepare a phone photo for reading: fix orientation, scale so text is large
 * enough, grayscale, and stretch contrast (2nd–98th percentile).
 */
async function prepare(file: Blob): Promise<{ canvas: HTMLCanvasElement; thumb: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const long = Math.max(bitmap.width, bitmap.height);
  const target = Math.min(2400, Math.max(1600, long));
  const scale = Math.min(2, target / long);
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, w, h);

  // Thumbnail for the review screen (stays on the phone).
  const t = document.createElement('canvas');
  const ts = 480 / Math.max(w, h);
  t.width = Math.round(w * ts);
  t.height = Math.round(h * ts);
  t.getContext('2d')!.drawImage(canvas, 0, 0, t.width, t.height);
  const thumb = t.toDataURL('image/jpeg', 0.7);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = g;
    hist[g | 0]++;
  }
  const total = w * h;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.02; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.02; hi--);
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  bitmap.close();
  return { canvas, thumb };
}

export interface PhotoText {
  tsv: string;
  thumb: string;
  ms: number;
}

/** Read the text on a label photo, on this device. */
export async function readPhoto(file: Blob, onProgress?: (fraction: number, status: string) => void): Promise<PhotoText> {
  const started = performance.now();
  progressHandler = onProgress ?? null;
  const [{ canvas, thumb }, w] = await Promise.all([prepare(file), getWorker()]);
  // Read with the automatic page layout first: it keeps large product names that the single-block layout (the reader's default)
  // sometimes drops. If any of the four details is missing, read again as a single block, which copes better with a tilted photo,
  // and keep whichever reading found more.
  await w.setParameters({ tessedit_pageseg_mode: '3' });
  let tsv = (await w.recognize(canvas, {}, { tsv: true, text: true })).data.tsv ?? '';
  if (fieldsRead(readLabel(linesFromTsv(tsv))) < 4) {
    await w.setParameters({ tessedit_pageseg_mode: '6' });
    tsv = pickFuller(tsv, (await w.recognize(canvas, {}, { tsv: true, text: true })).data.tsv ?? '');
  }
  progressHandler = null;
  return { tsv, thumb, ms: Math.round(performance.now() - started) };
}

export function deviceKind(): 'iphone' | 'android' | 'computer' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh|Windows|Linux|CrOS/.test(ua)) return 'computer';
  return 'other';
}
