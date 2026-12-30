import { queryParams, route } from '@/server/http';
import { HttpError } from '@/server/http-error';
import { beginnerIssues } from '@/server/issues';
import { ISSUE_LANGUAGES } from '@/types/issues';

export const GET = route(async request => {
  const requested = queryParams(request).text('language');
  const language = ISSUE_LANGUAGES.find(name => name === requested);
  if (!language) throw new HttpError(422, `language must be one of: ${ISSUE_LANGUAGES.join(', ')}.`);
  return beginnerIssues(language);
}, 'everyone');
