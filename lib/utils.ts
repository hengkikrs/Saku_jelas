import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { getTodayDateStr } from './dates'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Mengunduh teks sebagai berkas; nama berkasnya diberi tanggal hari ini. */
export function downloadText(name: string, extension: 'csv' | 'json', text: string) {
  const type = extension === 'csv' ? 'text/csv' : 'application/json';
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8;` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}-${getTodayDateStr()}.${extension}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
