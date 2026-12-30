/**
 * Programs and links from bitwiseschool.com. Dates, stipends and rules change every year, so check them on the
 * official sites each December.
 */

export interface Program {
  name: string;
  org: string;
  url: string;
  stipend: string;
  timeline: string;
  eligibility: string;
  paid: boolean;
  caveat?: string;
}

export const PROGRAMS: Program[] = [
  {
    name: 'Google Summer of Code (GSoC)', org: 'Google', paid: true,
    url: 'https://summerofcode.withgoogle.com/',
    stipend: '$1,500–$6,600 (depends on project size and your country)',
    timeline: 'Organizations announced 18 February 2027. Apply 15 to 30 March 2027.',
    eligibility: '18+, open to all',
  },
  {
    name: 'Outreachy', org: 'Software Freedom Conservancy', paid: true,
    url: 'https://www.outreachy.org/',
    stipend: '$7,000',
    timeline: 'Two cohorts a year (May–Aug and Dec–Mar)',
    eligibility: 'People underrepresented in tech where they live',
  },
  {
    name: 'LFX Mentorship', org: 'Linux Foundation (CNCF, OpenSSF and more)', paid: true,
    url: 'https://mentorship.lfx.linuxfoundation.org/',
    stipend: 'Up to $6,600',
    timeline: 'Three terms a year: Mar–May, Jun–Aug, Sep–Nov',
    eligibility: 'Open to all',
  },
  {
    name: 'Code for GovTech – Dedicated Mentoring Program (C4GT DMP)', org: 'Code for GovTech', paid: true,
    url: 'https://app.codeforgovtech.in/',
    stipend: '₹1,00,000',
    timeline: 'Annual 3-month summer cycle',
    eligibility: 'Students and working professionals',
  },
  {
    name: 'FOSSEE Summer Fellowship', org: 'IIT Bombay', paid: true,
    url: 'https://fossee.in/fellowship',
    stipend: 'Paid fellowship',
    timeline: 'Annual summer fellowship',
    eligibility: 'Students, primarily in India',
  },
  {
    name: 'Summer of Bitcoin', org: 'Summer of Bitcoin', paid: true,
    url: 'https://www.summerofbitcoin.org/',
    stipend: '$3,000 (paid in Bitcoin)',
    timeline: 'Annual summer program',
    eligibility: 'University students',
  },
  {
    name: 'Igalia Coding Experience', org: 'Igalia', paid: true,
    url: 'https://www.igalia.com/coding-experience/',
    stipend: '$7,000',
    timeline: 'Periodic openings',
    eligibility: 'Open to all',
  },
  {
    name: 'European Summer of Code (ESoC)', org: 'European Summer of Code', paid: true,
    url: 'https://www.esoc.dev/',
    stipend: 'Stipends available',
    timeline: '2026 cycle: batches opened Feb 18 and Mar 19',
    eligibility: 'Open worldwide, new contributors welcome',
  },
  {
    name: 'Open Source Research Experience (OSRE)', org: 'UC Santa Cruz OSPO', paid: true,
    url: 'https://ucsc-ospo.github.io/osre/',
    stipend: 'Varies, sponsored projects',
    timeline: 'Summer research program',
    eligibility: 'Undergraduate and graduate students',
  },
  {
    name: 'MLH Fellowship', org: 'Major League Hacking', paid: true,
    url: 'https://fellowship.mlh.com/',
    stipend: 'Educational stipend',
    timeline: '12-week remote cohorts',
    eligibility: '18+, students and recent graduates',
    caveat: 'Recent batches have had few or no matches for applicants living in India. Check the current batch before applying.',
  },
  {
    name: 'Open Source Promotion Plan (OSPP)', org: 'Institute of Software, Chinese Academy of Sciences', paid: true,
    url: 'https://summer.ospp.ac.cn/',
    stipend: 'Paid',
    timeline: 'Summer program (applications usually close in June)',
    eligibility: 'University students; mainly China, some international projects',
  },
  {
    name: 'Season of KDE', org: 'KDE Community', paid: false,
    url: 'https://mentorship.kde.org/sok/',
    stipend: 'Unpaid (certificate and swag)',
    timeline: 'Jan–Mar; applications close mid-January',
    eligibility: 'Students',
  },
  {
    name: 'GirlScript Summer of Code (GSSoC)', org: 'GirlScript Foundation', paid: false,
    url: 'https://gssoc.girlscript.org/',
    stipend: 'Unpaid (certificates, goodies)',
    timeline: 'Annual summer program',
    eligibility: 'Open to all, beginner-friendly',
  },
  {
    name: 'Kharagpur Winter of Code (KWoC)', org: 'KOSS, IIT Kharagpur', paid: false,
    url: 'https://kwoc.kossiitkgp.org/',
    stipend: 'Unpaid',
    timeline: 'Winter (December–January)',
    eligibility: 'Students, beginner-friendly',
  },
  {
    name: 'Djangonaut Space', org: 'Django Community', paid: false,
    url: 'https://djangonaut.space/',
    stipend: 'Unpaid (mentorship)',
    timeline: '8-week sessions, several a year',
    eligibility: 'Anyone who wants to contribute to Django',
  },
];

/** `month` marks a date estimated from last year's cycle. Entries disappear once they have passed. */
export const DATES: { from: string; to?: string; month?: boolean; label: string; url: string }[] = [
  { from: '2027-01-01', month: true, label: 'Season of KDE 2027 applications close', url: 'https://mentorship.kde.org/sok/' },
  { from: '2027-02-01', month: true, label: 'LFX Mentorship opens applications for the spring term', url: 'https://mentorship.lfx.linuxfoundation.org/' },
  { from: '2027-02-18', label: 'GSoC 2027 announces its organizations. Pick yours early.', url: 'https://summerofcode.withgoogle.com/' },
  { from: '2027-03-15', to: '2027-03-30', label: 'GSoC 2027 contributor applications', url: 'https://summerofcode.withgoogle.com/' },
];

export interface Research {
  name: string;
  host: string;
  country: string;
  url: string;
  who: string;
  note?: string;
}

export const RESEARCH: Research[] = [
  {
    name: 'DAAD WISE (Working Internships in Science and Engineering)', host: 'DAAD', country: 'Germany',
    url: 'https://www.daad.in/en/',
    who: 'Pre-final-year BTech/BS students at DAAD partner institutes (IITs, NITs, IIITs, IISERs and others)',
    note: 'You must find a German professor who agrees to host you. Search "WISE" on the DAAD India site.',
  },
  {
    name: 'Mitacs Globalink Research Internship', host: 'Mitacs', country: 'Canada',
    url: 'https://www.mitacs.ca/our-programs/globalink-research-internship-students/',
    who: 'Undergraduates from partner countries, including India',
    note: "Check whether the current year's round is open; availability has varied.",
  },
  {
    name: 'France Excellence Charpak Summer Training Scholarship', host: 'Campus France India', country: 'France',
    url: 'https://www.inde.campusfrance.org/france-excellence-charpak-summer-training-scholarship',
    who: 'Indian students for a summer stay at a French institution',
  },
  {
    name: 'S.N. Bose Scholars Program', host: 'IUSSTF / SERB', country: 'USA',
    url: 'https://iusstf.org/s-n-bose-scholars-program',
    who: 'BTech/BS and MTech/MS students in science and engineering',
    note: "Selection is through your institute's nomination.",
  },
  {
    name: 'ETH Student Summer Research Fellowship (Computer Science)', host: 'ETH Zurich', country: 'Switzerland',
    url: 'https://inf.ethz.ch/studies/summer-research-fellowship.html',
    who: "Undergraduate and master's students worldwide",
  },
  {
    name: 'KAUST Internships (VSRP)', host: 'KAUST', country: 'Saudi Arabia',
    url: 'https://admissions.kaust.edu.sa/study/internships',
    who: "Undergraduate and master's students",
  },
  {
    name: 'OIST Research Internship', host: 'Okinawa Institute of Science and Technology', country: 'Japan',
    url: 'https://www.oist.jp/research-internship',
    who: 'Undergraduate and graduate students',
  },
  {
    name: 'Summer Research Fellowship Programme (SRFP)', host: 'IAS, INSA and NASI', country: 'India',
    url: 'https://www.ias.ac.in/Science_Education/Summer_Research_Fellowship_Programme/',
    who: 'Science and engineering students; placed with researchers across India',
  },
  {
    name: 'SURGE', host: 'IIT Kanpur', country: 'India',
    url: 'https://surge.iitk.ac.in/',
    who: 'Undergraduate students from any institute',
  },
  {
    name: 'SPARK', host: 'IIT Roorkee', country: 'India',
    url: 'https://spark.iitr.ac.in/',
    who: 'Undergraduate students from any institute',
  },
  {
    name: 'Research Fellows Program', host: 'Microsoft Research India', country: 'India',
    url: 'https://www.microsoft.com/en-us/research/academic-program/research-fellows-program-at-microsoft-research-india/',
    who: 'Graduates (BTech/MTech/MS) before a PhD',
  },
];

export interface LinkGroup {
  id: string;
  title: string;
  links: { name: string; url: string; description: string }[];
}

export const LINKS: LinkGroup[] = [
  {
    id: 'dsa', title: 'DSA and coding practice',
    links: [
      { name: 'LeetCode', url: 'https://leetcode.com/', description: 'The standard platform for interview problems.' },
      { name: "Striver's A2Z DSA Sheet", url: 'https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2/', description: 'A step-by-step DSA sheet from takeUforward.' },
      { name: 'NeetCode Roadmap', url: 'https://neetcode.io/roadmap', description: 'Patterns-based problem roadmap with video solutions.' },
      { name: 'GeeksforGeeks', url: 'https://www.geeksforgeeks.org/', description: 'Articles and practice problems for every CS topic.' },
      { name: 'InterviewBit', url: 'https://www.interviewbit.com/', description: 'Structured interview preparation tracks.' },
      { name: 'Codeforces', url: 'https://codeforces.com/', description: 'Competitive programming contests every week.' },
      { name: 'CodeChef', url: 'https://www.codechef.com/', description: 'Contests and practice, popular in India.' },
      { name: 'AtCoder', url: 'https://atcoder.jp/', description: 'Well-designed contests, great for beginners.' },
    ],
  },
  {
    id: 'web', title: 'Web development',
    links: [
      { name: 'MDN Web Docs', url: 'https://developer.mozilla.org/en-US/', description: 'The reference for HTML, CSS and JavaScript.' },
      { name: 'javascript.info', url: 'https://javascript.info/', description: 'A modern, in-depth JavaScript tutorial.' },
      { name: 'React docs', url: 'https://react.dev/learn', description: 'Official React tutorial and reference.' },
      { name: 'Node.js Learn', url: 'https://nodejs.org/en/learn', description: 'Official Node.js guides.' },
      { name: 'Express', url: 'https://expressjs.com/', description: 'Express.js documentation and guides.' },
      { name: 'MongoDB University', url: 'https://learn.mongodb.com/', description: 'Free official MongoDB courses.' },
      { name: '100xDevs Projects', url: 'https://projects.100xdevs.com/', description: 'Project-based web development tracks.' },
      { name: 'The Odin Project', url: 'https://www.theodinproject.com/', description: 'A free full-stack curriculum.' },
      { name: 'freeCodeCamp', url: 'https://www.freecodecamp.org/', description: 'Free courses and certifications.' },
      { name: 'roadmap.sh', url: 'https://roadmap.sh/', description: 'Visual roadmaps for every developer role.' },
    ],
  },
  {
    id: 'cs', title: 'CS fundamentals and system design',
    links: [
      { name: 'CS50x', url: 'https://cs50.harvard.edu/x/', description: "Harvard's free introduction to computer science." },
      { name: 'OSTEP (free OS book)', url: 'https://pages.cs.wisc.edu/~remzi/OSTEP/', description: 'Operating Systems: Three Easy Pieces.' },
      { name: 'SQLBolt', url: 'https://sqlbolt.com/', description: 'Interactive SQL lessons.' },
      { name: 'System Design Primer', url: 'https://github.com/donnemartin/system-design-primer', description: 'The most popular open system design guide.' },
      { name: 'ByteByteGo', url: 'https://bytebytego.com/', description: 'Visual explanations of system design concepts.' },
      { name: 'Gate Smashers (YouTube)', url: 'https://www.youtube.com/@GateSmashers', description: 'OS, DBMS and CN explained in Hindi.' },
      { name: 'Neso Academy (YouTube)', url: 'https://www.youtube.com/@nesoacademy', description: 'Detailed CS fundamentals lectures.' },
      { name: 'Tech Interview Handbook', url: 'https://www.techinterviewhandbook.org/', description: 'Free guide to coding interviews and resumes.' },
    ],
  },
  {
    id: 'ai', title: 'AI and machine learning',
    links: [
      { name: 'Hugging Face Learn', url: 'https://huggingface.co/learn', description: 'Free courses on LLMs, agents and more.' },
      { name: 'DeepLearning.AI short courses', url: 'https://www.deeplearning.ai/short-courses/', description: 'Short, practical GenAI courses.' },
      { name: 'Anthropic courses', url: 'https://github.com/anthropics/courses', description: 'Prompting and tool-use courses from Anthropic.' },
      { name: 'Claude docs', url: 'https://docs.claude.com/', description: 'Guides for building with Claude models.' },
      { name: 'OpenAI Cookbook', url: 'https://cookbook.openai.com/', description: 'Examples and guides for building with LLMs.' },
      { name: 'Neural Networks: Zero to Hero', url: 'https://karpathy.ai/zero-to-hero.html', description: "Andrej Karpathy's course, from scratch to GPT." },
      { name: 'fast.ai', url: 'https://course.fast.ai/', description: 'Practical deep learning for coders.' },
      { name: 'Machine Learning Crash Course', url: 'https://developers.google.com/machine-learning/crash-course', description: "Google's free ML fundamentals course." },
      { name: 'Kaggle Learn', url: 'https://www.kaggle.com/learn', description: 'Short hands-on data science lessons.' },
    ],
  },
  {
    id: 'hackathons', title: 'Hackathons and contests',
    links: [
      { name: 'Devpost', url: 'https://devpost.com/hackathons', description: 'Online and in-person hackathons worldwide.' },
      { name: 'Major League Hacking', url: 'https://mlh.io/', description: 'Student hackathon league and events.' },
      { name: 'Devfolio', url: 'https://devfolio.co/hackathons', description: "India's hackathon platform." },
      { name: 'Unstop hackathons', url: 'https://unstop.com/hackathons', description: 'College and company hackathons in India.' },
      { name: 'HackerEarth challenges', url: 'https://www.hackerearth.com/challenges/', description: 'Hiring challenges and hackathons.' },
      { name: 'Kaggle competitions', url: 'https://www.kaggle.com/competitions', description: 'Data science and ML competitions.' },
    ],
  },
  {
    id: 'jobs', title: 'Jobs and internships',
    links: [
      { name: 'LinkedIn Jobs', url: 'https://www.linkedin.com/jobs/', description: 'The largest job board; set alerts for fresher roles.' },
      { name: 'Wellfound', url: 'https://wellfound.com/jobs', description: 'Startup jobs, formerly AngelList Talent.' },
      { name: 'Work at a Startup (YC)', url: 'https://www.workatastartup.com/', description: 'Jobs at Y Combinator companies.' },
      { name: 'Internshala', url: 'https://internshala.com/', description: 'Internships and fresher jobs in India.' },
      { name: 'Naukri', url: 'https://www.naukri.com/', description: "India's biggest job portal." },
      { name: 'Instahyre', url: 'https://www.instahyre.com/', description: 'Curated tech jobs in India.' },
      { name: 'Cutshort', url: 'https://cutshort.io/', description: 'Tech jobs matched by skills.' },
      { name: 'Indeed India', url: 'https://in.indeed.com/', description: 'Large job search engine.' },
      { name: 'Unstop jobs', url: 'https://unstop.com/jobs', description: 'Jobs and internships for students.' },
      { name: 'HN: Who is hiring?', url: 'https://news.ycombinator.com/submitted?id=whoishiring', description: 'Monthly hiring threads, many remote startup roles.' },
      { name: 'Remote OK', url: 'https://remoteok.com/', description: 'Remote jobs worldwide.' },
      { name: 'We Work Remotely', url: 'https://weworkremotely.com/', description: 'Remote jobs board.' },
      { name: 'Himalayas', url: 'https://himalayas.app/jobs', description: 'Remote jobs with timezone filters.' },
    ],
  },
  {
    id: 'open-source', title: 'Open source',
    links: [
      { name: 'Google Summer of Code', url: 'https://summerofcode.withgoogle.com/', description: 'Paid open-source mentorship every summer.' },
      { name: 'LFX Mentorship', url: 'https://mentorship.lfx.linuxfoundation.org/', description: 'Linux Foundation mentorships, three terms a year.' },
      { name: 'Outreachy', url: 'https://www.outreachy.org/', description: 'Paid internships for underrepresented groups in tech.' },
      { name: 'Good First Issues', url: 'https://goodfirstissues.com/', description: 'Beginner-friendly issues across GitHub.' },
      { name: 'Up For Grabs', url: 'https://up-for-grabs.net/', description: 'Projects looking for new contributors.' },
      { name: 'First Contributions', url: 'https://github.com/firstcontributions/first-contributions', description: 'Make your first pull request, step by step.' },
    ],
  },
  {
    id: 'research', title: 'Research',
    links: [
      { name: 'CSRankings', url: 'https://csrankings.org/', description: 'Find active CS professors and labs by research area.' },
      { name: 'Google Scholar', url: 'https://scholar.google.com/', description: "Search papers and see a professor's recent work." },
      { name: 'arXiv: cs.AI', url: 'https://arxiv.org/list/cs.AI/recent', description: 'The latest AI research papers.' },
    ],
  },
  {
    id: 'career', title: 'Student perks and resumes',
    links: [
      { name: 'GitHub Student Developer Pack', url: 'https://education.github.com/pack', description: 'Free tools and credits with your college email.' },
      { name: 'Overleaf CV templates', url: 'https://www.overleaf.com/gallery/tagged/cv', description: 'Clean LaTeX resume templates.' },
    ],
  },
];

/** Study material on bitwiseschool.com. */
export const STUDY = [
  { path: '/dsa-sheet', title: 'DSA sheet', text: '153 LeetCode problems by topic, with progress tracking.' },
  { path: '/notes', title: 'Interview notes', text: 'DSA with diagrams, JavaScript, backend, operating systems, networks and DBMS.' },
  { path: '/system-design/', title: 'System design', text: '27 chapters on how backends work, from HTTP to Kafka and AI agents.' },
  { path: '/projects', title: 'Project ideas', text: 'Projects worth putting on a resume, from beginner to AI.' },
  { path: '/blog/student-perks', title: 'Student perks', text: 'Free tools and credits that your college email unlocks.' },
  { path: '/blog/ai-job-profiles', title: 'AI job profiles', text: 'What Forward Deployed, GenAI and Applied AI engineers do.' },
  { path: '/courses', title: 'Courses', text: 'Generative AI, full stack, DSA and more.' },
  { path: '/blog', title: 'Blog', text: 'Guides for learning to code and getting hired.' },
];
