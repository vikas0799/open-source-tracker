import { useOpportunities } from '../services/useOpportunities';
import { Links, linksFor, ListState, Out, PageHead } from './opportunities/parts';

const when = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const length = (minutes: number) => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');

export function ContestsPage() {
  const { data, failed, retry } = useOpportunities();
  return (
    <div className="page">
      <PageHead title="Coding contests">The next rounds on Codeforces and LeetCode, in your own time zone.</PageHead>
      <section>
        {!data ? <ListState failed={failed} retry={retry} /> : !data.contests.length ? (
          <p className="page-note">No rounds are announced right now.</p>
        ) : (
          <ul className="rows">
            {data.contests.map(contest => (
              <li key={contest.id}>
                <div>
                  <strong>{contest.title}</strong>
                  <p>{contest.platform}<span>{length(contest.minutes)}</span></p>
                </div>
                <p><time dateTime={contest.starts_at}>{when.format(new Date(contest.starts_at))}</time></p>
                <Out href={contest.url} className="button">Register</Out>
              </li>
            ))}
          </ul>
        )}
        {data && data.missing.filter(name => ['Codeforces', 'LeetCode'].includes(name)).map(name => (
          <p key={name} className="page-small">{name} did not answer, so its rounds are missing.</p>
        ))}
      </section>
      <Links group={linksFor('dsa')} heading="Practice between contests" />
    </div>
  );
}
