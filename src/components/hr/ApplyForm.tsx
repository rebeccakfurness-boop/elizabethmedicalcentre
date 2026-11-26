'use client';

import { useActionState } from 'react';
import { submitApplication } from '@/app/actions/recruitment';

export function ApplyForm({ openingId }: { openingId: number }) {
  const [state, action, pending] = useActionState(submitApplication, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="opening_id" value={openingId} />
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">Full name *</label><input className="input" id="name" name="name" required autoComplete="name" /></div>
        <div><label className="label" htmlFor="nationality">Nationality</label><input className="input" id="nationality" name="nationality" /></div>
        <div><label className="label" htmlFor="email">Email *</label><input className="input" id="email" name="email" type="email" required autoComplete="email" /></div>
        <div><label className="label" htmlFor="phone">Phone / WhatsApp *</label><input className="input" id="phone" name="phone" type="tel" required autoComplete="tel" /></div>
      </div>
      <div><label className="label" htmlFor="cover_note">Why you’d like to join us (optional)</label><textarea className="input" id="cover_note" name="cover_note" rows={4} maxLength={3000} /></div>
      <div><label className="label" htmlFor="cv">CV (PDF or Word, up to 4 MB) *</label><input id="cv" name="cv" type="file" required accept="application/pdf,.doc,.docx" className="block text-sm" /></div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4 accent-teal" />
        <span>I agree to The Doctors – Elizabeth Medical Centre keeping my details and CV to consider me for this and future roles.</span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-clay" disabled={pending}>{pending ? 'Sending…' : 'Send application'}</button>
        {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
      </div>
    </form>
  );
}
