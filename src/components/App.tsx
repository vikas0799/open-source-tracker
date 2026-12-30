'use client';

import { useEffect, useState } from 'react';
import { canEdit } from '../services/editing';
import { useClassList } from '../services/useClassList';
import { useSyncJobs } from '../services/useSyncJobs';
import { ContestsPage } from '../views/ContestsPage';
import { HackathonsPage } from '../views/HackathonsPage';
import { HomePage } from '../views/HomePage';
import { InternshipsPage } from '../views/InternshipsPage';
import { CodeforcesPage, CodingPage, LeetCodePage, PortfoliosPage } from '../views/LeaderboardPages';
import { OverviewPage } from '../views/OverviewPage';
import { pageAt, pathOf, titleOf } from '../views/pages';
import { ProgramsPage, ResearchPage } from '../views/ProgramPages';
import { ResourcesPage } from '../views/ResourcesPage';
import { StudentDetailPage } from '../views/StudentDetailPage';
import { StudentsPage } from '../views/StudentsPage';
import { Assistant } from './Assistant';
import { Header } from './Header';
import { PublishButton } from './PublishButton';

const LEADERBOARDS = ['coding', 'codeforces', 'leetcode', 'portfolios'];

export function App({ firstPage = 'home' }: { firstPage?: string }) {
  const [page, setPage] = useState(firstPage);
  // These load their data on the first visit and then stay mounted, so their filters survive.
  const [visited, setVisited] = useState([firstPage]);
  const [profileId, setProfileId] = useState<number | null>(null);

  const sync = useSyncJobs();
  const classList = useClassList(LEADERBOARDS.includes(page));

  function show(id: string) {
    setVisited(pages => pages.includes(id) ? pages : [...pages, id]);
    setPage(id);
    if (pageAt(window.location.pathname) !== id) window.history.pushState(null, '', pathOf(id));
  }

  // The browser's back and forward buttons.
  useEffect(() => {
    const follow = () => {
      setProfileId(null);
      show(pageAt(window.location.pathname));
    };
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);

  useEffect(() => { document.title = titleOf(page); }, [page]);

  function openProfile(id: number) {
    setProfileId(id);
    window.scrollTo({ top: 0 });
  }

  function navigate(id: string) {
    setProfileId(null);
    show(id);
    window.scrollTo({ top: 0 });
  }

  const showing = (id: string) => !profileId && page === id;

  return (
    <div className="workspace min-h-screen flex flex-col">
      <Header currentPage={profileId ? 'students' : page} onSelectPage={navigate}>
        {canEdit() && <PublishButton onNotice={sync.notify} />}
      </Header>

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
            <HomePage revision={sync.revision} active={showing('home')} onShowProgress={() => navigate('overview')} />
          </div>
        )}

        {visited.includes('overview') && (
          <div className={showing('overview') ? '' : 'hidden'}>
            <OverviewPage revision={sync.revision} active={showing('overview')} onSelectStudent={openProfile} onNavigateTab={navigate} />
          </div>
        )}
        {visited.includes('students') && (
          <div className={showing('students') ? '' : 'hidden'}>
            <StudentsPage sync={sync} active={showing('students')} onSelectStudent={openProfile} />
          </div>
        )}

        {showing('coding') && <CodingPage state={classList} />}
        {showing('codeforces') && <CodeforcesPage state={classList} />}
        {showing('leetcode') && <LeetCodePage state={classList} />}
        {showing('portfolios') && <PortfoliosPage state={classList} />}

        {showing('internships') && <InternshipsPage />}
        {showing('hackathons') && <HackathonsPage />}
        {showing('contests') && <ContestsPage />}
        {showing('programs') && <ProgramsPage />}
        {showing('research') && <ResearchPage />}
        {showing('resources') && <ResourcesPage />}
      </main>
      {/* It answers questions about pull requests. Elsewhere it only covers the lists. */}
      <div hidden={!['home', 'overview', 'students'].includes(page)}>
        <Assistant studentId={profileId}
          onSelect={id => {
            show('students');
            openProfile(id);
          }} />
      </div>
    </div>
  );
}
