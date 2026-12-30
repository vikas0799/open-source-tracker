import { BookOpen, GraduationCap, Laptop } from 'lucide-react';
import { MENTOR } from './home/content';
import './opportunities/opportunities.css';

const ICONS = [Laptop, GraduationCap, BookOpen];

export const MentorPage = () => (
  <section className="mentor">
    <img src={MENTOR.photo} alt={`Portrait of ${MENTOR.name}`} width="148" height="148" />
    <p>Your mentor</p>
    <h1>{MENTOR.name}</h1>
    <ul>
      {MENTOR.facts.map((fact, index) => {
        const Icon = ICONS[index % ICONS.length];
        return <li key={fact}><Icon aria-hidden />{fact}</li>;
      })}
    </ul>
  </section>
);
