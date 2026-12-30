'use client';

import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useSession } from '../services/useSession';
import { useSyncJobs } from '../services/useSyncJobs';
import { Header } from './Header';
import { Assistant } from './Assistant';
import { SignIn } from './SignIn';
import { HomePage } from '../views/HomePage';
import { OverviewPage } from '../views/OverviewPage';
import { StudentsPage } from '../views/StudentsPage';
import { StudentDetailPage } from '../views/StudentDetailPage';

export const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<string>('home');
  // A tab loads its data on the first visit and then stays mounted, so its filters survive.
  const [visited, setVisited] = useState<string[]>(['home']);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

  const sync = useSyncJobs();
  const session = useSession();
  const { access, isTeacher } = session;
  const profileId = isTeacher ? selectedStudentId : null;

  useEffect(() => {
    if (access !== 'signed-out') return;
    setSelectedStudentId(null);
    sync.stop();
  }, [access]);

  function openProfile(id: number) {
    setSelectedStudentId(id);
    window.scrollTo({ top: 0 });
  }

  function showTab(tab: string) {
    setVisited(tabs => tabs.includes(tab) ? tabs : [...tabs, tab]);
    setCurrentTab(tab);
  }

  function navigate(tab: string) {
    setSelectedStudentId(null);
    showTab(tab);
    window.scrollTo({ top: 0 });
  }

  async function signOut() {
    try {
      await api.signOut();
    } catch {
      sync.notify({ text: 'Could not sign you out. Check your connection and try again.', error: true });
    }
  }

  const showing = (tab: string) => !profileId && currentTab === tab;

  return (
    <div className="workspace min-h-screen flex flex-col">
      <Header currentTab={profileId ? 'students' : currentTab} onSelectTab={navigate}
        onSignOut={access === 'signed-in' ? signOut : undefined} />

      <main className="px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 flex-1 max-w-7xl w-full mx-auto">
        {sync.notice && (
          <div role={sync.notice.error ? 'alert' : 'status'}
            className={`mb-4 flex justify-between gap-3 rounded-xl px-4 py-3 text-sm ${sync.notice.error
              ? 'bg-red-50 text-red-800' : 'bg-[#eaf2ff] text-[#174da4]'}`}>
            {sync.notice.text}
            <button onClick={sync.dismiss} className="font-bold">Dismiss</button>
          </div>
        )}
        {profileId ? (
          <StudentDetailPage
            key={profileId}
            studentId={profileId}
            sync={sync}
            fromOverview={currentTab === 'overview'}
            onBack={() => navigate(currentTab)}
          />
        ) : null}

        <div className={showing('home') ? '' : 'hidden'}>
          <HomePage revision={sync.revision} active={showing('home')}
            onShowProgress={isTeacher ? () => navigate('overview') : undefined} />
        </div>

        {!isTeacher && !showing('home') && <SignIn session={session} />}

        {isTeacher && visited.includes('overview') && (
          <div className={showing('overview') ? '' : 'hidden'}>
            <OverviewPage
              revision={sync.revision}
              active={showing('overview')}
              onSelectStudent={openProfile}
              onNavigateTab={navigate}
            />
          </div>
        )}

        {isTeacher && visited.includes('students') && (
          <div className={showing('students') ? '' : 'hidden'}>
            <StudentsPage sync={sync} active={showing('students')} onSelectStudent={openProfile} />
          </div>
        )}
      </main>
      {isTeacher && (
        <Assistant studentId={profileId}
          onSelect={id => {
            showTab('students');
            openProfile(id);
          }} />
      )}
    </div>
  );
};
