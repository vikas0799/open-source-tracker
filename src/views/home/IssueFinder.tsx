import { useEffect, useState } from 'react';
import { ExternalLink, MessageSquare, Star } from 'lucide-react';
import { api } from '../../services/api';
import { ISSUE_LANGUAGES, type BeginnerIssue, type IssueLanguage } from '../../types/issues';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' });

export function IssueFinder() {
  const [language, setLanguage] = useState<IssueLanguage>('JavaScript');
  const [issues, setIssues] = useState<BeginnerIssue[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setIssues(null);
    setError('');
    api.getBeginnerIssues(language).then(
      found => { if (current) setIssues(found); },
      reason => { if (current) setError(reason instanceof Error ? reason.message : 'Issues could not be loaded.'); });
    return () => { current = false; };
  }, [language, attempt]);

  const onGitHub = `https://github.com/search?${new URLSearchParams({
    type: 'issues', q: `is:issue is:open no:assignee label:"good first issue" language:"${language}"`,
  })}`;

  return (
    <>
      <div className="home-choices" role="group" aria-label="Programming language">
        {ISSUE_LANGUAGES.map(name => (
          <button key={name} aria-pressed={name === language} onClick={() => setLanguage(name)}>{name}</button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="home-empty">{error} <button onClick={() => setAttempt(n => n + 1)}>Try again</button></p>
      ) : issues?.length === 0 ? (
        <p className="home-empty">No open beginner issues in {language} right now. Try another language.</p>
      ) : (
        <ul className="issue-list" aria-busy={!issues}>
          {issues ? issues.map(issue => (
            <li key={issue.url}>
              <a href={issue.url} target="_blank" rel="noopener noreferrer">
                <span className="issue-repo">{issue.repository}</span>
                <strong>{issue.title}</strong>
                <span className="issue-facts">
                  <span title="Stars"><Star aria-hidden /><span className="sr-only">Stars: </span>{compact.format(issue.stars)}</span>
                  <span title="Comments"><MessageSquare aria-hidden /><span className="sr-only">Comments: </span>{issue.comments}</span>
                  <span>Active {day.format(new Date(issue.updated_at))}</span>
                </span>
              </a>
            </li>
          )) : Array.from({ length: 9 }, (_, index) => <li key={index} className="issue-loading" aria-hidden />)}
        </ul>
      )}
      <p className="home-more">
        Read the whole issue and its comments before you start. <a href={onGitHub} target="_blank" rel="noopener noreferrer">See more {language} issues on GitHub <ExternalLink aria-hidden /></a>
      </p>
    </>
  );
}
