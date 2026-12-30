import { studentStatistics } from '@/server/analytics';
import { pathId, queryParams, route } from '@/server/http';

export const GET = route(async (request, params) => {
  const query = queryParams(request);
  return studentStatistics(pathId(params), query.range(), query.text('filter_by') ?? 'created');
});
