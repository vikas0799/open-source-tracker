import React, { useState } from 'react';
import { useSyncJobs } from './services/useSyncJobs';
import { Header } from './components/Header';
import { Assistant } from './components/Assistant';
import { OverviewPage } from './pages/OverviewPage';
import { StudentsPage } from './pages/StudentsPage';
import { StudentDetailPage } from './pages/StudentDetailPage';

export const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<string>('overview');
  const [studentsEverVisited, setStudentsEverVisited] = useState<boolean>(false);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

  const sync = useSyncJobs();

  function openProfile(id: number) {
    setSelectedStudentId(id);
    window.scrollTo({ top: 0 });
  }

  function navigate(tab: string) {
    setSelectedStudentId(null);
    if (tab === 'students') setStudentsEverVisited(true);
    setCurrentTab(tab);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="workspace min-h-screen flex flex-col">
      <Header currentTab={selectedStudentId ? 'students' : currentTab} onSelectTab={navigate} />

      <main className="px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 flex-1 max-w-7xl w-full mx-auto">
        {sync.notice && (
          <div role={sync.notice.error ? 'alert' : 'status'}
            className={`mb-4 flex justify-between gap-3 rounded-xl px-4 py-3 text-sm ${sync.notice.error
              ? 'bg-red-50 text-red-800' : 'bg-[#eaf4ed] text-[#1e613b]'}`}>
            {sync.notice.text}
            <button onClick={sync.dismiss} className="font-bold">Dismiss</button>
          </div>
        )}
        {selectedStudentId ? (
          <StudentDetailPage
            key={selectedStudentId}
            studentId={selectedStudentId}
            sync={sync}
            fromOverview={currentTab === 'overview'}
            onBack={() => navigate(currentTab)}
          />
        ) : null}

        <div className={!selectedStudentId && currentTab === 'overview' ? '' : 'hidden'}>
          <OverviewPage
            revision={sync.revision}
            active={!selectedStudentId && currentTab === 'overview'}
            onSelectStudent={openProfile}
            onNavigateTab={navigate}
          />
        </div>

        {studentsEverVisited && (
          <div className={!selectedStudentId && currentTab === 'students' ? '' : 'hidden'}>
            <StudentsPage sync={sync} active={!selectedStudentId && currentTab === 'students'} onSelectStudent={openProfile} />
          </div>
        )}
      </main>
      <Assistant studentId={selectedStudentId}
        onSelect={id => {
          setStudentsEverVisited(true);
          setCurrentTab('students');
          openProfile(id);
        }} />
    </div>
  );
};

export default App;
