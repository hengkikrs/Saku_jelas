'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, ClipboardCheck, Loader2 } from 'lucide-react';
import { savedAmount } from '@/lib/accounts';
import { AiError, askAi, problemText } from '@/lib/ask-ai';
import { formatDateId, formatRupiah, getTodayDateStr } from '@/lib/finance-utils';
import { withCurrentNames } from '@/lib/categories';
import { computeAdvice, loadAdvice, readAdvice, storeAdvice, type Advice, type SavedAdvice } from '@/lib/money-advice';
import { collectFacts } from '@/lib/money-facts';
import {
  MIN_DAYS,
  MIN_TRANSACTIONS,
  enoughFacts,
  moneyType,
  rateTypes,
  type Check,
  type MoneyTypeId,
} from '@/lib/money-type';
import { useFirebaseAuth } from './FirebaseProvider';
import { TitleIkon } from './Ikon';
import { Mascot, type MascotPose } from './Mascot';
import { useStore } from './StoreProvider';
import { Card, CategoryIcon, Pill, ProgressBar, SectionHeading, TintIcon, btnPrimary, btnSecondary } from './ui';

const POSE: Record<MoneyTypeId, MascotPose> = {
  planner: 'mikir',
  strategist: 'raja',
  saver: 'nabung',
  enjoyer: 'santai',
  explorer: 'jelajah',
  investor: 'investasi',
  provider: 'raja',
  minimalist: 'santai',
  spontaneous: 'jelajah',
  balancer: 'santai',
  optimizer: 'mikir',
  giver: 'nabung',
  essentialist: 'nabung',
  adaptive: 'jelajah',
  visionary: 'investasi',
  tracker: 'struk',
};

function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="space-y-3.5">
      {checks.map((c) => (
        <li key={c.text} className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-ink-2">{c.text}</span>
            <span className="shrink-0 font-bold text-ink tabular-nums">{c.value}</span>
          </div>
          <ProgressBar value={c.met * 100} label={`Terpenuhi: ${c.text}`} tone={c.met >= 1 ? 'safe' : 'warning'} />
        </li>
      ))}
    </ul>
  );
}

export function MoneyType() {
  const { user } = useFirebaseAuth();
  const { mode } = useStore();
  const uid = mode === 'cloud' ? (user?.uid ?? null) : null;
  // Penilaian disimpan per akun, jadi ganti akun berarti mulai dari penilaian akun itu
  return <Assessment key={uid ?? 'local'} uid={uid} />;
}

function Assessment({ uid }: { uid: string | null }) {
  const { transactions, budgets, goals, wealth, categories } = useStore();
  const today = getTodayDateStr();
  const facts = useMemo(
    () => collectFacts({ transactions, budgets, goals, wealth }, today),
    [transactions, budgets, goals, wealth, today]
  );
  const rated = useMemo(() => rateTypes(facts), [facts]);
  const mark = useMemo(
    () =>
      [
        transactions.length,
        transactions.reduce((sum, t) => sum + t.amount, 0),
        budgets.reduce((sum, b) => sum + b.limitAmount, budgets.length),
        goals.reduce((sum, g) => sum + g.currentAmount, goals.length + savedAmount(wealth.transfers)),
        wealth.items.length,
      ].join(':'),
    [transactions, budgets, goals, wealth]
  );

  const [saved, setSaved] = useState<SavedAdvice | null>(() => loadAdvice(uid));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<MoneyTypeId | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const enough = enoughFacts(facts);
  const advice = enough ? saved : null;
  const stale = advice !== null && advice.mark !== mark;

  const assess = async () => {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setNotice(null);
    let next: Advice | null = null;
    let problem = '';
    try {
      next = readAdvice(await askAi('tipe', JSON.stringify(facts), controller.signal), facts);
      if (!next) problem = problemText('busy');
    } catch (err) {
      if (controller.signal.aborted) return;
      problem = problemText(err instanceof AiError ? err.problem : 'busy');
    }
    setBusy(false);
    if (!next && saved?.by === 'ai') {
      setNotice(`${problem} Penilaian sebelumnya tetap ditampilkan.`);
      return;
    }
    if (!next) setNotice(`${problem} Tipe dan saran di bawah dihitung dari kriterianya, tanpa AI.`);
    const result: SavedAdvice = { ...(next ?? computeAdvice(facts)), date: today, mark };
    setSaved(result);
    storeAdvice(uid, result);
  };

  const type = advice && moneyType(advice.type);
  const own = advice && rated.find((t) => t.id === advice.type);
  const button = (
    <button type="button" disabled={busy} onClick={() => void assess()} className={advice ? btnSecondary : btnPrimary}>
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
      )}
      {busy ? 'AI sedang menilai...' : advice ? 'Nilai ulang dengan AI' : 'Nilai dengan AI'}
    </button>
  );

  return (
    <div className="space-y-6">
      {notice && (
        <p
          role="status"
          className="flex items-start gap-2.5 rounded-xl border-2 border-warn/30 bg-warn-soft p-3.5 text-sm text-warn"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {notice}
        </p>
      )}

      {!advice || !type || !own ? (
        <Card className="flex items-center gap-4 sm:gap-6">
          <Mascot pose="mikir" className="h-32 shrink-0 max-sm:hidden sm:h-44" />
          <div className="min-w-0 flex-1 space-y-4">
            <SectionHeading
              title={<>Tipe keuangan<TitleIkon name="dompet" /></>}
              description="AI menilai catatan 90 hari terakhir, memilih satu dari 16 tipe, lalu memberi saran pengeluaran."
            />
            {enough ? (
              <>
                {button}
                <p className="text-sm text-ink-3">
                  Yang dikirim ke AI hanya ringkasan angka. Nama toko, catatan, lokasi, dan nomor rekening tidak ikut dikirim.
                </p>
              </>
            ) : (
              <p className="rounded-xl bg-sunken p-4 text-[15px] text-ink-2">
                Perlu minimal {MIN_TRANSACTIONS} catatan dalam rentang {MIN_DAYS} hari. Sekarang ada{' '}
                {facts.transactions} catatan{facts.days ? ` dalam ${facts.days} hari` : ''}.
              </p>
            )}
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <Card className="space-y-5 lg:col-span-7">
            <div className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold text-ink">Tipe keuangan<TitleIkon name="dompet" /></h2>
                <p className="mt-1 font-display text-3xl leading-tight font-semibold text-balance text-ink sm:text-[42px]">
                  {type.name}
                </p>
                <p className="mt-1 text-[15px] text-ink-2">{type.tagline}</p>
              </div>
              <Mascot pose={POSE[type.id]} className="h-28 shrink-0 sm:h-40" />
            </div>
            <p className="max-w-prose text-[15px] leading-relaxed text-ink">{withCurrentNames(advice.reason, categories)}</p>
            {advice.second && (
              <p className="text-sm text-ink-2">
                Juga terlihat seperti <span className="font-bold text-ink">{moneyType(advice.second).name}</span>.
              </p>
            )}
            <div className="border-t-2 border-line pt-5">
              <h3 className="mb-3.5 text-base font-semibold text-ink">Kriteria dan angka Anda sekarang</h3>
              <Checks checks={own.checks} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-line pt-4">
              <p className="min-w-0 flex-1 basis-52 text-sm text-ink-3">
                {advice.by === 'ai' ? 'Dinilai AI' : 'Dihitung tanpa AI'} pada {formatDateId(advice.date, 'long')}.
                {stale && ' Catatan Anda sudah berubah sejak itu.'}
              </p>
              {(stale || busy || advice.by === 'device') && button}
            </div>
          </Card>

          <Card className="lg:col-span-5">
            <SectionHeading
              title={<>Saran pengeluaran<TitleIkon name="celeng" /></>}
              description="Angka hemat adalah perkiraan."
            />
            <ul className="mt-3 divide-y divide-line">
              {advice.tips.map((tip) => (
                <li key={tip.title} className="flex gap-3 py-4 last:pb-0">
                  {tip.category ? (
                    <CategoryIcon category={tip.category} />
                  ) : (
                    <TintIcon color="#90b799" icon="celeng" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <h3 className="text-base leading-snug font-semibold text-ink">{withCurrentNames(tip.title, categories)}</h3>
                    <p className="text-sm leading-relaxed text-ink-2">{withCurrentNames(tip.detail, categories)}</p>
                    {tip.saving > 0 && (
                      <Pill tone="in" className="text-sm">
                        Hemat sekitar {formatRupiah(tip.saving)} per bulan
                      </Pill>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      <Card>
        <SectionHeading
          title={<>16 tipe dan kriterianya<TitleIkon name="target" /></>}
          description={
            enough
              ? 'Skor dihitung dari catatan Anda, dari yang paling cocok. Buka satu tipe untuk melihat kriterianya.'
              : 'Buka satu tipe untuk melihat kriterianya.'
          }
        />
        {/* Dua daftar terpisah supaya membuka satu tipe tidak melubangi kolom sebelahnya */}
        <div className="mt-4 grid grid-cols-1 items-start gap-x-8 border-t-2 border-line lg:grid-cols-2">
          {[rated.slice(0, 8), rated.slice(8)].map((column, i) => (
            <ul key={i}>
              {column.map((t) => (
                <li key={t.id} className="border-b border-line">
                  <button
                    type="button"
                    aria-expanded={open === t.id}
                    onClick={() => setOpen(open === t.id ? null : t.id)}
                    className="flex w-full items-center gap-3 rounded-lg px-1 py-3 text-left hover:bg-sunken"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-ink">{t.name}</span>
                      <span className="block text-sm text-ink-3">{t.tagline}</span>
                    </span>
                    {enough && <span className="shrink-0 font-bold text-ink-2 tabular-nums">{t.score}</span>}
                    {open === t.id ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                    )}
                  </button>
                  {open === t.id && (
                    <div className="px-1 pt-1 pb-4">
                      <Checks checks={t.checks} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </Card>
    </div>
  );
}
