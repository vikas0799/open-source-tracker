import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Cloud, GitCommitHorizontal, Laptop, RotateCcw, Users } from 'lucide-react';

interface Work { branch: string; message: string }

interface Step {
  name: string;
  title: string;
  text: string;
  /** A step on GitHub has a button. A step on the computer has a command. */
  button?: string;
  command?: string;
  accepts?: RegExp;
  /** What the reader chose, such as the branch name. */
  choice?: keyof Work;
  reply: (work: Work) => string;
}

const STEPS: Step[] = [
  {
    name: 'Fork', title: 'Make your own copy on GitHub',
    text: 'You can’t change someone else’s project directly. A fork is a full copy in your account that you are free to edit.',
    button: 'Fork the project', reply: () => 'Created you/project from original/project.',
  },
  {
    name: 'Clone', title: 'Download your fork',
    text: 'Cloning brings the files and their history to your computer. Git calls the place you cloned from “origin”.',
    command: 'git clone https://github.com/you/project.git', accepts: /^git clone (?:https:\/\/github\.com\/|git@github\.com:)you\/project(?:\.git)?$/,
    reply: () => 'Cloning into \'project\'... done.',
  },
  {
    name: 'Connect', title: 'Remember where the original is',
    text: 'The original project keeps moving. Saving its address as “upstream” lets you fetch its newest changes later.',
    command: 'git remote add upstream https://github.com/original/project.git', accepts: /^git remote add upstream (?:https:\/\/github\.com\/|git@github\.com:)original\/project(?:\.git)?$/,
    reply: () => 'Added upstream. (Git prints nothing when this works.)',
  },
  {
    name: 'Branch', title: 'Start a branch for this change',
    text: 'A branch keeps one change separate from everything else. Give it a short name that says what you are doing.',
    command: 'git switch -c fix-typo', accepts: /^git (?:switch -c|checkout -b) ([\w][\w./-]*)$/, choice: 'branch',
    reply: ({ branch }) => `Switched to a new branch '${branch}'`,
  },
  {
    name: 'Commit', title: 'Save your change',
    text: 'Imagine you have just fixed a typo in README.md. A commit saves that change with a message that says what you did.',
    command: 'git commit -am "Fix typo in README"', accepts: /^git commit (?:-am|-a -m) (?:"([^"]+)"|'([^']+)')$/, choice: 'message',
    reply: ({ branch, message }) => `[${branch} 5c1e9d4] ${message}\n 1 file changed, 1 insertion(+), 1 deletion(-)`,
  },
  {
    name: 'Push', title: 'Upload the branch to your fork',
    text: 'So far only you can see the commit. Pushing sends it to your copy on GitHub.',
    command: 'git push -u origin fix-typo', accepts: /^git push (?:-u |--set-upstream )?origin ([\w][\w./-]*)$/,
    reply: ({ branch }) => `To github.com:you/project.git\n * [new branch]  ${branch} -> ${branch}`,
  },
  {
    name: 'Pull request', title: 'Ask the project to take your change',
    text: 'A pull request shows the maintainers what you changed. Say what was wrong, what you did and how you checked it.',
    button: 'Open the pull request', reply: () => 'Pull request #42 is open. A maintainer will review it.',
  },
  {
    name: 'Merge', title: 'Respond to the review',
    text: 'A maintainer may ask for changes. Commit and push to the same branch, and the pull request updates itself. When they are happy, they merge it.',
    button: 'See it merged', reply: ({ message }) => `Merged. “${message}” is now part of the original project.`,
  },
];

const START: Work = { branch: 'fix-typo', message: 'Fix typo in README' };

function Commits({ mine, message }: { mine: boolean; message: string }) {
  return (
    <ul className="lab-commits">
      {mine && <li className="lab-mine"><GitCommitHorizontal aria-hidden />{message}</li>}
      <li><GitCommitHorizontal aria-hidden />Add install guide</li>
      <li><GitCommitHorizontal aria-hidden />First version</li>
    </ul>
  );
}

/** One contribution from start to finish. The reader's own commands move the change between the three places. */
export function ContributionLab() {
  const [done, setDone] = useState(0);
  const [work, setWork] = useState(START);
  const [input, setInput] = useState('');
  const [lines, setLines] = useState<{ command?: string; text: string; wrong?: boolean }[]>([]);
  const screen = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const step = STEPS[done] as Step | undefined;
  // Later commands use the branch name the reader chose.
  const command = step?.command?.replace(START.branch, work.branch);

  useEffect(() => {
    if (screen.current) screen.current.scrollTop = screen.current.scrollHeight;
  }, [lines]);

  function finish(current: Step, typed?: string, changes: Partial<Work> = {}) {
    const next = { ...work, ...changes };
    setWork(next);
    setLines(all => [...all, { command: typed, text: current.reply(next) }]);
    setDone(done + 1);
  }

  function run(event: FormEvent) {
    event.preventDefault();
    const typed = input.trim().replace(/\s+/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    if (!typed || !step) return;
    setInput('');
    const match = step.accepts?.exec(typed);
    const chosen = match?.[1] ?? match?.[2];
    const wrongBranch = step.name === 'Push' && match && chosen !== work.branch;
    if (match && !wrongBranch) return finish(step, typed, step.choice && { [step.choice]: chosen });
    setLines(all => [...all, {
      command: typed, wrong: true,
      text: step.button ? `This step happens on GitHub. Use the “${step.button}” button.`
        : wrongBranch ? `There is no branch called ${chosen}. Yours is ${work.branch}.`
        : `This step needs: ${command}`,
    }]);
  }

  function restart() {
    setDone(0);
    setWork(START);
    setLines([]);
    setInput('');
  }

  const places = [
    {
      name: 'Original project', note: 'upstream, owned by the maintainers', icon: <Users />, exists: true, mine: done >= 8,
      tag: done === 7 ? 'Pull request open' : done >= 8 ? 'Merged' : undefined, missing: '',
    },
    { name: 'Your fork', note: 'origin, your copy on GitHub', icon: <Cloud />, exists: done >= 1, mine: done >= 6, tag: done >= 6 ? work.branch : undefined, missing: 'Appears when you fork' },
    { name: 'Your computer', note: 'local, where you edit', icon: <Laptop />, exists: done >= 2, mine: done >= 5, tag: done >= 4 ? work.branch : undefined, missing: 'Appears when you clone' },
  ];

  return (
    <div className="lab">
      <ol className="lab-steps">
        {STEPS.map(({ name }, index) => (
          <li key={name} data-state={index < done ? 'done' : index === done ? 'now' : 'later'} aria-current={index === done ? 'step' : undefined}>
            <span>{index < done ? <Check size={14} aria-label="Done" /> : index + 1}</span>{name}
          </li>
        ))}
      </ol>

      <div className="lab-places">
        {places.map(place => (
          <section key={place.name} data-exists={place.exists} aria-label={place.name}>
            <h4>{place.icon}{place.name}</h4>
            <p>{place.note}</p>
            {place.exists ? <Commits mine={place.mine} message={work.message} /> : <div className="lab-missing">{place.missing}</div>}
            {place.tag && <span className="lab-tag">{place.tag}</span>}
          </section>
        ))}
      </div>

      <div className="lab-work">
        <div className="lab-task" aria-live="polite">
          {step ? <>
            <h4>{step.title}</h4>
            <p>{step.text}</p>
            {step.button
              ? <button className="home-button" onClick={() => finish(step)}>{step.button}</button>
              : <>
                <code>{command}</code>
                <button className="home-button home-button-quiet" onClick={() => { setInput(command!); field.current?.focus(); }}>
                  Type it for me
                </button>
              </>}
          </> : <>
            <h4>That’s a complete contribution</h4>
            <p>Every pull request follows these eight steps. The next one can be on a real project.</p>
            <a className="home-button" href="#issues">Find an issue</a>
          </>}
        </div>

        <div className="lab-terminal">
          <div className="lab-bar">
            Practice terminal
            <button onClick={restart} disabled={!done && !lines.length}><RotateCcw size={13} aria-hidden /> Start again</button>
          </div>
          <div className="lab-screen" ref={screen} role="log" aria-label="Terminal output" tabIndex={0}>
            {!lines.length && <p>Commands you type here are only simulated.</p>}
            {lines.map((line, index) => (
              <div key={index} data-wrong={line.wrong}>
                {line.command && <b>$ {line.command}</b>}
                <span>{line.text}</span>
              </div>
            ))}
          </div>
          <form onSubmit={run}>
            <label htmlFor="lab-command">$</label>
            <input id="lab-command" ref={field} value={input} onChange={event => setInput(event.target.value)} disabled={!step}
              aria-label="Command" placeholder={step?.button ? 'Use the button' : step ? 'Type the command' : 'All steps done'}
              autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            <button disabled={!step || !input.trim()}>Run</button>
          </form>
        </div>
      </div>
    </div>
  );
}
