import { useState } from 'react';
import { Upload } from 'lucide-react';
import { api } from '../services/api';
import type { Changes } from '../types/publish';

function describe({ added, changed, removed }: Changes) {
  const names = removed.length > 5 ? `${removed.slice(0, 5).join(', ')} and ${removed.length - 5} more` : removed.join(', ');
  return [added && `${added} added`, changed && `${changed} changed`, names && `${removed.length} removed (${names})`]
    .filter(Boolean).join(', ') || 'no changes';
}

/** Copies the lists on this computer to the live site, after showing what changes there. */
export function PublishButton({ onNotice }: { onNotice: (notice: { text: string; error?: boolean }) => void }) {
  const [busy, setBusy] = useState(false);

  async function publish() {
    setBusy(true);
    try {
      const plan = await api.publish(true);
      if (!window.confirm(`Send your lists to the live site?\n\nLeaderboards: ${describe(plan.class)}.\nStudents page: ${describe(plan.students)}.\n\nThe live site then also looks for new pull requests and results.`)) return;
      await api.publish();
      onNotice({ text: 'The live site has your lists. New students appear there at once, and their results follow within a few minutes.' });
    } catch (reason) {
      onNotice({ text: reason instanceof Error ? reason.message : 'Could not send the lists. Please try again.', error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className="nav-action" onClick={publish} disabled={busy}>
      <Upload size={16} aria-hidden /> {busy ? 'Sending…' : 'Send to live site'}
    </button>
  );
}
