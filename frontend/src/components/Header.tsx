import React from 'react';
import { LayoutDashboard, Users } from 'lucide-react';

interface HeaderProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ currentTab, onSelectTab }) => (
  <header className="topbar sticky top-0 z-40">
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-1 sm:gap-4">
      <button className="brand" aria-label="GitTrack home" onClick={() => onSelectTab('overview')}>
        <img src="/gittrack.svg" alt="" width="36" height="36" />
        <span className="hidden sm:inline">GitTrack</span>
      </button>
      <nav aria-label="Workspace" className="flex">
        {(['overview', 'students'] as const).map(tab => (
          <button key={tab} onClick={() => onSelectTab(tab)}
            aria-current={currentTab === tab ? 'page' : undefined}>
            {tab === 'overview' ? <LayoutDashboard size={16}/> : <Users size={16}/>}
            <span>{tab === 'overview' ? 'Overview' : 'Students'}</span>
          </button>
        ))}
      </nav>
    </div>
  </header>
);
