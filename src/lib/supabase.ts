import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && anonKey);

if (!isConfigured) {
  console.error(
    'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set. ' +
      'Copy .env.example to .env.local for dev, or add the repository secrets for the Pages build.',
  );
}

// An unset GitHub secret arrives as '', which ?? would pass straight through to
// createClient — and it throws on an empty url, blanking the page before React
// mounts. || keeps the placeholder so the app can render its own setup notice.
const safeUrl = url || 'https://placeholder.supabase.co';
const safeKey = anonKey || 'placeholder-anon-key';

/**
 * The anon key ships in the client — that is expected. RLS is the real
 * protection: every table allows `authenticated` only, so an unauthenticated
 * visitor can reach the API but reads and writes nothing.
 */
export const supabase = createClient(safeUrl, safeKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/** Magic link only. There is no sign-up flow — the single account is created
 *  by hand in the Supabase dashboard. */
export async function sendMagicLink(email: string) {
  return supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
    },
  });
}

/**
 * Free-tier projects pause after 7 days idle and the first request fails while
 * the database wakes. Retry with backoff rather than showing a blank screen.
 */
export async function withColdStartRetry<T>(
  fn: () => Promise<T>,
  onWaking: (attempt: number) => void,
  attempts = 4,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      onWaking(attempt);
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
  throw lastError;
}
