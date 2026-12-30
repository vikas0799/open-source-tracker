import { useEffect, useState } from 'react';
import type { ClassList } from '../types/class';
import { api } from './api';

/** The class behind the leaderboards. The filters are shared, so they survive a change of page. */
export function useClassList(active: boolean) {
  const [list, setList] = useState<ClassList | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [batch, setBatch] = useState<number | 'all' | null>(null);
  const [campus, setCampus] = useState('');

  useEffect(() => {
    if (!active) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    // Asking also lets the server bring outdated results up to date.
    const load = async () => {
      let waiting = 0;
      if (!document.hidden) {
        try {
          const latest = await api.getClass();
          if (!current) return;
          setList(latest);
          setError('');
          waiting = latest.waiting;
        } catch (reason) {
          if (!current) return;
          setError(reason instanceof Error ? reason.message : 'The class list could not be loaded.');
        }
      }
      timer = setTimeout(load, waiting ? 8_000 : 60_000);
    };
    void load();
    return () => { current = false; clearTimeout(timer); };
  }, [active, attempt]);

  const batches = [...new Set(list?.students.map(student => student.batch))].sort();
  return {
    list, error, batches, campus, setCampus, setBatch,
    batch: batch ?? batches[0] ?? 'all',
    reload: () => setAttempt(n => n + 1),
    clear: () => setList(null),
  };
}

export type ClassState = ReturnType<typeof useClassList>;
