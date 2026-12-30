import { pathId, route } from '@/server/http';
import { listPullRequests } from '@/server/pull-requests';
import { findStudent } from '@/server/students';

export const GET = route(async (request, params) => {
  const { id } = await findStudent(pathId(params));
  return listPullRequests(request, { studentId: id, limit: 50 });
});
