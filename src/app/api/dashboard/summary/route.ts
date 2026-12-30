import { dashboardSummary } from '@/server/analytics';
import { queryParams, route } from '@/server/http';

/** Totals without names. The Home page shows them to everyone. */
export const GET = route(async request => {
  const query = queryParams(request);
  return dashboardSummary(query.range(), query.flag('compact', false));
}, 'everyone');
