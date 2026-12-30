import { leaderboard } from '@/server/analytics';
import { queryParams, route } from '@/server/http';

export const GET = route(async request => {
  const query = queryParams(request);
  return leaderboard(query.int('limit', 1, 50, 10), query.text('sort_by') ?? 'merged', query.range());
});
