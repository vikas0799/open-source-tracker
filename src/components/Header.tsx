import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ChevronDown, LogOut, Menu, X } from 'lucide-react';
import { NAVIGATION, pathOf, type PageInfo } from '../views/pages';

interface HeaderProps {
  currentPage: string;
  onSelectPage: (id: string) => void;
  /** Absent when nobody is signed in. */
  onSignOut?: () => void;
}

export function Header({ currentPage, onSelectPage, onSignOut }: HeaderProps) {
  const [group, setGroup] = useState<string | null>(null);
  // Small screens show all entries in one panel.
  const [expanded, setExpanded] = useState(false);
  const header = useRef<HTMLElement>(null);

  function close() {
    setGroup(null);
    setExpanded(false);
  }

  useEffect(() => {
    if (!group && !expanded) return;
    const outside = (event: Event) => { if (!header.current?.contains(event.target as Node)) close(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [group, expanded]);

  function open(event: MouseEvent, id: string) {
    // Leave "open in a new tab" to the browser.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    close();
    onSelectPage(id);
  }

  const link = ({ id, label, about }: PageInfo) => (
    <a key={id} href={pathOf(id)} aria-current={currentPage === id ? 'page' : undefined} onClick={event => open(event, id)}>
      <span>{label}</span>
      {about && <small aria-hidden>{about}</small>}
    </a>
  );

  return (
    <header ref={header} className="topbar sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        <a className="brand" aria-label="CampusMerge home" href="/" onClick={event => open(event, 'home')}>
          <img src="/campusmerge.svg" alt="" width="36" height="36" />
          <span>CampusMerge</span>
        </a>
        <button className="nav-toggle" aria-expanded={expanded} aria-controls="navigation" onClick={() => setExpanded(!expanded)}>
          {expanded ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />} Menu
        </button>
        <nav id="navigation" aria-label="Main" className="nav" data-expanded={expanded}>
          {NAVIGATION.map(entry => {
            if (!('pages' in entry)) return link(entry);
            const { label, pages } = entry;
            return (
              <div key={label} className="nav-group" data-open={group === label}>
                <button aria-expanded={group === label} data-current={pages!.some(page => page.id === currentPage) || undefined}
                  onClick={() => setGroup(group === label ? null : label)}>
                  {label} <ChevronDown size={15} aria-hidden />
                </button>
                <div className="nav-menu">
                  <p aria-hidden>{label}</p>
                  {pages!.map(link)}
                </div>
              </div>
            );
          })}
          {onSignOut && (
            <button className="sign-out" onClick={() => { close(); onSignOut(); }}>
              <LogOut size={16} aria-hidden /> Sign out
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
