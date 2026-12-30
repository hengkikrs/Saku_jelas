import { DurableObject } from 'cloudflare:workers';

const DAY = 86_400_000;

/**
 * Penghitung pemakaian AI satu jaringan pada satu hari, lihat `withinDay` di `api.ts`. Hanya angkanya yang
 * disimpan, dan dihapus setelah harinya lewat.
 */
export class AiQuota extends DurableObject {
  /** Mencatat satu pemakaian. false bila jatahnya sudah habis. */
  async take(task: string, max: number): Promise<boolean> {
    const { storage } = this.ctx;
    const used = (await storage.get<number>(task)) ?? 0;
    if (used >= max) return false;
    await storage.put(task, used + 1);
    if ((await storage.getAlarm()) === null) await storage.setAlarm((Math.floor(Date.now() / DAY) + 1) * DAY);
    return true;
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
