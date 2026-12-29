/**
 * Merapikan foto struk sebelum dibaca Tesseract: cari kertasnya, buang latar
 * (meja, tangan), luruskan, lalu ratakan cahaya. Tanpa langkah ini sebagian
 * besar foto ponsel tidak terbaca sama sekali.
 */

export interface Plane {
  data: Uint8ClampedArray | Uint8Array | Float32Array;
  w: number;
  h: number;
}

export interface Paper {
  /** 1 = kertas, seukuran bidang yang diperiksa. */
  mask: Uint8Array;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Rata-rata di sekitar tiap piksel, cepat berapa pun jari-jarinya. */
export function localMean({ data, w, h }: Plane, r: number): Float32Array {
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r) * W;
    const y1 = Math.min(h, y + r + 1) * W;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      out[y * w + x] = (sum[y1 + x1] - sum[y0 + x1] - sum[y1 + x0] + sum[y0 + x0]) / ((x1 - x0) * ((y1 - y0) / W));
    }
  }
  return out;
}

/** Ambang Otsu: pemisah terbaik antara kelompok gelap dan terang. */
export function otsu(values: ArrayLike<number>): { cut: number; spread: number } {
  const hist = new Float64Array(256);
  for (let i = 0; i < values.length; i++) hist[Math.min(255, Math.max(0, Math.round(values[i])))]++;
  const n = values.length;
  let all = 0;
  for (let i = 0; i < 256; i++) all += i * hist[i];
  let best = 0;
  let cut = 128;
  let spread = 0;
  let count = 0;
  let dark = 0;
  for (let i = 0; i < 255; i++) {
    count += hist[i];
    dark += i * hist[i];
    if (count === 0 || count === n) continue;
    const gap = (all - dark) / (n - count) - dark / count;
    const score = count * (n - count) * gap * gap;
    if (score > best) {
      best = score;
      cut = i;
      spread = gap;
    }
  }
  return { cut, spread };
}

/**
 * Cari kertas struk pada bidang kecil berisi kanal warna tergelap. Kertas putih
 * tetap terang di kanal itu, sedangkan kayu dan kulit menjadi gelap.
 * Null berarti tidak ada batas yang jelas, misalnya tangkapan layar.
 */
export function findPaper(plane: Plane): Paper | null {
  const { w, h } = plane;
  const smooth = localMean(plane, Math.max(2, Math.round(w / 60)));
  const { cut, spread } = otsu(smooth);
  if (spread < 30) return null;

  // Kumpulkan gumpalan terang; yang dekat tengah foto diutamakan
  const label = new Int32Array(w * h);
  const stack: number[] = [];
  const blobs: { id: number; score: number; size: number }[] = [];
  for (let start = 0; start < label.length; start++) {
    if (label[start] || smooth[start] <= cut) continue;
    const id = blobs.length + 1;
    let size = 0;
    let score = 0;
    const visit = (i: number) => {
      if (label[i] || smooth[i] <= cut) return;
      label[i] = id;
      stack.push(i);
    };
    visit(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      size++;
      score += 1.2 - Math.hypot(x / w - 0.5, y / h - 0.5);
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    blobs.push({ id, score, size });
  }
  const main = blobs.reduce((a, b) => (b.score > a.score ? b : a), { id: 0, score: 0, size: 0 });
  // Lipatan bisa membelah kertas, jadi coba dulu gabungan potongan besar, baru yang terbesar saja.
  // Struk itu segi empat; bentuk lain berarti bayangan memotongnya atau ada benda lain yang terang.
  for (const share of [0.1, 1]) {
    const parts = new Set(blobs.filter((b) => b.size >= main.size * share || b === main).map((b) => b.id));
    const paper = outline(label, parts, w, h);
    if (paper && rectangularity(paper.mask, w) > 0.86) return paper;
  }
  return null;
}

/** Teks tebal dan bayangan melubangi gumpalan, jadi tiap baris diisi dari tepi ke tepi. */
function outline(label: Int32Array, parts: Set<number>, w: number, h: number): Paper | null {
  const mask = new Uint8Array(w * h);
  let area = 0;
  let y0 = h;
  let y1 = 0;
  let x0 = w;
  let x1 = 0;
  for (let y = 0; y < h; y++) {
    let a = w;
    let b = -1;
    for (let x = 0; x < w; x++) {
      if (!parts.has(label[y * w + x])) continue;
      if (x < a) a = x;
      b = x;
    }
    if (b - a < w * 0.08) continue;
    mask.fill(1, y * w + a, y * w + b + 1);
    area += b - a + 1;
    y0 = Math.min(y0, y);
    y1 = y + 1;
    x0 = Math.min(x0, a);
    x1 = Math.max(x1, b + 1);
  }
  return area >= w * h * 0.08 ? { mask, x0, y0, x1, y1 } : null;
}

/** Luas gumpalan dibanding kotak miring terkecil yang memuatnya; 1 = persis segi empat. */
function rectangularity(mask: Uint8Array, w: number): number {
  let area = 0;
  let smallest = Infinity;
  const edge: [number, number][] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    area++;
    if (!mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w]) edge.push([i % w, Math.floor(i / w)]);
  }
  for (let deg = -45; deg < 45; deg += 3) {
    const s = Math.sin((deg * Math.PI) / 180);
    const c = Math.cos((deg * Math.PI) / 180);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of edge) {
      const a = x * c + y * s;
      const b = y * c - x * s;
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < b0) b0 = b;
      if (b > b1) b1 = b;
    }
    smallest = Math.min(smallest, (a1 - a0 + 1) * (b1 - b0 + 1));
  }
  return area / smallest;
}

/** Kemiringan baris teks dalam derajat. Baris yang lurus membuat jumlah tinta per baris berselang-seling tajam. */
export function findTilt(ink: Uint8Array, w: number, h: number, max = 15): number {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < ink.length; i++) if (ink[i]) { xs.push((i % w) - w / 2); ys.push(Math.floor(i / w) - h / 2); }
  if (xs.length < 200) return 0;
  const size = Math.ceil(Math.hypot(w, h)) + 2;
  const score = (deg: number) => {
    const s = Math.sin((deg * Math.PI) / 180);
    const c = Math.cos((deg * Math.PI) / 180);
    const rows = new Float64Array(size);
    for (let i = 0; i < xs.length; i++) rows[Math.round(ys[i] * c - xs[i] * s + size / 2)]++;
    let total = 0;
    for (let i = 1; i < size; i++) total += (rows[i] - rows[i - 1]) ** 2;
    return total;
  };
  let best = 0;
  let top = score(0) * 1.03; // lurus menang bila hampir seri
  for (let d = -max; d <= max; d++) { const v = score(d); if (v > top) { top = v; best = d; } }
  const around = best;
  for (let d = around - 0.75; d <= around + 0.75; d += 0.25) { const v = score(d); if (v > top) { top = v; best = d; } }
  return best;
}

/**
 * Kontras per bagian kecil: tulisan pudar tetap hitam walau ada tepi kertas dan
 * bayangan yang jauh lebih gelap di foto yang sama.
 */
function localInk(plane: Plane, valid: (i: number) => boolean, paper: number): Uint8ClampedArray {
  const { data, w, h } = plane;
  const reach = Math.round(w * 0.035);
  const mean = localMean(plane, reach);
  const squares = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) squares[i] = data[i] * data[i];
  const meanSquare = localMean({ data: squares, w, h }, reach);
  const page = new Uint8ClampedArray(data.length).fill(255);
  for (let i = 0; i < data.length; i++) {
    // Latar yang jauh lebih gelap dari kertas bukan bagian struk
    if (!valid(i) || mean[i] < paper * 0.35) continue;
    const spread = Math.sqrt(Math.max(0, meanSquare[i] - mean[i] * mean[i]));
    // Beda terang di bawah sepersepuluh dianggap serat kertas, bukan tinta
    const ink = (mean[i] - data[i]) / Math.max(spread * 2, mean[i] * 0.1);
    page[i] = 255 * (1 - Math.min(1, Math.max(0, (ink - 0.3) / 0.7)));
  }
  dropBigShapes(page, w, h);
  return page;
}

/** Kontras seragam: lebih halus dan kadang berhasil pada foto yang gagal dengan cara di atas. */
function uniformInk(plane: Plane, valid: (i: number) => boolean, paper: number): Uint8ClampedArray {
  const { data, w } = plane;
  const mean = localMean(plane, Math.round(w * 0.025));
  const ratio = new Uint8Array(data.length).fill(255);
  const hist = new Float64Array(256);
  let count = 0;
  for (let i = 0; i < data.length; i++) {
    if (!valid(i)) continue;
    count++;
    if (mean[i] < paper * 0.35) continue;
    ratio[i] = Math.min(255, (data[i] / Math.max(mean[i], 1)) * 200);
    hist[ratio[i]]++;
  }
  // Yang dianggap hitam mengikuti tinta tergelap di foto ini
  let black = 0;
  for (let seen = 0; black < 160 && seen < count * 0.015; black++) seen += hist[black];
  black = Math.max(70, black);
  const page = new Uint8ClampedArray(data.length);
  for (let i = 0; i < page.length; i++) page[i] = Math.min(1, Math.max(0, (ratio[i] - black) / (188 - black))) ** 2 * 255;
  return page;
}

/** Hapus noda yang terlalu besar untuk sebuah huruf: tepi kertas, garis, jari, lipatan. */
export function dropBigShapes(page: Uint8ClampedArray, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  const shape: number[] = [];
  for (let start = 0; start < page.length; start++) {
    if (seen[start] || page[start] > 160) continue;
    shape.length = 0;
    shape.push(start);
    seen[start] = 1;
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let at = 0; at < shape.length; at++) {
      const i = shape[at];
      const x = i % w;
      const y = (i - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : i, x < w - 1 ? i + 1 : i, y > 0 ? i - w : i, y < h - 1 ? i + w : i]) {
        if (!seen[j] && page[j] <= 160) { seen[j] = 1; shape.push(j); }
      }
    }
    if (y1 - y0 < w * 0.13 && x1 - x0 < w * 0.3) continue;
    for (const i of shape) {
      page[i] = 255;
      // Pinggiran abu-abunya ikut dihapus supaya tidak tersisa garis tipis
      for (const j of [i - 1, i + 1, i - w, i + w, i - 2, i + 2, i - 2 * w, i + 2 * w]) if (j >= 0 && j < page.length && page[j] > 160) page[j] = 255;
    }
  }
}

function planes(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Uint8ClampedArray(w * h);
  const low = new Uint8ClampedArray(w * h);
  for (let i = 0; i < gray.length; i++) {
    const r = data[4 * i];
    const g = data[4 * i + 1];
    const b = data[4 * i + 2];
    gray[i] = 0.3 * r + 0.59 * g + 0.11 * b;
    low[i] = Math.min(r, g, b);
  }
  return { gray, low };
}

function canvasOf(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas tidak tersedia');
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

export interface PrepareOptions {
  /** Lebar kertas pada gambar hasil. */
  width?: number;
  /** Putaran tambahan 90/180/270 untuk foto yang rebah. */
  turn?: number;
  /** Pakai seluruh foto, bila bayangan membuat tepi kertas salah ditemukan. */
  whole?: boolean;
  /** Kontras seragam untuk seluruh foto, bukan per bagian. */
  uniform?: boolean;
}

/** Foto apa pun → kertas struk yang lurus, putih rata, dan siap dibaca. */
export function prepareReceipt(
  image: CanvasImageSource & { width: number; height: number },
  { width = 800, turn = 0, whole = false, uniform = false }: PrepareOptions = {}
): HTMLCanvasElement {
  let source: CanvasImageSource & { width: number; height: number } = image;
  if (turn % 360) {
    const side = turn % 180 !== 0;
    const { canvas, ctx } = canvasOf(side ? image.height : image.width, side ? image.width : image.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((turn * Math.PI) / 180);
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    source = canvas;
  }

  // 1. Temukan kertas dan kemiringannya pada salinan kecil
  const k = Math.min(1, 640 / source.width);
  const small = canvasOf(source.width * k, source.height * k);
  const w = small.canvas.width;
  const h = small.canvas.height;
  small.ctx.drawImage(source, 0, 0, w, h);
  const { gray, low } = planes(small.ctx, w, h);
  const paper = (!whole && findPaper({ data: low, w, h })) || { mask: new Uint8Array(w * h).fill(1), x0: 0, y0: 0, x1: w, y1: h };
  const mean = localMean({ data: gray, w, h }, 10);
  const inside = localMean({ data: paper.mask, w, h }, 8);
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) ink[i] = inside[i] > 0.999 && gray[i] < mean[i] * 0.85 ? 1 : 0;
  const tilt = findTilt(ink, w, h);

  // 2. Potong, luruskan, dan samakan ukurannya
  const pw = paper.x1 - paper.x0;
  const ph = paper.y1 - paper.y0;
  const scale = Math.min(width / pw, 3 / k);
  const rad = (-tilt * Math.PI) / 180;
  const outW = pw * Math.abs(Math.cos(rad)) + ph * Math.abs(Math.sin(rad));
  const outH = ph * Math.abs(Math.cos(rad)) + pw * Math.abs(Math.sin(rad));
  const fit = Math.min(scale, Math.sqrt(9_000_000 / (outW * outH)));
  const place = (ctx: CanvasRenderingContext2D, c: HTMLCanvasElement, what: CanvasImageSource) => {
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(rad);
    ctx.scale(fit, fit);
    ctx.drawImage(what, -(paper.x0 + pw / 2), -(paper.y0 + ph / 2), w, h);
  };
  const out = canvasOf(outW * fit, outH * fit);
  const W = out.canvas.width;
  const H = out.canvas.height;
  out.ctx.fillStyle = '#fff';
  out.ctx.fillRect(0, 0, W, H);
  place(out.ctx, out.canvas, source);

  const stencil = canvasOf(w, h);
  const stencilData = stencil.ctx.createImageData(w, h);
  for (let i = 0; i < paper.mask.length; i++) stencilData.data[4 * i + 3] = inside[i] > 0.6 ? 255 : 0;
  stencil.ctx.putImageData(stencilData, 0, 0);
  const cover = canvasOf(W, H);
  place(cover.ctx, cover.canvas, stencil.canvas);
  const covered = cover.ctx.getImageData(0, 0, W, H).data;

  // 3. Ratakan cahaya: terang tiap piksel dibanding kertas di sekitarnya
  const image2 = out.ctx.getImageData(0, 0, W, H);
  const p = image2.data;
  const full = new Uint8ClampedArray(W * H);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < full.length; i++) {
    full[i] = 0.3 * p[4 * i] + 0.59 * p[4 * i + 1] + 0.11 * p[4 * i + 2];
    if (covered[4 * i + 3] > 127) { sum += full[i]; count++; }
  }
  // Pelembutan tipis menyatukan huruf printer yang berupa titik-titik pudar
  full.set(localMean({ data: full, w: W, h: H }, Math.max(1, Math.round(W / 800))));
  // Di luar kertas diisi rata-rata kertas supaya tepinya tidak terbaca sebagai garis
  const paperMean = count ? sum / count : 255;
  for (let i = 0; i < full.length; i++) if (covered[4 * i + 3] <= 127) full[i] = paperMean;
  const plane = { data: full, w: W, h: H };
  const valid = (i: number) => covered[4 * i + 3] > 127;
  const page = uniform ? uniformInk(plane, valid, paperMean) : localInk(plane, valid, paperMean);
  for (let i = 0; i < page.length; i++) {
    p[4 * i] = p[4 * i + 1] = p[4 * i + 2] = page[i];
    p[4 * i + 3] = 255;
  }
  out.ctx.putImageData(image2, 0, 0);
  return out.canvas;
}
