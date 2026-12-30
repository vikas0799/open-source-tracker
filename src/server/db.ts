import { attachDatabasePool } from '@vercel/functions/db-connections';
import { Pool, types } from 'pg';
import { config } from './config';
import { HttpError } from './http-error';
import { importRoster } from './roster';
import { migrate } from './schema';

export type Row = Record<string, any>;

export interface Db {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

interface Driver extends Db {
  transaction<T>(run: (tx: Db) => Promise<T>): Promise<T>;
}

// Timestamp columns hold UTC without a zone. Mark them, or browsers read them as local time.
// Dates stay strings throughout, so no driver can reinterpret them in the server's zone.
const parsers: Record<number, (value: string) => unknown> = {
  20: Number, // int8: counts and GitHub IDs
  1700: Number, // numeric: sums
  1114: value => `${value.replace(' ', 'T')}Z`,
};

/** `sslmode=require` already verifies certificates in this driver. Saying so avoids a startup warning. */
export function connectionString(raw: string) {
  let url: URL;
  try {
    url = new URL(raw.replace(/^postgres(ql)?(\+\w+)?:/, 'postgresql:'));
  } catch {
    throw new HttpError(503, 'DATABASE_URL is not a valid connection string.');
  }
  if (url.protocol !== 'postgresql:') {
    throw new HttpError(503, 'DATABASE_URL must be a PostgreSQL connection string.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const mode = url.searchParams.get('sslmode');
  if (mode ? ['prefer', 'require', 'verify-ca'].includes(mode) : !local) {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.toString();
}

function postgres(url: string): Driver {
  const pool = new Pool({
    connectionString: connectionString(url),
    max: 5,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 15_000,
    types: { getTypeParser: ((oid, format) => parsers[oid] ?? types.getTypeParser(oid, format)) as typeof types.getTypeParser },
  });
  // A dropped idle connection would otherwise stop the process.
  pool.on('error', error => console.error('Idle database connection closed:', error.message));
  if (process.env.VERCEL) attachDatabasePool(pool);
  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    async transaction(run) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query('BEGIN');
        const result = await run({ query: async (sql, params) => (await client.query(sql, params)).rows });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => { broken = true; });
        throw error;
      } finally {
        client.release(broken);
      }
    },
  };
}

/** An embedded PostgreSQL for development and tests, so neither needs a database server. */
async function embedded(): Promise<Driver> {
  // The build drops this branch, which keeps the package out of production functions.
  if (process.env.NODE_ENV !== 'production') {
    const { mkdir } = await import('node:fs/promises');
    const { PGlite } = await import('@electric-sql/pglite');
    const directory = process.env.NODE_ENV === 'test' ? 'memory://' : '.data/postgres';
    if (!directory.startsWith('memory:')) await mkdir(directory, { recursive: true });
    const db = await PGlite.create(directory, { parsers });
    return {
      query: async <T extends Row>(sql: string, params?: unknown[]) => (await db.query<T>(sql, params)).rows,
      transaction: run => db.transaction(tx => run({
        query: async <T extends Row>(sql: string, params?: unknown[]) => (await tx.query<T>(sql, params)).rows,
      })),
    };
  }
  throw new HttpError(503, 'No database is connected. Add DATABASE_URL to the project settings and redeploy.');
}

const open = async () => config.databaseUrl ? postgres(config.databaseUrl) : embedded();

/** Brings the database in line with this version of the code and of the student file. */
async function prepare(driver: Driver) {
  await migrate(driver);
  await importRoster(driver);
  return driver;
}

// Development reloads modules and bundles routes separately. They must share one connection.
const shared = globalThis as { __campusmergeDb?: Promise<Driver> };

// Not shared, so an edited schema or student file takes effect without a restart.
let ready: Promise<Driver> | undefined;

function driver() {
  shared.__campusmergeDb ??= open().catch(error => {
    shared.__campusmergeDb = undefined; // let the next request try again
    throw error;
  });
  return ready ??= shared.__campusmergeDb.then(prepare).catch(error => {
    ready = undefined;
    throw error;
  });
}

export const db = {
  query: async <T extends Row = Row>(sql: string, params?: unknown[]) => (await driver()).query<T>(sql, params),
  transaction: async <T>(run: (tx: Db) => Promise<T>) => (await driver()).transaction(run),
};

/** Current time in the form every timestamp column and comparison uses. */
export const now = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();

/** Collects WHERE conditions with their numbered parameters. Subqueries can share one parameter list. */
export class Filter {
  private readonly conditions: string[] = [];

  constructor(readonly params: unknown[] = []) {}

  value(value: unknown) {
    this.params.push(value);
    return `$${this.params.length}`;
  }

  and(condition: string) {
    this.conditions.push(condition);
    return this;
  }

  between(column: string, { start, end }: { start?: string; end?: string }) {
    if (start) this.and(`${column} >= ${this.value(start)}`);
    if (end) this.and(`${column} <= ${this.value(end)}`);
    return this;
  }

  toString() {
    return this.conditions.length ? `WHERE ${this.conditions.join(' AND ')}` : '';
  }
}
