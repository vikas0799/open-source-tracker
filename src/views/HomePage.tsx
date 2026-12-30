import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Cloud, ExternalLink, GraduationCap, Laptop } from 'lucide-react';
import { BranchScene } from '../components/BranchScene';
import { api } from '../services/api';
import type { DashboardCards } from '../types';
import { ContributionLab } from './home/ContributionLab';
import { IssueFinder } from './home/IssueFinder';
import { RescueGuide } from './home/RescueGuide';
import { MENTOR, PROGRAMS, PROJECTS, QUESTIONS, STARTING_POINTS } from './home/content';
import './home/home.css';

const FACT_ICONS = [Laptop, GraduationCap, BookOpen, Cloud];

export function HomePage({ active, revision, onShowProgress }: {
  active: boolean;
  revision: number;
  /** Absent for visitors who cannot open the student pages. */
  onShowProgress?: () => void;
}) {
  const [totals, setTotals] = useState<DashboardCards | null>(null);

  useEffect(() => {
    if (!active) return;
    let current = true;
    // The page is complete without these numbers, so a sleeping database is not an error here.
    api.getDashboardSummary().then(summary => { if (current) setTotals(summary); }, () => undefined);
    return () => { current = false; };
  }, [active, revision]);

  return (
    <div className="home">
      <section className="home-hero">
        <BranchScene />
        <h1>Your first <br />pull request <br />starts here</h1>
        <p>Learn how open source works, practice the Git commands, find a real issue and get your change merged.</p>
        <div className="home-actions">
          <a className="home-button home-button-light" href="#practice">Practice the steps</a>
          <a className="home-button home-button-outline" href="#issues">Find an issue</a>
        </div>
        {!!totals?.total_prs && (
          <div className="home-totals">
            <dl>
              <div><dt>Students</dt><dd>{totals.total_students.toLocaleString('en-US')}</dd></div>
              <div><dt>Pull requests</dt><dd>{totals.total_prs.toLocaleString('en-US')}</dd></div>
              <div><dt>Merged</dt><dd>{totals.merged_prs.toLocaleString('en-US')}</dd></div>
            </dl>
            {onShowProgress && <button onClick={onShowProgress}>See class progress <ArrowRight size={16} aria-hidden /></button>}
          </div>
        )}
      </section>

      <section aria-labelledby="start-title">
        <h2 id="start-title">Choose your starting point</h2>
        <div className="home-starts">
          {STARTING_POINTS.map(({ href, title, text, action }) => (
            <a key={href} href={href}>
              <h3>{title}</h3>
              <p>{text}</p>
              <span>{action} <ArrowRight size={16} aria-hidden /></span>
            </a>
          ))}
        </div>
      </section>

      <section className="home-mentor" aria-labelledby="mentor-title">
        <img src={MENTOR.photo} alt={`Portrait of ${MENTOR.name}`} width="136" height="136" />
        <div>
          <p>Your mentor</p>
          <h2 id="mentor-title">{MENTOR.name}</h2>
        </div>
        <ul>
          {MENTOR.facts.map((fact, index) => {
            const Icon = FACT_ICONS[index % FACT_ICONS.length];
            return <li key={fact}><Icon aria-hidden />{fact}</li>;
          })}
        </ul>
      </section>

      <section id="practice" aria-labelledby="practice-title">
        <h2 id="practice-title">How open source actually works</h2>
        <p className="home-lead">You never edit the original project. You change your own copy, then ask the maintainers to include your work. Try it from start to finish.</p>
        <ContributionLab />
      </section>

      <section id="issues" aria-labelledby="issues-title">
        <h2 id="issues-title">Find your first issue</h2>
        <p className="home-lead">Open “good first issues” from projects with more than 1,000 stars, with nobody assigned.</p>
        <IssueFinder />
      </section>

      <section id="rescue" aria-labelledby="rescue-title">
        <h2 id="rescue-title">Fix a Git mistake</h2>
        <p className="home-lead">Pick what went wrong. Replace the words in capitals with your own.</p>
        <RescueGuide />
      </section>

      <section id="programs" aria-labelledby="programs-title">
        <h2 id="programs-title">Mentorship programs</h2>
        <p className="home-lead">These programs match you with experienced mentors. Start contributing a few months before you apply, so the project already knows you.</p>
        <table className="programs">
          <thead><tr><th scope="col">Program</th><th scope="col">Who can apply</th><th scope="col">Paid</th><th scope="col">When</th></tr></thead>
          <tbody>
            {PROGRAMS.map(({ name, url, about, who, paid, when }) => (
              <tr key={name}>
                <th scope="row">
                  <a href={url} target="_blank" rel="noopener noreferrer">{name} <ExternalLink aria-hidden /></a>
                  <p>{about}</p>
                </th>
                <td data-label="Who can apply">{who}</td>
                <td data-label="Paid">{paid}</td>
                <td data-label="When">{when}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="home-more">Checked in December 2026. Dates and rules can change, so confirm them on the official site.</p>
      </section>

      <section aria-labelledby="projects-title">
        <h2 id="projects-title">Projects that welcome beginners</h2>
        <p className="home-lead">Each link opens the project’s own list of good first issues.</p>
        <ul className="home-projects">
          {PROJECTS.map(([name, repository]) => (
            <li key={repository}><a href={`https://github.com/${repository}/contribute`} target="_blank" rel="noopener noreferrer">{name}</a></li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="questions-title">
        <h2 id="questions-title">Common questions</h2>
        <div className="home-questions">
          {QUESTIONS.map(([question, answer]) => (
            <details key={question}><summary>{question}</summary><p>{answer}</p></details>
          ))}
        </div>
      </section>

      <section className="home-end">
        <h2>Pick one small issue this week</h2>
        <p>A fixed typo that gets merged teaches you the whole process.</p>
        <a className="home-button home-button-light" href="#issues">Find an issue</a>
      </section>
    </div>
  );
}
