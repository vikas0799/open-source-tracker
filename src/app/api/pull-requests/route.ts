import { queryParams, route } from '@/server/http';
import { listPullRequests } from '@/server/pull-requests';

export const GET = route(async request =>
  listPullRequests(request, { studentId: queryParams(request).id('student_id'), limit: 20 }));
