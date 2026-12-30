export interface Job {
  id: string;
  title: string;
  company: string;
  url: string;
  location: string;
  kind: 'internship' | 'fresher' | 'job';
  posted_at: string | null;
  source: string;
}

export interface Hackathon {
  id: string;
  title: string;
  organizer: string;
  url: string;
  location: string;
  /** As the organizer writes them, such as "Jan 09 - 11, 2027". */
  dates: string;
  /** Last day, when the dates could be read. */
  ends_on: string | null;
  open: boolean;
  prize: string;
  themes: string[];
}

export interface Contest {
  id: string;
  title: string;
  url: string;
  starts_at: string;
  minutes: number;
  platform: 'Codeforces' | 'LeetCode';
}

export interface Opportunities {
  jobs: Job[];
  hackathons: Hackathon[];
  contests: Contest[];
  /** Sites that could not be read at all, so their entries are missing. */
  missing: string[];
}
