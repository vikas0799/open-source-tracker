/** An error whose message is safe and useful to show to the teacher. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
