import React from 'react';
import { House, LayoutDashboard, LogOut, Users } from 'lucide-react';

interface HeaderProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  /** Absent when nobody is signed in. */
  onSignOut?: () => void;
}

const TABS = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'students', label: 'Students', icon: Users },
];

export const Header: React.FC<HeaderProps> = ({ currentTab, onSelectTab, onSignOut }) => (
  <header className="topbar sticky top-0 z-40">
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-1 sm:gap-4">
      <button className="brand" aria-label="GitTrack home" onClick={() => onSelectTab('home')}>
        <img src="/gittrack.svg" alt="" width="36" height="36" />
        <span className="hidden sm:inline">GitTrack</span>
      </button>
      <nav aria-label="Workspace" className="flex">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => onSelectTab(id)} aria-current={currentTab === id ? 'page' : undefined}>
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {onSignOut && (
        <button className="sign-out" onClick={onSignOut}>
          <LogOut size={16} aria-hidden />
          <span className="max-sm:sr-only">Sign out</span>
        </button>
      )}
    </div>
  </header>
);
