import { BookOpen, GraduationCap, Laptop } from 'lucide-react';
import { MENTOR } from './home/content';
import { Out } from './opportunities/parts';

const ICONS = [Laptop, GraduationCap, BookOpen];

export const MentorPage = () => (
  <div className="mentor">
    <section className="mentor-card">
      <img src={MENTOR.photo} alt={`Portrait of ${MENTOR.name}`} width="148" height="148" />
      <h1>{MENTOR.name}</h1>
      <p>{MENTOR.role}</p>
      <ul>
        {MENTOR.facts.map((fact, index) => {
          const Icon = ICONS[index % ICONS.length];
          return <li key={fact}><Icon aria-hidden />{fact}</li>;
        })}
      </ul>
    </section>
    <section>
      <h2>{MENTOR.headline}</h2>
      {MENTOR.about.map(text => <p key={text}>{text}</p>)}
      <Out href="https://www.bitwiseschool.com/" className="button">Visit Bitwise School</Out>
    </section>
  </div>
);
