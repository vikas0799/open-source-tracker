'use client';

import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useClassList } from '../services/useClassList';
import { useSession } from '../services/useSession';
import { useSyncJobs } from '../services/useSyncJobs';
import { ContestsPage } from '../views/ContestsPage';
import { HackathonsPage } from '../views/HackathonsPage';
import { HomePage } from '../views/HomePage';
import { InternshipsPage } from '../views/InternshipsPage';
import { CodeforcesPage, LeetCodePage, PortfoliosPage } from '../views/LeaderboardPages';
import { MentorPage } from '../views/MentorPage';
import { OverviewPage } from '../views/OverviewPage';
import { pageAt, PAGES, pathOf, titleOf } from '../views/pages';
import { ProgramsPage, ResearchPage } from '../views/ProgramPages';
import { ResourcesPage } from '../views/ResourcesPage';
import { StudentDetailPage } from '../views/StudentDetailPage';
import { StudentsPage } from '../views/StudentsPage';
import { Assistant } from './Assistant';
import { Header } from './Header';
import { SignIn } from './SignIn';

const LEADERBOARDS = ['codeforces', 'leetcode', 'portfolios'];

export function App({ firstPage = 'home' }: { firstPage?: string }) {
  const [page, setPage] = useState(firstPage);
  // These load their data on the first visit and then stay mounted, so their filters survive.
  const [visited, setVisited] = useState([firstPage]);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

  const sync = useSyncJobs();
  const session = useSession();
  const { access, isTeacher } = session;
  const classList = useClassList(isTeacher && LEADERBOARDS.includes(page));
  const profileId = isTeacher ? selectedStudentId : null;

  useEffect(() => {
    if (access !== 'signed-out') return;
    setSelectedStudentId(null);
    sync.stop();
    classList.clear();
  }, [access]);

  function show(id: string) {
    setVisited(pages => pages.includes(id) ? pages : [...pages, id]);
    setPage(id);
    if (pageAt(window.location.pathname) !== id) window.history.pushState(null, '', pathOf(id));
  }

  // The browser's back and forward buttons.
  useEffect(() => {
    const follow = () => {
      setSelectedStudentId(null);
      show(pageAt(window.location.pathname));
    };
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);

  useEffect(() => { document.title = titleOf(page); }, [page]);

  function openProfile(id: number) {
    setSelectedStudentId(id);
    window.scrollTo({ top: 0 });
  }

  function navigate(id: string) {
    setSelectedStudentId(null);
    show(id);
    window.scrollTo({ top: 0 });
  }

  async function signOut() {
    try {
      await api.signOut();
    } catch {
      sync.notify({ text: 'Could not sign you out. Check your connection and try again.', error: true });
    }
  }

  const showing = (id: string) => !profileId && page === id;
  const locked = !isTeacher && PAGES.some(({ id, teacher }) => id === page && teacher);

  return (
    <div className="workspace min-h-screen flex flex-col">
      <Header currentPage={profileId ? 'students' : page} onSelectPage={navigate}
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
          <StudentDetailPage key={profileId} studentId={profileId} sync={sync} fromOverview={page === 'overview'}
            onBack={() => navigate(page)} />
        ) : null}

        {visited.includes('home') && (
          <div className={showing('home') ? '' : 'hidden'}>
            <HomePage revision={sync.revision} active={showing('home')} onOpenMentor={() => navigate('mentor')}
              onShowProgress={isTeacher ? () => navigate('overview') : undefined} />
          </div>
        )}

        {locked && <SignIn session={session} />}

        {isTeacher && visited.includes('overview') && (
          <div className={showing('overview') ? '' : 'hidden'}>
            <OverviewPage revision={sync.revision} active={showing('overview')} onSelectStudent={openProfile} onNavigateTab={navigate} />
          </div>
        )}
        {isTeacher && visited.includes('students') && (
          <div className={showing('students') ? '' : 'hidden'}>
            <StudentsPage sync={sync} active={showing('students')} onSelectStudent={openProfile} />
          </div>
        )}

        {isTeacher && showing('codeforces') && <CodeforcesPage state={classList} />}
        {isTeacher && showing('leetcode') && <LeetCodePage state={classList} />}
        {isTeacher && showing('portfolios') && <PortfoliosPage state={classList} />}

        {showing('internships') && <InternshipsPage />}
        {showing('hackathons') && <HackathonsPage />}
        {showing('contests') && <ContestsPage />}
        {showing('programs') && <ProgramsPage />}
        {showing('research') && <ResearchPage />}
        {showing('resources') && <ResourcesPage />}
        {showing('mentor') && <MentorPage />}
      </main>
      {isTeacher && (
        // It answers questions about pull requests. Elsewhere it only covers the lists.
        <div hidden={!['home', 'overview', 'students'].includes(page)}>
          <Assistant studentId={profileId}
            onSelect={id => {
              show('students');
              openProfile(id);
            }} />
        </div>
      )}
    </div>
  );
}
