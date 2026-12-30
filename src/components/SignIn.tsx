import { useState, type FormEvent } from 'react';
import { Loader2, LockKeyhole } from 'lucide-react';
import { ApiError } from '../services/api';
import type { SessionState } from '../services/useSession';

/** Shown in place of the student pages until the teacher signs in. */
export function SignIn({ session }: { session: SessionState }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await session.signIn(password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not connect. Please try again.');
      setBusy(false);
    }
  }

  if (session.failed) {
    return (
      <div role="alert" className="report-panel sign-in">
        <p>Could not connect. Check your internet connection.</p>
        <button onClick={session.retry} className="primary-action rounded-lg px-4 py-2.5 text-sm">Try again</button>
      </div>
    );
  }
  if (!session.access) return <p role="status" className="py-16 text-center text-sm text-slate-500">Loading…</p>;

  return (
    <section className="report-panel sign-in" aria-labelledby="sign-in-title">
      <LockKeyhole aria-hidden />
      <h2 id="sign-in-title">{session.access === 'locked' ? 'Student results are locked' : 'Teacher sign-in'}</h2>
      {session.access === 'locked' ? <p>{session.detail}</p> : (
        <form onSubmit={submit}>
          <p>Student names and results are only for the teacher.</p>
          {/* Lets password managers store the entry. */}
          <input type="text" name="username" autoComplete="username" value="teacher" readOnly hidden />
          <label htmlFor="teacher-password">Password</label>
          <input id="teacher-password" type="password" autoComplete="current-password" required value={password}
            onChange={event => setPassword(event.target.value)} aria-invalid={!!error} aria-describedby={error ? 'sign-in-error' : undefined} />
          {error && <p id="sign-in-error" role="alert">{error}</p>}
          <button type="submit" disabled={busy || !password.trim()}
            className="primary-action inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      )}
    </section>
  );
}
