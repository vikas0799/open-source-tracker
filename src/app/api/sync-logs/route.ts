import { db, Filter } from '@/server/db';
import { queryParams, route } from '@/server/http';

export const GET = route(async request => {
  const query = queryParams(request);
  const studentId = query.id('student_id');
  const status = query.text('status');
  const filter = new Filter();
  if (studentId) filter.and(`student_id = ${filter.value(studentId)}`);
  if (status) filter.and(`status = ${filter.value(status)}`);
  return db.query(
    `SELECT id, student_id, scope_id, started_at, finished_at, status, discovered_count, new_pr_count, updated_pr_count,
       error_message, is_complete FROM sync_logs ${filter} ORDER BY started_at DESC, id DESC
     LIMIT ${query.int('limit', 1, 200, 50)}`, filter.params);
});
