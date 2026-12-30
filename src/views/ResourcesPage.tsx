import { LINKS, STUDY } from './opportunities/content';
import { Links, Out, PageHead } from './opportunities/parts';

/** The Opportunities pages show the other groups next to the matching list. */
const GROUPS = ['dsa', 'web', 'cs', 'ai', 'career'];

export const ResourcesPage = () => (
  <div className="page">
    <PageHead title="Resources">Free study material, and the sites worth your time.</PageHead>
    <section>
      <h2>Study material</h2>
      <ul className="cards">
        {STUDY.map(({ path, title, text }) => (
          <li key={path}>
            <h3>{title}</h3>
            <p>{text}</p>
            <Out href={`https://www.bitwiseschool.com${path}`}>Open</Out>
          </li>
        ))}
      </ul>
    </section>
    {LINKS.filter(group => GROUPS.includes(group.id)).map(group => <Links key={group.id} group={group} />)}
  </div>
);
