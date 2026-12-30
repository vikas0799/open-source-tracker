export interface Changes {
  added: number;
  changed: number;
  /** Names, so that nobody disappears unnoticed. */
  removed: string[];
}

/** What publishing changes on the live site: the leaderboards' class list and the students with pull requests. */
export interface Published {
  class: Changes;
  students: Changes;
}
