// Menyalin mesin Tesseract dan data hurufnya dari node_modules ke public/ocr,
// supaya pindai struk berjalan dari situs sendiri tanpa server lain.
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';

const major = JSON.parse(readFileSync('node_modules/tesseract.js/package.json', 'utf8')).version.split('.')[0];
const folder = `/ocr/v${major}`;
// Berkas ini disimpan browser selamanya, jadi foldernya harus ikut berganti bersama versinya
if (!readFileSync('lib/receipt-scan.ts', 'utf8').includes(`'${folder}'`)) {
  throw new Error(`OCR_ASSETS di lib/receipt-scan.ts harus '${folder}'`);
}

const files = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  // Browser memilih satu sesuai kemampuan prosesornya
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};
rmSync('public/ocr', { recursive: true, force: true });
mkdirSync(`public${folder}`, { recursive: true });
for (const [name, from] of Object.entries(files)) cpSync(`node_modules/${from}`, `public${folder}/${name}`);
