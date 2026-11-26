'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { checkIn, checkOut } from '@/app/actions/attendance';

/** Asks the browser for a location (optional; carries on without it after a few seconds or if refused). */
function locate(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  });
}

export function CheckInCard({ checkedInAt, checkedOutAt, shift, compact = false }: { checkedInAt: string | null; checkedOutAt: string | null; shift: string; compact?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ error?: string; ok?: string }>({});
  const act = (fn: typeof checkIn) =>
    start(async () => {
      setMessage({});
      const pos = await locate();
      const res = await fn(pos?.lat ?? null, pos?.lng ?? null);
      setMessage(res);
      router.refresh();
    });
  const state = !checkedInAt ? 'in' : !checkedOutAt ? 'out' : 'done';
  return (
    <section className={`rounded-2xl p-4 ${state === 'in' ? 'bg-clay text-cream' : state === 'out' ? 'bg-teal text-cream' : 'bg-teal-soft text-teal-deep'} ${compact ? '' : 'sm:p-6'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-label text-xs font-bold uppercase tracking-wider opacity-80">Today’s attendance · shift {shift}</p>
          <p className="text-lg font-semibold">
            {state === 'in' ? 'You haven’t checked in yet' : state === 'out' ? `Checked in at ${checkedInAt}` : `Checked in ${checkedInAt} · out ${checkedOutAt}`}
          </p>
        </div>
        {state !== 'done' ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => act(state === 'in' ? checkIn : checkOut)}
            className="btn bg-cream text-pulse hover:bg-white"
          >
            {pending ? 'Saving…' : state === 'in' ? 'Check in' : 'Check out'}
          </button>
        ) : <span className="text-sm">Done for today ✓</span>}
      </div>
      {message.error ? <p role="alert" className="mt-2 text-sm font-semibold">{message.error}</p> : null}
      {message.ok ? <p role="status" className="mt-2 text-sm">{message.ok}</p> : null}
      {state === 'in' && !compact ? <p className="mt-2 text-xs opacity-80">Your browser may ask to share your location. It’s only used to check you’re at the clinic.</p> : null}
    </section>
  );
}
