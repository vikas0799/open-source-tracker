import { useEffect, useState } from 'react';
import type { Opportunities } from '../types/opportunities';
import { api } from './api';

export function useOpportunities() {
  const [data, setData] = useState<Opportunities | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setFailed(false);
    api.getOpportunities().then(found => { if (current) setData(found); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [attempt]);

  return { data, failed, retry: () => setAttempt(n => n + 1) };
}
