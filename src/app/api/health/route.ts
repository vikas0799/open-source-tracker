import { db } from '@/server/db';
import { route } from '@/server/http';
import { HttpError } from '@/server/http-error';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  let database = 'ok';
  try {
    await db.query('SELECT 1');
  } catch (error) {
    // Connection errors can contain host names and user names. Keep those in the server log.
    console.error('Database check failed:', error);
    database = error instanceof HttpError ? error.message : 'unavailable';
  }
  return {
    status: database === 'ok' ? 'ok' : 'degraded', timestamp: new Date().toISOString(), database,
    service: 'CampusMerge API', version: '2.0.0',
  };
}, 'everyone');
