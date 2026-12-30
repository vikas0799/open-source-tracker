import { dashboardSummary, leaderboard } from '@/server/analytics';
import { queryParams, route } from '@/server/http';

export const GET = route(async request => {
  const { dateFrom, dateTo } = queryParams(request).range();
  const [summary, students] = await Promise.all([
    dashboardSummary({ dateFrom, dateTo }), leaderboard(50, 'merged', { dateFrom, dateTo }),
  ]);
  return { summary, students, generated_at: new Date().toISOString() };
});
