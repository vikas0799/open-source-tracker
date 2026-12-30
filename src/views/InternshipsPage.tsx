import { useState } from 'react';
import { Search } from 'lucide-react';
import { useOpportunities } from '../services/useOpportunities';
import type { Job } from '../types/opportunities';
import { Choices, Links, linksFor, ListState, Out, PageHead } from './opportunities/parts';

const KINDS = [['internship', 'Internships'], ['fresher', 'Fresher jobs'], ['job', 'Other jobs']] as const;
const BOARDS: Record<string, string> = {
  Himalayas: 'https://himalayas.app', Remotive: 'https://remotive.com', 'Remote OK': 'https://remoteok.com', Jobicy: 'https://jobicy.com',
};
const STEP = 25;
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

export function InternshipsPage() {
  const { data, failed, retry } = useOpportunities();
  const [kind, setKind] = useState<Job['kind']>('internship');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(STEP);

  const text = query.trim().toLowerCase();
  const jobs = data?.jobs.filter(job => job.kind === kind && `${job.title} ${job.company} ${job.location}`.toLowerCase().includes(text));

  return (
    <div className="page">
      <PageHead title="Internships and jobs">
        Remote tech roles that are open to people in India. A real employer never asks you to pay to apply.
      </PageHead>
      <section>
        <div className="page-tools">
          <Choices label="Type" options={KINDS} value={kind} onChange={next => { setKind(next); setShown(STEP); }} />
          <label className="page-search">
            <Search aria-hidden />
            <input type="search" aria-label="Search jobs" placeholder="Role, company or place" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
        </div>
        {!jobs ? <ListState failed={failed} retry={retry} /> : !jobs.length ? (
          <p className="page-note">Nothing matches right now. Try another type, or one of the sites below.</p>
        ) : (
          <>
            <ul className="rows">
              {jobs.slice(0, shown).map(job => (
                <li key={job.id}>
                  <div>
                    <strong>{job.title}</strong>
                    <p>{job.company}<span>{job.location || 'Place not stated'}</span></p>
                  </div>
                  <p>{job.posted_at && day.format(new Date(job.posted_at))}<span>from <a href={BOARDS[job.source]} target="_blank" rel="noopener">{job.source}</a></span></p>
                  <Out href={job.url} className="button">Apply</Out>
                </li>
              ))}
            </ul>
            {jobs.length > shown && <button className="page-more" onClick={() => setShown(count => count + STEP)}>Show more ({jobs.length - shown} left)</button>}
          </>
        )}
      </section>
      <Links group={linksFor('jobs')} heading="More places to look" />
    </div>
  );
}
