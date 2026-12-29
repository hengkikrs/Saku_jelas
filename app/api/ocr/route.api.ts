import { handleOcr } from '@/lib/ocr';

export function POST(req: Request) {
  return handleOcr(req, process.env.GEMINI_API_KEY);
}
