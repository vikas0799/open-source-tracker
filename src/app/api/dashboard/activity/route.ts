import { activityTimeline, topOrganizations, topRepositories } from '@/server/analytics';
import { queryParams, route } from '@/server/http';

export const GET = route(async request => {
  const query = queryParams(request);
  const range = query.range();
  const [timeline, repositories, organizations] = await Promise.all([
    activityTimeline(range, query.int('days', 1, 3660, undefined)),
    topRepositories(range),
    query.flag('compact', false) ? [] : topOrganizations(range),
  ]);
  return { timeline, top_repositories: repositories, top_organizations: organizations };
});
