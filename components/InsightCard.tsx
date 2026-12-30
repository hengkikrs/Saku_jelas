'use client';

import React from 'react';
import { ChevronRight, CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { Condition, ConditionMood, SignalTone } from '@/lib/condition';
import type { AppTab } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Mascot, type MascotPose } from './Mascot';
import { Card } from './ui';

const POSE: Record<ConditionMood, MascotPose> = {
  kacau: 'sedih',
  waspada: 'waspada',
  cukup: 'santai',
  aman: 'senang',
  mantap: 'raja',
  baru: 'mikir',
};

const TITLE_TONE: Record<ConditionMood, string> = {
  kacau: 'text-out',
  waspada: 'text-warn',
  cukup: 'text-ink',
  aman: 'text-in',
  mantap: 'text-in',
  baru: 'text-ink',
};

const TONE: Record<SignalTone, { icon: typeof Info; className: string; label: string }> = {
  bad: { icon: CircleAlert, className: 'text-out', label: 'Masalah' },
  warn: { icon: TriangleAlert, className: 'text-warn', label: 'Perlu dijaga' },
  ok: { icon: Info, className: 'text-ink-3', label: 'Info' },
  good: { icon: CircleCheck, className: 'text-in', label: 'Bagus' },
};

/** Keadaan keuangan sekarang, dengan stiker kapibara yang suasananya mengikuti keadaan itu. */
export function InsightCard({ condition, onNavigate }: { condition: Condition; onNavigate: (tab: AppTab) => void }) {
  const { mood, title, note, signals } = condition;
  return (
    <Card aria-label="CuanChill Insight" data-mood={mood} className="p-4 sm:p-5">
      <div className="flex items-center gap-4 sm:items-start sm:gap-6">
        <Mascot pose={POSE[mood]} className="h-28 shrink-0 sm:h-52" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium text-ink-2 sm:text-base">CuanChill Insight</h2>
          <p className={cn('font-display text-xl leading-tight font-semibold text-balance sm:text-2xl', TITLE_TONE[mood])}>
            {title}
          </p>
          <p className="mt-1 text-sm text-ink-2 sm:text-[15px]">{note}</p>
          <SignalList signals={signals} onNavigate={onNavigate} className="mt-2.5 max-sm:hidden" />
        </div>
      </div>
      <SignalList signals={signals} onNavigate={onNavigate} className="mt-3 border-t border-line pt-1.5 sm:hidden" />
    </Card>
  );
}

function SignalList({
  signals,
  onNavigate,
  className,
}: {
  signals: Condition['signals'];
  onNavigate: (tab: AppTab) => void;
  className: string;
}) {
  return (
    <ul className={cn('-mx-2', className)}>
      {signals.map((s) => {
        const { icon: Icon, className: color, label } = TONE[s.tone];
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onNavigate(s.tab)}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[15px] leading-snug text-ink transition-colors hover:bg-sunken"
            >
              <Icon className={cn('h-5 w-5 shrink-0', color)} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="sr-only">{label}: </span>
                {s.text.replaceAll('Rp ', 'Rp\u00a0')}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
