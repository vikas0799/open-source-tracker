import { useMemo, useState, type ReactNode } from 'react';
import { Download, Pencil, Search } from 'lucide-react';
import { canEdit } from '../services/editing';
import type { ClassState } from '../services/useClassList';
import type { ClassMember } from '../types/class';
import './class-table.css';

const time = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const YEARS = ['1st', '2nd', '3rd', '4th'];

/** A new academic year starts in July. */
export function yearOf(batch: number, today = new Date()) {
  const year = YEARS[today.getFullYear() - batch - (today.getMonth() < 6 ? 1 : 0)];
  return year ? `${year} year` : `${batch} batch`;
}

export interface Column {
  id: string;
  label: string;
  /** Used for sorting and in the download. Empty values always come last. */
  value: (student: ClassMember) => number | string | null;
  show?: (student: ClassMember) => ReactNode;
  /** Direction of the first click. */
  order?: 'asc' | 'desc';
  /** Left out on phones. */
  wide?: boolean;
  /** Words line up on the left, numbers on the right. */
  text?: boolean;
  /** How many questions the site has, shown below the label. */
  outOf?: number;
  /** Colors the numbers by difficulty. */
  tone?: Tone;
}

type Tone = 'easy' | 'medium' | 'hard';

export interface Total {
  label: string;
  value: number | string;
  note?: string;
  tone?: Tone;
}

/** Phones show the college below the name instead. */
const COLLEGE: Column = { id: 'college', label: 'College', order: 'asc', wide: true, text: true, value: student => student.campus };

interface Props {
  title: string;
  about: string;
  state: ClassState;
  columns: Column[];
  /** Highest first, with later numbers breaking ties. Null leaves a student without a place. */
  rank?: (student: ClassMember) => number[] | null;
  /** Whether the first results of a student are still being read. */
  pending?: (student: ClassMember) => boolean;
  /** Shown under the name. */
  profile?: (student: ClassMember) => ReactNode;
  totals: (students: ClassMember[]) => Total[];
  sortedBy: string;
  action?: ReactNode;
  onEdit?: (student: ClassMember) => void;
}

const compareRanks = (a: number[] | null, b: number[] | null) => {
  if (!a || !b) return Number(!a) - Number(!b);
  const index = a.findIndex((value, i) => value !== b[i]);
  return index < 0 ? 0 : b[index] - a[index];
};

const styles = ({ wide, text }: Pick<Column, 'wide' | 'text'>) => [wide && 'wide', text && 'text'].filter(Boolean).join(' ') || undefined;

function compareValues(a: number | string | null, b: number | string | null, order: 'asc' | 'desc') {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  const difference = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
  return order === 'asc' ? difference : -difference;
}

/** Spreadsheets run cells that start like a formula, so those become text. */
const cell = (value: unknown) => {
  const text = String(value ?? '');
  return `"${(typeof value === 'string' && /^[=+\-@]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};

function download(name: string, rows: unknown[][]) {
  // The mark at the start makes Excel read names in any script correctly.
  const url = URL.createObjectURL(new Blob([`\ufeff${rows.map(row => row.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

export function ClassTable({ title, about, state, columns: results, rank, pending, profile, totals, sortedBy, action, onEdit }: Props) {
  const { list, error, batches, batch, campus } = state;
  const [query, setQuery] = useState('');
  const columns = useMemo(() => [COLLEGE, ...results], [results]);
  const first = columns.find(column => column.id === sortedBy)!;
  const [sort, setSort] = useState({ id: sortedBy, order: first.order ?? 'desc' });

  const inBatch = useMemo(() => (list?.students ?? []).filter(student => batch === 'all' || student.batch === batch), [list, batch]);
  const campuses = [...new Set(inBatch.flatMap(student => student.campus ?? []))].sort();
  const chosenCampus = campuses.includes(campus) ? campus : '';
  const group = useMemo(() => inBatch.filter(student => !chosenCampus || student.campus === chosenCampus), [inBatch, chosenCampus]);

  const waiting = pending ? group.filter(pending).length : 0;

  // Places depend on the batch and college shown, not on the search or the sorting.
  const places = useMemo(() => {
    const found = new Map<number, number>();
    if (!rank) return found;
    const ordered = group.map(student => ({ id: student.id, rank: rank(student) })).filter(entry => entry.rank)
      .sort((a, b) => compareRanks(a.rank, b.rank));
    ordered.forEach((entry, i) => {
      const previous = ordered[i - 1];
      found.set(entry.id, previous && !compareRanks(previous.rank, entry.rank) ? found.get(previous.id)! : i + 1);
    });
    return found;
  }, [group, rank]);

  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    const column = columns.find(entry => entry.id === sort.id);
    const value = (student: ClassMember) => column ? column.value(student) : student.name;
    return group
      .filter(student => !text || [student.name, student.uid, student.codeforces, student.leetcode, student.github]
        .some(part => part?.toLowerCase().includes(text)))
      .sort((a, b) => compareValues(value(a), value(b), sort.order)
        || (places.get(a.id) ?? Infinity) - (places.get(b.id) ?? Infinity) || a.name.localeCompare(b.name));
  }, [group, query, sort, columns, places]);

  const heading = ({ id, label, order = 'desc', outOf, ...column }: Omit<Column, 'value' | 'show'>) => (
    <th key={id} scope="col" className={styles(column)} aria-sort={sort.id === id ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => setSort({ id, order: sort.id !== id ? order : sort.order === 'asc' ? 'desc' : 'asc' })}>
        {label}<span aria-hidden>{sort.id !== id ? '↕' : sort.order === 'asc' ? '↑' : '↓'}</span>
      </button>
      {outOf && <small>of {outOf.toLocaleString('en-US')}</small>}
    </th>
  );

  function save() {
    download(`${title.toLowerCase()}-${batch}.csv`, [
      [...(rank ? ['Rank'] : []), ...(canEdit() ? ['UID'] : []), 'Name', 'Batch', ...columns.map(column => column.label)],
      ...rows.map(student => [...(rank ? [places.get(student.id)] : []), ...(canEdit() ? [student.uid] : []), student.name, student.batch,
        ...columns.map(column => column.value(student))]),
    ]);
  }

  return (
    <div className="class-page">
      <div className="class-head">
        <div>
          <h1 className="directory-title">{title}</h1>
          <p>{about}{waiting > 0 ? ` Reading profiles, ${waiting} left.` : rank && list?.updated_at && ` Updated ${time.format(new Date(list.updated_at))}.`}</p>
        </div>
        {action}
      </div>

      {!list ? (
        error ? <p role="alert" className="class-note">{error} <button onClick={state.reload}>Try again</button></p>
          : <p role="status" className="class-note">Loading the class…</p>
      ) : !list.students.length ? (
        <p className="class-note">There are no students yet.{canEdit() && ' Import your class list as described in the README, or add students on the Portfolios page.'}</p>
      ) : (
        <>
          {error && <p role="alert" className="class-stale">Could not refresh. These are the last results. <button onClick={state.reload}>Try again</button></p>}
          <div className="class-tools">
            <div className="class-batches" role="group" aria-label="Year">
              {batches.map(value => (
                <button key={value} aria-pressed={batch === value} onClick={() => state.setBatch(value)}>
                  {yearOf(value)} <small>{value} batch</small>
                </button>
              ))}
              {batches.length > 1 && <button aria-pressed={batch === 'all'} onClick={() => state.setBatch('all')}>All</button>}
            </div>
            <select aria-label="College" value={chosenCampus} onChange={event => state.setCampus(event.target.value)}>
              <option value="">All colleges</option>
              {campuses.map(name => <option key={name}>{name}</option>)}
            </select>
            <label className="class-search">
              <Search aria-hidden />
              <input type="search" aria-label="Search" placeholder={canEdit() ? 'Name, UID or username' : 'Name or username'} value={query} onChange={event => setQuery(event.target.value)} />
            </label>
            <button className="class-download" onClick={save} disabled={!rows.length}><Download aria-hidden /> Download</button>
          </div>

          <dl className="class-totals">
            {totals(group).map(({ label, value, note, tone }) => (
              <div key={label} data-tone={tone}>
                <dt>{label}</dt>
                <dd>{typeof value === 'number' ? value.toLocaleString('en-US') : value}</dd>
                {note && <dd><small>{note}</small></dd>}
              </div>
            ))}
          </dl>

          <div className="class-list">
            <table>
              <thead>
                <tr>
                  {rank && <th scope="col" className="rank">Rank</th>}
                  {heading({ id: 'name', label: 'Student', order: 'asc' })}
                  {columns.map(heading)}
                  {onEdit && <th scope="col"><span className="sr-only">Edit</span></th>}
                </tr>
              </thead>
              <tbody>
                {rows.map(student => {
                  const place = places.get(student.id);
                  return (
                    <tr key={student.id}>
                      {rank && <td><span className="place" data-place={place && place <= 3 ? place : undefined}>{place ?? '-'}</span></td>}
                      <th scope="row">
                        {student.name}
                        <small>
                          {profile?.(student)}
                          {student.campus && <span className="narrow">{student.campus}</span>}
                          {batch === 'all' && <span>{yearOf(student.batch)}</span>}
                        </small>
                      </th>
                      {columns.map(column => (
                        <td key={column.id} className={styles(column)} data-tone={column.tone}>
                          {column.show ? column.show(student) : column.value(student)?.toLocaleString('en-US') ?? '-'}
                        </td>
                      ))}
                      {onEdit && (
                        <td><button className="class-edit" aria-label={`Edit ${student.name}`} onClick={() => onEdit(student)}><Pencil aria-hidden /></button></td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <p className="class-note">No student matches “{query}”.</p>}
          </div>
        </>
      )}
    </div>
  );
}
