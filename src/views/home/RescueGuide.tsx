import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { RESCUES } from './content';

export function RescueGuide() {
  const [selected, setSelected] = useState(0);
  const [copied, setCopied] = useState(false);
  const { problem, answer, commands } = RESCUES[selected];
  const inEditor = commands[0].startsWith(':');

  async function copy() {
    try {
      await navigator.clipboard.writeText(commands.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false); // clipboard blocked: the commands can still be selected by hand
    }
  }

  return (
    <div className="rescue">
      <div className="rescue-list" role="group" aria-label="What went wrong?">
        {RESCUES.map((item, index) => (
          <button key={item.problem} aria-pressed={index === selected} onClick={() => { setSelected(index); setCopied(false); }}>
            {item.problem}
          </button>
        ))}
      </div>
      <div className="rescue-answer" aria-live="polite">
        <h3>{problem}</h3>
        <p>{answer}</p>
        <pre>{commands.map(command => <code key={command} data-prompt={inEditor ? '' : '$ '}>{command}</code>)}</pre>
        <button className="home-button home-button-quiet" onClick={copy}>
          {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}{copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}
