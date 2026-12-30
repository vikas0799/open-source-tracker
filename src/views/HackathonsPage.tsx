import { useState } from 'react';
import { CalendarDays, MapPin, Trophy } from 'lucide-react';
import { useOpportunities } from '../services/useOpportunities';
import type { Hackathon } from '../types/opportunities';
import { Choices, Links, linksFor, ListState, Out, PageHead } from './opportunities/parts';

const PLACES = [['online', 'Online'], ['in-person', 'In person'], ['all', 'All']] as const;
const STEP = 24;

function timeLeft({ open, ends_on: end }: Hackathon) {
  if (!open) return 'Opens soon';
  if (!end) return 'Open';
  const days = Math.round((Date.parse(end) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000);
  return days <= 0 ? 'Last day' : days === 1 ? '1 day left' : `${days} days left`;
}

export function HackathonsPage() {
  const { data, failed, retry } = useOpportunities();
  const [place, setPlace] = useState<(typeof PLACES)[number][0]>('online');
  const [shown, setShown] = useState(STEP);
  const hackathons = data?.hackathons.filter(({ location }) => place === 'all' || (location === 'Online') === (place === 'online'));

  return (
    <div className="page">
      <PageHead title="Hackathons">Open hackathons come first, with the closest deadline on top. Check the rules for your country before you start.</PageHead>
      <section>
        <div className="page-tools">
          <Choices label="Place" options={PLACES} value={place} onChange={next => { setPlace(next); setShown(STEP); }} />
        </div>
        {!hackathons ? <ListState failed={failed} retry={retry} /> : !hackathons.length ? (
          <p className="page-note">None listed right now. Try the sites below.</p>
        ) : (
          <>
            <ul className="cards">
              {hackathons.slice(0, shown).map(hackathon => (
                <li key={hackathon.id}>
                  <span className="tag" data-open={hackathon.open}>{timeLeft(hackathon)}</span>
                  <h2>{hackathon.title}</h2>
                  {hackathon.organizer && <p>{hackathon.organizer}</p>}
                  <ul>
                    {hackathon.dates && <li><CalendarDays aria-hidden />{hackathon.dates}</li>}
                    <li><MapPin aria-hidden />{hackathon.location}</li>
                    {hackathon.prize && <li><Trophy aria-hidden />{hackathon.prize} in prizes</li>}
                  </ul>
                  {hackathon.themes.length > 0 && <p className="themes">{hackathon.themes.join(', ')}</p>}
                  <Out href={hackathon.url}>{hackathon.open ? 'Join' : 'View'} on Devpost</Out>
                </li>
              ))}
            </ul>
            {hackathons.length > shown && <button className="page-more" onClick={() => setShown(count => count + STEP)}>Show more ({hackathons.length - shown} left)</button>}
          </>
        )}
      </section>
      <Links group={linksFor('hackathons')} heading="More hackathon sites" />
    </div>
  );
}
