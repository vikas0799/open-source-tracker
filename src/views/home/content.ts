/** The Mentor page, and the short version on the Home page. The text comes from bitwiseschool.com. */
export const MENTOR = {
  name: 'Vikas Patel',
  role: 'Founder and lead instructor, Bitwise School',
  photo: '/vikas-patel.jpg',
  facts: [
    '5+ years of industry experience, Ex-Infosys',
    'Has taught at Chitkara University, LPU and Chandigarh University',
    'Full stack, Linux, DBMS, operating systems and computer networks',
  ],
  headline: 'Taught by someone who has stood in both rooms: the classroom and the codebase',
  about: [
    'Vikas teaches in university classrooms and builds software. He saw the gap between what colleges teach and what the industry expects, and how little exposure most students get to open source, research and global opportunities. Bitwise exists to close that gap.',
  ],
};

export const STARTING_POINTS = [
  { href: '#practice', title: 'I’m new to Git', text: 'Walk through one contribution and type each command yourself. Nothing here touches a real project.', action: 'Practice the steps' },
  { href: '#issues', title: 'I know Git, but haven’t contributed', text: 'Browse open beginner issues from established projects that nobody has been assigned to yet.', action: 'Find an issue' },
  { href: '#programs', title: 'I want a mentorship program', text: 'Compare Google Summer of Code, LFX, Outreachy and the MLH Fellowship, and see when to apply.', action: 'Compare programs' },
];

/** Commands use placeholders in capitals, which the reader replaces. */
export const RESCUES = [
  {
    problem: 'I committed to main by mistake',
    answer: 'Move the commit to its own branch, then put main back where it was. This works while the commit is still only on your computer.',
    commands: ['git switch -c my-fix', 'git branch -f main origin/main'],
  },
  {
    problem: 'My commit message is wrong',
    answer: 'Rewrite the last message. If you had already pushed it to your fork, push again with --force-with-lease.',
    commands: ['git commit --amend -m "Clearer message"'],
  },
  {
    problem: 'I left a file out of my commit',
    answer: 'Add the file to the last commit and keep the same message.',
    commands: ['git add FILE', 'git commit --amend --no-edit'],
  },
  {
    problem: 'I want to undo my last commit',
    answer: 'This removes the commit and keeps your changes ready to commit again. Use it only before you push.',
    commands: ['git reset --soft HEAD~1'],
  },
  {
    problem: 'I have a merge conflict',
    answer: 'Open each listed file, choose the lines to keep and delete the <<<<<<<, ======= and >>>>>>> markers. Then finish the merge. To back out instead, run git merge --abort.',
    commands: ['git status', 'git add FILE', 'git commit'],
  },
  {
    problem: 'My branch is behind the project',
    answer: 'Bring the project’s newest changes into your branch, then update your fork.',
    commands: ['git fetch upstream', 'git merge upstream/main', 'git push'],
  },
  {
    problem: 'My push was denied (403)',
    answer: 'You probably cloned the original project, not your fork. Keep the original as upstream and point origin at your fork.',
    commands: ['git remote rename origin upstream', 'git remote add origin https://github.com/YOU/PROJECT.git', 'git push -u origin my-fix'],
  },
  {
    problem: 'I committed a password or key',
    answer: 'If you pushed it, treat it as stolen and replace it with a new one first. Deleting it from Git is not enough. These commands then take the file out of your last commit.',
    commands: ['git rm --cached .env', 'echo ".env" >> .gitignore', 'git add .gitignore', 'git commit --amend --no-edit'],
  },
  {
    problem: 'My commit disappeared',
    answer: 'Git keeps old commits for weeks. Find yours in the list and put a new branch on it.',
    commands: ['git reflog', 'git switch -c recovered COMMIT_ID'],
  },
  {
    problem: 'Git says “detached HEAD”',
    answer: 'You are looking at a commit, not a branch. Start a branch here to keep any work you have done.',
    commands: ['git switch -c my-work'],
  },
  {
    problem: 'I’m stuck in a strange text editor',
    answer: 'That is Vim, asking for a commit message. Press Esc, type the command below and press Enter to save and leave.',
    commands: [':wq'],
  },
];

/** Checked on the official sites on 30 December 2026. */
export const PROGRAMS = [
  {
    name: 'Google Summer of Code', url: 'https://summerofcode.withgoogle.com/',
    about: 'Build one project with an open-source organization over 12 or more weeks.',
    who: 'Aged 18 or over, and a student or new to open source',
    paid: 'Yes, after you pass each evaluation',
    when: 'Organizations announced 18 February 2027. Apply 15 to 30 March 2027.',
  },
  {
    name: 'LFX Mentorship', url: 'https://mentorship.linuxfoundation.org/',
    about: 'Work with a mentor on a Linux Foundation project such as Kubernetes.',
    who: 'Aged 18 or over. You can complete it once.',
    paid: 'Many projects, but not all',
    when: 'Terms usually start in March, June and September.',
  },
  {
    name: 'Outreachy', url: 'https://www.outreachy.org/',
    about: 'A remote open-source internship of about three months.',
    who: 'Aged 18 or over, and facing under-representation or bias in your country’s tech industry',
    paid: 'Yes, 7,000 US dollars',
    when: 'Internships usually start in May and December. Dates for the next round are not out yet.',
  },
  {
    name: 'MLH Fellowship', url: 'https://fellowship.mlh.com/',
    about: 'A 12-week remote alternative to an internship, working on real open-source projects.',
    who: 'See the current rules on the site',
    paid: 'Yes, a stipend',
    when: 'Several start dates. See the site.',
  },
];

/** GitHub lists each repository's beginner issues at /contribute. All of these had some on 30 December 2026. */
export const PROJECTS = [
  ['Kubernetes', 'kubernetes/website'], ['Apache Airflow', 'apache/airflow'], ['Rust Clippy', 'rust-lang/rust-clippy'],
  ['PyTorch', 'pytorch/pytorch'], ['WordPress', 'WordPress/gutenberg'], ['Next.js', 'vercel/next.js'], ['VS Code', 'microsoft/vscode'],
  ['Grafana', 'grafana/grafana'], ['Meshery', 'meshery/meshery'], ['Layer5', 'layer5io/layer5'], ['FreeCAD', 'FreeCAD/FreeCAD'],
  ['Oppia', 'oppia/oppia'], ['stdlib', 'stdlib-js/stdlib'], ['p5.js', 'processing/p5.js'], ['JupyterLab', 'jupyterlab/jupyterlab'],
  ['Jenkins', 'jenkinsci/jenkins'],
];

export const QUESTIONS = [
  ['Do I need to be an expert?', 'No. Projects also need clearer documentation, better error messages, missing tests and small bug fixes. Reading the code around one small issue teaches you more than waiting until you feel ready.'],
  ['How do I choose a project?', 'Start with something you already use. Check that pull requests were merged in the last few weeks and that the project has a CONTRIBUTING file. Then comment on the issue and say you would like to work on it.'],
  ['Can I use AI to write my pull request?', 'Read the project’s contribution guide first. Some projects ask you to disclose AI use and some do not accept it. Use it to understand the code, run the tests yourself, and only submit changes you can explain line by line.'],
  ['What if nobody reviews it?', 'Reviews can take days or weeks because many maintainers are volunteers. After about a week, one polite comment is fine. Meanwhile, start on another issue.'],
  ['What if my pull request is closed?', 'It happens to every contributor. Read the reason, ask one specific question if it isn’t clear, and use the answer in your next attempt.'],
  ['How does GitTrack see my work?', 'Your teacher adds your GitHub username. GitTrack then reads your public pull requests and shows which were merged, are still open or were closed.'],
];
