import { useEffect, useState } from 'react';
import { DATES, PROGRAMS, RESEARCH } from './opportunities/content';
import { Links, linksFor, Out, PageHead } from './opportunities/parts';

const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...options });
const month = format({ month: 'long', year: 'numeric' });
const day = format({ day: 'numeric', month: 'long', year: 'numeric' });

/** The last day on which an entry is still worth showing. */
const lastDay = ({ from, to, month: wholeMonth }: (typeof DATES)[number]) => wholeMonth ? `${from.slice(0, 8)}31` : to ?? from;

export function ProgramsPage() {
  // The page is built ahead of time, so past dates are dropped only in the browser.
  const [today, setToday] = useState('');
  useEffect(() => setToday(new Date().toISOString().slice(0, 10)), []);
  const dates = DATES.filter(entry => lastDay(entry) >= today);
  return (
    <div className="page">
      <PageHead title="Open-source programs">
        You work on a real project with a mentor. Most paid programs choose people who already have a few merged pull requests, so start early.
      </PageHead>
      {dates.length > 0 && (
        <section>
          <h2>Next dates</h2>
          <ul className="rows">
            {dates.map(entry => (
              <li key={entry.label}>
                <div>
                  <strong>{entry.month ? `Around ${month.format(new Date(entry.from))}` : entry.to
                    ? day.formatRange(new Date(entry.from), new Date(entry.to)) : day.format(new Date(entry.from))}</strong>
                  <p>{entry.label}</p>
                </div>
                <Out href={entry.url} className="button">Open site</Out>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2>All programs</h2>
        <ul className="cards">
          {PROGRAMS.map(program => (
            <li key={program.name}>
              <span className="tag" data-open={program.paid}>{program.paid ? 'Paid' : 'Unpaid'}</span>
              <h3>{program.name}</h3>
              <p>{program.org}</p>
              <dl>
                <dt>Stipend</dt><dd>{program.stipend}</dd>
                <dt>When</dt><dd>{program.timeline}</dd>
                <dt>Who</dt><dd>{program.eligibility}</dd>
              </dl>
              {program.caveat && <p className="caveat">{program.caveat}</p>}
              <Out href={program.url}>Official site</Out>
            </li>
          ))}
        </ul>
        <p className="page-small">Dates, stipends and rules change every year, so confirm them on the official site before you apply.</p>
      </section>
      <Links group={linksFor('open-source')} heading="Find a project to start with" />
    </div>
  );
}

export const ResearchPage = () => (
  <div className="page">
    <PageHead title="Research internships">
      Summer research in India and abroad. Most programs take applications between October and January for the next summer.
    </PageHead>
    <section>
      <ul className="cards">
        {RESEARCH.map(program => (
          <li key={program.name}>
            <span className="tag" data-open={program.country === 'India'}>{program.country}</span>
            <h2>{program.name}</h2>
            <p>{program.host}</p>
            <dl><dt>Who</dt><dd>{program.who}</dd></dl>
            {program.note && <p className="caveat">{program.note}</p>}
            <Out href={program.url}>Official site</Out>
          </li>
        ))}
      </ul>
      <p className="page-small">Rules and deadlines change every year, so confirm them on the official site before you apply.</p>
    </section>
    <Links group={linksFor('research')} heading="Find a professor or a topic" />
  </div>
);
