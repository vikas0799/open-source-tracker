import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import type { useOpportunities } from '../../services/useOpportunities';
import { LINKS, type LinkGroup } from './content';
import './opportunities.css';

export const PageHead = ({ title, children }: { title: string; children: ReactNode }) => (
  <header className="page-head">
    <h1>{title}</h1>
    <p>{children}</p>
  </header>
);

/** Several job boards allow the use of their listings only with a plain link that names them. */
export const Out = ({ href, className, children }: { href: string; className?: string; children: ReactNode }) => (
  <a href={href} className={className} target="_blank" rel="noopener">{children} <ExternalLink aria-hidden /></a>
);

export function Choices<T extends string>({ label, options, value, onChange }: {
  label: string; options: readonly (readonly [value: T, label: string])[]; value: T; onChange: (value: T) => void;
}) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map(([option, text]) => <button key={option} aria-pressed={value === option} onClick={() => onChange(option)}>{text}</button>)}
    </div>
  );
}

/** Stands in for a live list until it can be shown. */
export const ListState = ({ failed, retry }: Pick<ReturnType<typeof useOpportunities>, 'failed' | 'retry'>) => failed
  ? <p role="alert" className="page-note">The live list could not be loaded. <button onClick={retry}>Try again</button></p>
  : <p role="status" className="page-note">Loading the live list…</p>;

export const Links = ({ group: { title, links }, heading = title }: { group: LinkGroup; heading?: string }) => (
  <section className="link-group">
    <h2>{heading}</h2>
    <ul>
      {links.map(({ name, url, description }) => <li key={url}><Out href={url}>{name}</Out><p>{description}</p></li>)}
    </ul>
  </section>
);

export const linksFor = (id: string) => LINKS.find(group => group.id === id)!;
