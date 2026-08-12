import { useState } from 'react';
import { sendMagicLink } from '../lib/supabase';

/**
 * Magic link only, and deliberately no sign-up: the single account is created
 * by hand in the Supabase dashboard. An unauthenticated visitor sees this and
 * nothing else — RLS makes sure that is true of the data too, not just the UI.
 */
export function SignIn() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    const { error } = await sendMagicLink(email.trim());
    if (error) {
      setState('error');
      setMessage(error.message);
      return;
    }
    setState('sent');
  };

  return (
    <div className="centered">
      <h1>Home</h1>
      <p className="muted">Extension budget and cashflow</p>
      <form className="card" onSubmit={submit}>
        {state === 'sent' ? (
          <>
            <p style={{ marginTop: 0 }}>Check your email.</p>
            <p className="muted">
              A sign-in link is on its way to {email}. Open it on this device and you will land back
              here signed in.
            </p>
          </>
        ) : (
          <>
            <label className="field">
              <span className="field-label">Email</span>
              <input
                className="field-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
              <span className="field-help">One account only. There is no sign-up.</span>
            </label>
            <button className="btn primary block" style={{ marginTop: 14 }} disabled={state === 'sending'}>
              {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
            </button>
            {state === 'error' && <p className="field-error">{message}</p>}
          </>
        )}
      </form>
    </div>
  );
}
