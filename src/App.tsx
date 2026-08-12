import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isConfigured, supabase } from './lib/supabase';
import { DataProvider, useData } from './hooks/useDataset';
import { buildAlerts } from './lib/calculations';
import { today } from './lib/format';
import { SignIn } from './components/SignIn';
import { Doc, Gear, Home, List, Receipt, Wave } from './components/icons';
import { Dashboard } from './screens/Dashboard';
import { Budget } from './screens/Budget';
import { Contracts } from './screens/Contracts';
import { Invoices } from './screens/Invoices';
import { Cashflow } from './screens/Cashflow';
import { Settings } from './screens/Settings';
import type { Screen } from './types';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (!isConfigured) {
      setChecking(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecking(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Say so plainly rather than showing a sign-in form that cannot work.
  if (!isConfigured) return <NotConfigured />;
  if (checking) return <div className="centered" />;
  if (!session) return <SignIn />;

  return (
    <DataProvider>
      <Shell email={session.user.email ?? null} />
    </DataProvider>
  );
}

function NotConfigured() {
  return (
    <div className="centered">
      <h1>Not configured yet</h1>
      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          This build went out without its Supabase keys, so there is nothing to sign in to.
        </p>
        <p className="muted">
          Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> as repository
          secrets under <strong>Settings → Secrets and variables → Actions</strong>, then re-run the
          deploy workflow.
        </p>
        <p className="tiny" style={{ marginBottom: 0 }}>
          Locally, copy <code>.env.example</code> to <code>.env.local</code> and fill in the same two
          values.
        </p>
      </div>
    </div>
  );
}

const TABS: { id: Screen; label: string; Icon: (p: { size?: number }) => JSX.Element }[] = [
  { id: 'dashboard', label: 'Home', Icon: Home },
  { id: 'budget', label: 'Budget', Icon: List },
  { id: 'contracts', label: 'Contracts', Icon: Doc },
  { id: 'invoices', label: 'Invoices', Icon: Receipt },
  { id: 'cashflow', label: 'Cashflow', Icon: Wave },
  { id: 'settings', label: 'Settings', Icon: Gear },
];

function Shell({ email }: { email: string | null }) {
  const { data, load, refresh } = useData();
  const [screen, setScreen] = useState<Screen>('dashboard');
  const [focus, setFocus] = useState<Record<string, string | undefined>>({});

  const navigate = (next: Screen, recordId?: string) => {
    setFocus((prev) => ({ ...prev, [next]: recordId }));
    setScreen(next);
    window.scrollTo({ top: 0 });
  };

  const redCount = useMemo(
    () => (load.phase === 'ready' ? buildAlerts(data, today()).filter((a) => a.severity === 'red').length : 0),
    [data, load.phase],
  );

  if (load.phase === 'loading') {
    return (
      <div className="centered">
        <p className="muted">Loading…</p>
      </div>
    );
  }

  if (load.phase === 'waking') {
    return (
      <div className="centered">
        <h1>Waking the database</h1>
        <p className="muted">
          Supabase pauses free projects after a week of quiet. This takes a few seconds — attempt{' '}
          {load.attempt}.
        </p>
      </div>
    );
  }

  if (load.phase === 'error') {
    return (
      <div className="centered">
        <h1>Could not load</h1>
        <p className="muted">{load.message}</p>
        <button className="btn primary" onClick={() => void refresh()}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="app">
      {screen === 'dashboard' && <Dashboard onNavigate={navigate} />}
      {screen === 'budget' && <Budget focusId={focus.budget} onNavigate={navigate} />}
      {screen === 'contracts' && <Contracts focusId={focus.contracts} onNavigate={navigate} />}
      {screen === 'invoices' && <Invoices focusId={focus.invoices} onNavigate={navigate} />}
      {screen === 'cashflow' && <Cashflow focusId={focus.cashflow} />}
      {screen === 'settings' && <Settings email={email} />}

      <nav className="tabbar">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            className={`tab${screen === id ? ' active' : ''}`}
            onClick={() => navigate(id)}
            aria-current={screen === id}
          >
            <span style={{ position: 'relative' }}>
              <Icon />
              {id === 'dashboard' && redCount > 0 && <span className="badge" />}
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
