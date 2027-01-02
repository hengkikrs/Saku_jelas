'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatRupiah } from '@/lib/finance-utils';
import { FLOW_NODE_WIDTH, computeMoneyFlow, type FlowNode } from '@/lib/insights';
import type { CategoryBook } from '@/lib/categories';
import type { TransactionItem } from '@/lib/types';
import { useCapy } from '@/lib/capy';
import { TitleIkon, ikonSrc, type IkonName } from './Ikon';
import { useStore } from './StoreProvider';
import { Card, SectionHeading } from './ui';

function nodeColor(node: FlowNode, categories: CategoryBook): string {
  if (node.kind === 'hub') return 'var(--brand)';
  if (node.kind === 'saved') return '#e0a031';
  if (node.kind === 'reserve') return '#a99bb8';
  // Semua sumber pemasukan hijau supaya tidak tertukar dengan kategori belanja
  if (node.kind === 'income') return '#5b9c74';
  return node.category ? categories.style(node.category).color : 'var(--edge)';
}

function nodeIcon(node: FlowNode, categories: CategoryBook): IkonName | null {
  if (node.kind === 'saved') return 'celeng';
  if (node.kind === 'reserve') return 'dompet';
  return node.category ? categories.style(node.category).icon : null;
}

const ICON = 26;

/** Dari mana uang datang dan ke mana perginya. Tebal pita sebanding dengan nominalnya. */
export function MoneySankey({ transactions }: { transactions: TransactionItem[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const capy = useCapy() ?? 'l';
  const { categories } = useStore();
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const flow = useMemo(() => computeMoneyFlow(transactions, Math.max(width, 280)), [transactions, width]);
  const byId = useMemo(() => new Map(flow.nodes.map((n) => [n.id, n])), [flow]);
  const focus = active ? byId.get(active) : undefined;
  const narrow = width < 560;
  const hub = byId.get('hub');
  const labelOf = (node: FlowNode) => (node.category ? categories.name(node.category) : node.label);
  const percent = (value: number) => Math.round((value / flow.total) * 100);

  return (
    <Card>
      <SectionHeading
        title={<>Aliran uang<TitleIkon name="ombak" /></>}
        description="Tebal pita mengikuti nominalnya. Sentuh satu pita untuk melihat porsinya."
      />
      <div ref={boxRef} className="mt-5">
        {flow.nodes.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-3">Belum ada uang masuk atau keluar pada periode ini.</p>
        ) : width > 0 ? (
          <svg
            width={width}
            height={flow.height + 26}
            viewBox={`0 -26 ${width} ${flow.height + 26}`}
            role="group"
            aria-label={`Diagram aliran uang, total ${formatRupiah(flow.total)}`}
            onMouseLeave={() => setActive(null)}
          >
            {flow.links.map((link) => {
              const node = byId.get(link.nodeId)!;
              const on = active === link.nodeId;
              return (
                <path
                  key={link.id}
                  d={link.path}
                  fill={nodeColor(node, categories)}
                  fillOpacity={active ? (on ? 0.72 : 0.16) : 0.42}
                  className="transition-[fill-opacity] duration-150"
                  onMouseEnter={() => setActive(link.nodeId)}
                  onClick={() => setActive(on ? null : link.nodeId)}
                />
              );
            })}
            {flow.nodes.map((node) => {
              const right = node.x > width / 2;
              const isHub = node.kind === 'hub';
              const cy = node.y + node.height / 2;
              const textX = right ? node.x - 8 : FLOW_NODE_WIDTH + 8;
              const icon = nodeIcon(node, categories);
              const labelX = textX + (icon ? (right ? -1 : 1) * (ICON + 5) : 0);
              const name = labelOf(node);
              const short = name.split(' ')[0];
              const label = narrow && name.length > 15 ? (short.length > 14 ? `${short.slice(0, 13)}…` : short) : name;
              return (
                <g
                  key={node.id}
                  {...(!isHub && {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `${name}, ${formatRupiah(node.value)}, ${percent(node.value)} persen`,
                    onMouseEnter: () => setActive(node.id),
                    onFocus: () => setActive(node.id),
                    onBlur: () => setActive(null),
                    onClick: () => setActive(node.id),
                  })}
                  className={isHub ? undefined : 'cursor-pointer outline-none'}
                >
                  <rect
                    x={node.x}
                    y={node.y}
                    width={FLOW_NODE_WIDTH}
                    height={node.height}
                    rx={Math.min(4, node.height / 2)}
                    fill={nodeColor(node, categories)}
                    stroke={active === node.id ? 'var(--ink)' : 'var(--donut-line)'}
                    strokeWidth={active === node.id ? 2.5 : 1.5}
                  />
                  {icon && (
                    <image
                      href={ikonSrc(icon, capy)}
                      x={right ? textX - ICON : textX}
                      y={cy - ICON / 2}
                      width={ICON}
                      height={ICON}
                    />
                  )}
                  {!isHub && (
                    <text
                      x={labelX}
                      y={cy}
                      textAnchor={right ? 'end' : 'start'}
                      className="fill-ink"
                      stroke="var(--surface)"
                      strokeWidth={3.5}
                      strokeLinejoin="round"
                      paintOrder="stroke"
                    >
                      <tspan x={labelX} dy="-0.2em" className="font-display text-[13px] font-medium sm:text-[15px]">
                        {label}
                      </tspan>
                      <tspan x={labelX} dy="1.25em" className="text-xs font-bold tabular-nums sm:text-[13px]">
                        {formatRupiah(node.value, narrow)}
                      </tspan>
                    </text>
                  )}
                </g>
              );
            })}
            {hub && (
              <text x={hub.x + FLOW_NODE_WIDTH / 2} y={hub.y - 9} textAnchor="middle" className="fill-ink font-display text-[13px] font-medium sm:text-[15px]">
                {narrow ? formatRupiah(hub.value, true) : `Uang tersedia ${formatRupiah(hub.value)}`}
              </text>
            )}
          </svg>
        ) : (
          <div className="h-80" />
        )}
      </div>
      {flow.nodes.length > 0 && (
        <p className="mt-4 rounded-xl bg-sunken px-4 py-2.5 text-sm text-ink-2" aria-live="polite">
          {focus ? (
            <>
              <strong className="text-ink">{labelOf(focus)}</strong> {formatRupiah(focus.value)}, {percent(focus.value)}% dari
              uang yang {focus.kind === 'income' || focus.kind === 'reserve' ? 'tersedia' : 'dibagi'}.
            </>
          ) : byId.has('reserve') ? (
            `Pengeluaran lebih besar ${formatRupiah(byId.get('reserve')!.value)} dari pemasukan periode ini.`
          ) : (
            `Dari ${formatRupiah(flow.total)} yang masuk, ${percent(byId.get('saved')?.value ?? 0)}% masih tersisa.`
          )}
        </p>
      )}
    </Card>
  );
}
