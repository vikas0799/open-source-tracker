/** `open`: local development without a password. `locked`: nobody can sign in until the settings are fixed. */
export interface Session {
  access: 'open' | 'signed-in' | 'signed-out' | 'locked';
  detail?: string;
}
