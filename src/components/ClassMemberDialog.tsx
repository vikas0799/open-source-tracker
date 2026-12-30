import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../services/api';
import type { ClassEntry, ClassMember } from '../types/class';

const FIELDS = [
  ['name', 'Name', 'Asha Verma'], ['campus', 'College', 'HI-Tech'], ['github', 'GitHub', 'Username or link'],
  ['codeforces', 'Codeforces', 'Username or link'], ['leetcode', 'LeetCode', 'Username or link'], ['portfolio', 'Portfolio', 'https://example.com'],
] as const;

/** Adds a student, or edits the given one. */
export function ClassMemberDialog({ student, students, onClose, onSaved }: {
  student: ClassMember | null;
  students: ClassMember[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await work();
      onSaved();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message.replace(/^students\.0\.\w+: /, '') : 'Could not save. Please try again.');
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const batch = student?.batch ?? Number(values.batch);
    const uid = student?.uid ?? values.uid?.trim();
    const taken = !student && students.find(other => other.batch === batch && other.uid === uid);
    if (taken) return setError(`${taken.name} already has UID ${uid} in this batch.`);
    void run(() => api.saveClassMember({ ...values, batch, uid } as ClassEntry));
  }

  return (
    <dialog ref={dialog} className="class-dialog" aria-labelledby="class-dialog-title" onClose={onClose}>
      <form onSubmit={save}>
        <h2 id="class-dialog-title">{student ? `Edit ${student.name}` : 'Add a student'}</h2>
        {!student && (
          <>
            <label>Batch <input name="batch" type="number" min="2000" max="2100" required defaultValue={new Date().getFullYear()} /></label>
            <label>UID <input name="uid" required maxLength={30} /></label>
          </>
        )}
        {FIELDS.map(([name, label, example]) => (
          <label key={name} className={name === 'name' || name === 'portfolio' ? 'full' : undefined}>{label}
            <input name={name} required={name === 'name'} placeholder={example} defaultValue={student?.[name] ?? ''} />
          </label>
        ))}
        {error && <p role="alert">{error}</p>}
        <div>
          {student && (
            <button type="button" className="danger" disabled={busy}
              onClick={() => { if (window.confirm(`Remove ${student.name} from the class list?`)) void run(() => api.removeClassMember(student.id)); }}>
              Remove
            </button>
          )}
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className="primary-action" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  );
}
