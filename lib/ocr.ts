/**
 * Pemindai struk. Hanya memakai Request, Response, dan fetch bawaan, sehingga
 * kode yang sama jalan di Next.js, Cloudflare Workers, dan Cloudflare Pages.
 */
import {
  DISTRICTS,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type District,
  type ExpenseCategory,
  type PaymentMethod,
} from './types';
import { getTodayDateStr, normalizeDistrict } from './finance-utils';

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const MAX_BASE64_LENGTH = 7_500_000; // ~5.5MB decoded image limit

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

type OcrRequest = { imageBase64: string; mimeType: (typeof ALLOWED_MIME_TYPES)[number] };

function parseRequest(body: unknown): OcrRequest | null {
  const { imageBase64, mimeType } = (body ?? {}) as Record<string, unknown>;
  if (typeof imageBase64 !== 'string' || imageBase64.length < 50) return null;
  if (imageBase64.length > MAX_BASE64_LENGTH) return null;
  if (!ALLOWED_MIME_TYPES.includes(mimeType as OcrRequest['mimeType'])) return null;
  return { imageBase64, mimeType: mimeType as OcrRequest['mimeType'] };
}

type Interaction = {
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
};

function outputText(interaction: Interaction): string {
  return (interaction.steps ?? [])
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('')
    .trim();
}

const ocrResponseSchema = {
  type: 'object',
  properties: {
    merchant: {
      type: 'string',
      description: 'Nama toko, restoran, minimarket, atau penjual pada struk.',
    },
    title: {
      type: 'string',
      description:
        'Ringkasan singkat transaksi dalam Bahasa Indonesia (2-5 kata, misal: Kopi & Croissant).',
    },
    location: {
      type: 'string',
      description: 'Kota, kecamatan, jalan, atau nama cabang yang tertera pada struk.',
    },
    address: {
      type: 'string',
      description: 'Alamat lengkap jika terbaca pada struk.',
    },
    district: {
      type: 'string',
      enum: [...DISTRICTS],
      description: 'Pilih wilayah terdekat yang paling sesuai dari daftar.',
    },
    date: {
      type: 'string',
      description: 'Tanggal transaksi format YYYY-MM-DD.',
    },
    time: {
      type: 'string',
      description: 'Jam transaksi format HH:MM (24 jam). Jika tidak ada gunakan 12:00.',
    },
    subtotal: {
      type: 'number',
      description: 'Subtotal sebelum pajak/diskon dalam angka Rupiah murni.',
    },
    tax: {
      type: 'number',
      description: 'Nilai pajak/PPN jika ada dalam angka Rupiah murni (0 jika tidak ada).',
    },
    discount: {
      type: 'number',
      description: 'Nilai diskon positif jika ada dalam angka Rupiah murni (0 jika tidak ada).',
    },
    total: {
      type: 'number',
      description: 'Total pembayaran akhir dalam angka Rupiah murni (tanpa titik/koma).',
    },
    paymentMethod: {
      type: 'string',
      enum: [...PAYMENT_METHODS],
      description: 'Metode pembayaran yang terdeteksi.',
    },
    category: {
      type: 'string',
      enum: [...EXPENSE_CATEGORIES],
      description: 'Kategori pengeluaran paling relevan.',
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          qty: { type: 'number' },
          price: { type: 'number' },
        },
        required: ['name', 'qty', 'price'],
      },
      description: 'Daftar item pembelian yang terbaca pada struk.',
    },
    rawText: {
      type: 'string',
      description: 'Salinan teks mentah hasil OCR dari struk agar pengguna bisa memverifikasi.',
    },
    confidence: {
      type: 'string',
      enum: ['tinggi', 'sedang', 'rendah'],
      description: 'Tingkat kejelasan pembacaan teks struk.',
    },
  },
  required: [
    'merchant',
    'title',
    'location',
    'address',
    'district',
    'date',
    'time',
    'subtotal',
    'tax',
    'discount',
    'total',
    'paymentMethod',
    'category',
    'items',
    'rawText',
    'confidence',
  ],
};

function safeDate(raw: unknown): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return getTodayDateStr();
}

function safeTime(raw: unknown): string {
  if (typeof raw === 'string' && /^\d{2}:\d{2}$/.test(raw)) return raw;
  return '12:00';
}

function safeEnum<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof raw === 'string' && allowed.includes(raw as T)
    ? (raw as T)
    : fallback;
}

export async function handleOcr(req: Request, apiKey: string | undefined): Promise<Response> {
  try {
    const body = await req.json();
    const parsedReq = parseRequest(body);

    if (!parsedReq) {
      return Response.json(
        {
          error:
            'Format gambar tidak valid atau ukuran file terlalu besar (maks. 5 MB, JPG/PNG/WebP).',
        },
        { status: 400 }
      );
    }

    const { imageBase64, mimeType } = parsedReq;
    // Strip optional data URL prefix if client sent one
    const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
      return Response.json(
        {
          error:
            'Kunci API Gemini belum dikonfigurasi di server. Tambahkan GEMINI_API_KEY di pengaturan server.',
        },
        { status: 503 }
      );
    }

    const geminiRes = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        model: 'gemini-helium',
        system_instruction:
          'Anda adalah sistem OCR struk pembayaran Indonesia yang sangat teliti. ' +
          'Baca seluruh teks yang terlihat pada foto struk belanja, kafe, restoran, SPBU, atau bukti transfer. ' +
          'Ekstrak angka Rupiah sebagai angka murni (misal Rp 95.460 -> 95460). ' +
          'Jika suatu informasi tidak tertera di struk, isi string kosong atau 0 tanpa mengarang angka palsu. ' +
          'Pertahankan bahasa Indonesia yang rapi dan jelas.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanedBase64,
          },
          {
            type: 'text',
            text:
              'Ekstrak seluruh informasi transaksi dari struk pembayaran ini dalam format JSON sesuai skema. ' +
              'Sertakan daftar item beserta harga dan teks mentah OCR selengkap mungkin.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ocrResponseSchema,
        },
        store: false,
      }),
    });
    if (!geminiRes.ok) throw new Error(`${geminiRes.status} ${await geminiRes.text()}`);

    const rawOutput = outputText((await geminiRes.json()) as Interaction);
    if (!rawOutput) {
      return Response.json(
        {
          error:
            'Teks tidak dapat terbaca dari gambar tersebut. Pastikan foto struk terang dan tidak buram.',
        },
        { status: 422 }
      );
    }

    const data = JSON.parse(rawOutput) as Record<string, unknown>;
    const rawLocation = String(data.location ?? data.address ?? '').trim();
    const detectedDistrict = safeEnum<District>(
      data.district,
      DISTRICTS,
      normalizeDistrict(rawLocation || String(data.merchant ?? ''))
    );

    const items = Array.isArray(data.items)
      ? data.items
          .slice(0, 30)
          .map((item) => {
            const obj = (item ?? {}) as Record<string, unknown>;
            return {
              name: String(obj.name ?? '').slice(0, 120),
              qty: Number.isFinite(Number(obj.qty)) && Number(obj.qty) > 0 ? Number(obj.qty) : 1,
              price: Number.isFinite(Number(obj.price)) && Number(obj.price) >= 0 ? Math.round(Number(obj.price)) : 0,
            };
          })
          .filter((i) => i.name.trim().length > 0)
      : [];

    const total = Math.max(0, Math.round(Number(data.total) || 0));
    const subtotal = Math.max(0, Math.round(Number(data.subtotal) || total));
    const tax = Math.max(0, Math.round(Number(data.tax) || 0));
    const discount = Math.max(0, Math.round(Number(data.discount) || 0));

    return Response.json({
      merchant: String(data.merchant ?? '').trim().slice(0, 100) || 'Toko Tidak Terbaca',
      title: String(data.title ?? '').trim().slice(0, 120) || 'Pembelian dari Struk',
      location: rawLocation.slice(0, 160),
      address: String(data.address ?? '').trim().slice(0, 200),
      district: detectedDistrict,
      date: safeDate(data.date),
      time: safeTime(data.time),
      subtotal,
      tax,
      discount,
      total,
      paymentMethod: safeEnum<PaymentMethod>(data.paymentMethod, PAYMENT_METHODS, 'QRIS'),
      category: safeEnum<ExpenseCategory>(data.category, EXPENSE_CATEGORIES, 'Lainnya'),
      items,
      rawText: String(data.rawText ?? '').trim().slice(0, 4000),
      confidence: safeEnum(data.confidence, ['tinggi', 'sedang', 'rendah'] as const, 'sedang'),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
      return Response.json(
        {
          error:
            'Kunci API Gemini tidak valid atau belum aktif. Periksa GEMINI_API_KEY di pengaturan server.',
        },
        { status: 403 }
      );
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      return Response.json(
        {
          error:
            'Batas kuota pemindaian sementara tercapai. Silakan coba lagi beberapa saat lagi.',
        },
        { status: 429 }
      );
    }
    console.error('OCR route error:', message);
    return Response.json(
      {
        error:
          'Gagal membaca teks struk. Coba unggah gambar yang lebih jelas dengan pencahayaan cukup.',
      },
      { status: 500 }
    );
  }
}
