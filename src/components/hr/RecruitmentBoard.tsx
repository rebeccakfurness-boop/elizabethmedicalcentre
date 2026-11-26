'use client';

import Link from 'next/link';
import { Fragment, startTransition, useState } from 'react';
import { moveApplicant } from '@/app/actions/recruitment';
import { STAGE_LABELS, STAGES, type Stage } from '@/lib/hr-shared';

export interface BoardApplicant {
  id: number;
  name: string;
  stage: Stage;
  position: number;
  opening_title: string | null;
  rating: number | null;
  interview_at: string | null;
  nationality: string | null;
  comment_count: number;
  has_cv: boolean;
  created: string;
}

const STAGE_TONE: Record<Stage, string> = {
  applied: 'bg-line/50',
  screening: 'bg-sky-50',
  interview: 'bg-amber-50',
  offer: 'bg-violet-50',
  hired: 'bg-teal-soft/60',
  rejected: 'bg-stone-100',
};

export function RecruitmentBoard({ applicants: initial }: { applicants: BoardApplicant[] }) {
  const [items, setItems] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    setItems(initial);
  }
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<{ stage: Stage; index: number } | null>(null);
  const [error, setError] = useState('');

  function indexAt(e: React.DragEvent<HTMLElement>, stage: Stage) {
    const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-applicant-id]')).filter((el) => Number(el.dataset.applicantId) !== dragId);
    const i = els.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    });
    return i === -1 ? items.filter((a) => a.stage === stage && a.id !== dragId).length : i;
  }

  function drop(stage: Stage, index: number) {
    const id = dragId;
    setDragId(null);
    setOver(null);
    const a = items.find((x) => x.id === id);
    if (!a || id == null) return;
    const others = items.filter((x) => x.stage === stage && x.id !== id);
    const column = [...others.slice(0, index), { ...a, stage }, ...others.slice(index)];
    const before = items;
    setItems([...items.filter((x) => x.stage !== stage && x.id !== id), ...column.map((x, i) => ({ ...x, position: i + 1 }))]);
    setError('');
    startTransition(async () => {
      const res = await moveApplicant(id, stage, column.map((x) => x.id));
      if (res.error) {
        setItems(before);
        setError(res.error);
      }
    });
  }

  return (
    <div>
      {error ? <p role="alert" className="mb-2 text-sm text-red-700">{error}</p> : null}
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8">
        {STAGES.map((stage) => {
          const col = items.filter((a) => a.stage === stage).sort((x, y) => x.position - y.position);
          const isOver = over?.stage === stage;
          return (
            <section
              key={stage}
              aria-label={STAGE_LABELS[stage]}
              onDragOver={(e) => {
                e.preventDefault();
                const index = indexAt(e, stage);
                if (over?.stage !== stage || over.index !== index) setOver({ stage, index });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(stage, indexAt(e, stage));
              }}
              className={`flex w-64 shrink-0 flex-col rounded-2xl p-2 ${isOver ? 'ring-2 ring-teal' : ''} ${STAGE_TONE[stage]}`}
            >
              <h2 className="mb-2 flex items-center justify-between px-1 font-label text-xs font-bold uppercase tracking-wider text-ink-soft">
                <span>{STAGE_LABELS[stage]}</span>
                <span className="rounded-full bg-white px-2 py-0.5">{col.length}</span>
              </h2>
              <ul className="flex min-h-16 flex-col gap-2">
                {col.map((a, i) => (
                  <Fragment key={a.id}>
                    {isOver && over.index === i && dragId !== a.id ? <li aria-hidden="true" className="h-1.5 rounded-full bg-teal" /> : null}
                    <li
                      draggable
                      data-applicant-id={a.id}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(a.id));
                        setDragId(a.id);
                      }}
                      className={`cursor-grab rounded-xl border border-line bg-white p-3 shadow-sm active:cursor-grabbing ${dragId === a.id ? 'opacity-40' : ''}`}
                    >
                      <Link href={`/dashboard/hr/recruitment/applicants/${a.id}`} draggable={false} className="block text-sm font-semibold text-ink hover:text-teal">{a.name}</Link>
                      <p className="text-xs text-ink-soft">{a.opening_title ?? 'No role'}{a.nationality ? ` · ${a.nationality}` : ''}</p>
                      <p className="mt-1 flex flex-wrap gap-2 text-[11px] text-ink-soft">
                        {a.rating ? <span className="text-amber-700">{'★'.repeat(a.rating)}</span> : null}
                        {a.interview_at ? <span className="rounded bg-amber-100 px-1 text-amber-900">📅 {a.interview_at}</span> : null}
                        {a.has_cv ? <span>📄 CV</span> : null}
                        {a.comment_count ? <span>💬 {a.comment_count}</span> : null}
                        <span>{a.created}</span>
                      </p>
                    </li>
                  </Fragment>
                ))}
                {isOver && over.index >= col.filter((a) => a.id !== dragId).length ? <li aria-hidden="true" className="h-1.5 rounded-full bg-teal" /> : null}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
