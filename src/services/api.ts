import {
  Student,
  PaginatedStudents,
  PullRequest,
  TrackingScope,
  SyncLog,
  DashboardCards,
  LeaderboardEntry,
  ActivityData,
  StudentStatistics,
} from '../types';
import type { ClassEntry, ClassList } from '../types/class';
import type { BeginnerIssue, IssueLanguage } from '../types/issues';
import type { Opportunities } from '../types/opportunities';
import type { Session } from '../types/session';

const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Sent to `window` when the server no longer accepts the sign-in, or the teacher signs out. */
export const SIGNED_OUT = 'campusmerge:signed-out';

export const SLOW_START_MESSAGE = 'Still loading. The database may be waking up.';
const CACHE_TTL_MS = 30_000;
const responseCache = new Map<string, { data: unknown; expiresAt: number }>();

const pending = new Map<string, Promise<unknown>>();
let version = 0;

export function invalidateApiCache() {
  version++;
  responseCache.clear();
  pending.clear();
}

function announceSignOut() {
  invalidateApiCache();
  window.dispatchEvent(new Event(SIGNED_OUT));
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const isRead = (options.method || 'GET') === 'GET';
  const cacheable = isRead && !/^\/(sync-|session$|class$)/.test(endpoint);
  // A directory search owns its abort signal. Never share a cancellable request.
  const share = isRead && !options.signal;
  const cached = responseCache.get(endpoint);
  if (cacheable && cached && Date.now() < cached.expiresAt) return cached.data as T;
  if (share && pending.has(endpoint)) return pending.get(endpoint) as Promise<T>;

  const startVersion = version;
  // The dashboard loads first. Leave enough time for a sleeping database to wake up.
  const timeoutMs = endpoint.startsWith('/dashboard/') ? 30_000 : 0;
  const controller = timeoutMs && !options.signal ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : undefined;
  const work = fetchJson<T>(endpoint, controller ? { ...options, signal: controller.signal } : options)
    .catch(error => {
      if (controller?.signal.aborted) throw new ApiError('The server took too long to respond. Please try again.', 408);
      throw error;
    });
  if (share) pending.set(endpoint, work);
  try {
    const data = await work;
    if (!isRead && endpoint !== '/assistant') invalidateApiCache();
    if (cacheable && version === startVersion && !options.signal?.aborted) {
      if (responseCache.size >= 64) responseCache.delete(responseCache.keys().next().value!);
      responseCache.set(endpoint, { data, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return data;
  } finally {
    window.clearTimeout(timer);
    if (pending.get(endpoint) === work) pending.delete(endpoint);
  }
}

async function fetchJson<T>(endpoint: string, options: RequestInit): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body) headers.set('Content-Type', 'application/json');

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorMsg = `HTTP Error ${response.status}`;
    try {
      const errData = await response.json();
      if (errData && errData.detail) {
        errorMsg = typeof errData.detail === 'string' ? errData.detail : JSON.stringify(errData.detail);
      }
    } catch {
      // ignore
    }
    if (response.status === 401 && endpoint !== '/session') announceSignOut();
    throw new ApiError(errorMsg, response.status);
  }

  return response.json() as Promise<T>;
}

type Counts = { total: number; merged: number; open: number; closed: number };
export type Comparison = {
  students: (Counts & {
    id: number; name: string; username: string; synced_at: string | null;
    repositories: number; owners: number; external_merged: number; external_closed: number;
    score: number | null; merge_rate: number | null;
    points?: { acceptance: number; volume: number; reach: number } | null;
    missing_stars?: number;
    examples: { repo: string; number: number; title: string; merged: boolean }[];
  })[];
  owners: {
    name: string;
    program_years?: number;
    activity: Record<number, (Counts & {
      credits?: { repo: string; stars: number | null; credited: number; points: number }[];
    }) | undefined>;
    programs: Partial<Record<'gsoc' | 'lfx' | 'outreachy', Record<string, string>>>;
  }[];
  owner_count: number;
};

export const api = {
  // Session
  getSession: () => request<Session>('/session'),
  signIn: (password: string) => request<Session>('/session', { method: 'POST', body: JSON.stringify({ password }) }),
  signOut: async () => {
    await request<Session>('/session', { method: 'DELETE' });
    announceSignOut();
  },

  ask: (question: string, studentId: number | null, previous: string | undefined, signal: AbortSignal) =>
    request<{
      answer: string;
      comparison?: Comparison;
      choices?: { label: string; username: string; question: string }[];
      rows: { label: string; value: string; student_id?: number }[];
    }>('/assistant', {
      method: 'POST', signal,
      body: JSON.stringify({ question, student_id: studentId, previous }),
    }),
  // Students
  getStudents: (
    params?: {
      q?: string;
      is_active?: boolean;
      date_range?: string;
      date_from?: string;
      date_to?: string;
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.q) query.set('q', params.q);
    if (params?.is_active !== undefined) query.set('is_active', String(params.is_active));
    if (params?.date_range) query.set('date_range', params.date_range);
    if (params?.date_from) query.set('date_from', params.date_from);
    if (params?.date_to) query.set('date_to', params.date_to);
    if (params?.page !== undefined) query.set('page', String(params.page));
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    const qStr = query.toString();
    return request<PaginatedStudents>(`/students${qStr ? `?${qStr}` : ''}`, { signal });
  },
  getStudent: (id: number) => request<Student>(`/students/${id}`),
  createStudent: (github_username: string, display_name?: string) =>
    request<Student>('/students', {
      method: 'POST',
      body: JSON.stringify({ github_username, display_name }),
    }),
  updateStudent: (id: number, data: { display_name?: string; is_active?: boolean }) =>
    request<Student>(`/students/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteStudent: (id: number, hardDelete = true) =>
    request<{ message: string }>(`/students/${id}?hard_delete=${hardDelete}`, {
      method: 'DELETE',
    }),
  getStudentStatistics: (
    id: number,
    params?: {
      date_range?: string;
      date_from?: string;
      date_to?: string;
      filter_by?: string;
      tz?: string;
    } | string
  ) => {
    let query = new URLSearchParams();
    if (typeof params === 'string') {
      if (params) query.set('date_range', params);
    } else if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') query.set(k, String(v));
      });
    }
    const qStr = query.toString();
    return request<StudentStatistics>(`/students/${id}/statistics${qStr ? `?${qStr}` : ''}`);
  },

  // Scopes
  getScopes: () => request<TrackingScope[]>('/scopes'),
  createScope: (data: { scope_type: string; scope_value: string; display_name?: string }) =>
    request<TrackingScope>('/scopes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateScope: (id: number, data: { is_active?: boolean; display_name?: string }) =>
    request<TrackingScope>(`/scopes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteScope: (id: number) => request<{ message: string }>(`/scopes/${id}`, { method: 'DELETE' }),

  // Pull Requests
  getPullRequests: (params?: {
    student_id?: number;
    status?: string;
    organization?: string;
    repository?: string;
    date_from?: string;
    date_to?: string;
    date_range?: string;
    filter_by?: string;
    tz?: string;
    sort_by?: string;
    order?: string;
    page?: number;
    limit?: number;
  }) => {
    const query = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') query.set(k, String(v));
      });
    }
    return request<{
      items: PullRequest[];
      total: number;
      page: number;
      limit: number;
      total_pages: number;
    }>(`/pull-requests?${query.toString()}`);
  },

  // Sync
  syncStudent: (id: number, force_full = false) =>
    request<{ message: string; status: string; job_id: number }>(
      `/students/${id}/sync?force_full=${force_full}`,
      { method: 'POST' }
    ),
  syncAll: () =>
    request<{ message: string; status: string }>('/sync-all', { method: 'POST' }),
  getSyncLogs: (limit = 30) => request<SyncLog[]>(`/sync-logs?limit=${limit}`),
  getSyncJob: (id: number) =>
    request<{ id: number; student_id: number; status: string; detail?: string }>(`/sync-jobs/${id}`),
  getSyncStatus: () =>
    request<{
      is_syncing: boolean;
      active_students_syncing: number[];
      queue: { pending: number; running: number; failed: number };
      last_sync: any;
    }>('/sync-status'),

  // Leaderboards
  getClass: () => request<ClassList>('/class'),
  saveClassMember: (student: ClassEntry) =>
    request<{ saved: number }>('/class', { method: 'POST', body: JSON.stringify({ students: [student] }) }),
  removeClassMember: (id: number) => request<{ message: string }>(`/class/${id}`, { method: 'DELETE' }),

  // Opportunities
  getOpportunities: () => request<Opportunities>('/opportunities'),

  // Dashboard
  getBeginnerIssues: (language: IssueLanguage) =>
    request<BeginnerIssue[]>(`/issues?language=${encodeURIComponent(language)}`),
  getDashboardSummary: (date_range?: string, date_from?: string, date_to?: string) => {
    const query = new URLSearchParams();
    if (date_range) query.set('date_range', date_range);
    if (date_from) query.set('date_from', date_from);
    if (date_to) query.set('date_to', date_to);
    return request<DashboardCards>(`/dashboard/summary?compact=true&${query.toString()}`);
  },
  getLeaderboard: (limit = 10, sort_by = 'merged', date_range?: string) => {
    const query = new URLSearchParams({ limit: String(limit), sort_by });
    if (date_range) query.set('date_range', date_range);
    return request<LeaderboardEntry[]>(`/dashboard/leaderboard?${query.toString()}`);
  },
  getActivity: (days?: number, date_range?: string) => {
    const query = new URLSearchParams();
    if (days) query.set('days', String(days));
    if (date_range) query.set('date_range', date_range);
    return request<ActivityData>(`/dashboard/activity?compact=true&${query.toString()}`);
  },

  // Reports
  getCsvDownloadUrl: (params?: { student_id?: number; status?: string; date_from?: string; date_to?: string }) => {
    const query = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') query.set(k, String(v));
      });
    }
    return `${API_BASE}/reports/csv?${query.toString()}`;
  },
};
