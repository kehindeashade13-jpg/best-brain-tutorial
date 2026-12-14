import { useEffect, useState, useCallback } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type {
  Exam,
  Profile,
  StudentDashboardItem,
  StudentDashboardPayload,
} from './types/database';
import { AuthScreen } from './components/AuthScreen';
import { AdminLayout, type AdminTab } from './components/AdminLayout';
import { AdminExamsView } from './components/AdminExamsView';
import { AdminQuestionsView } from './components/AdminQuestionsView';
import { AdminSubmissionsView } from './components/AdminSubmissionsView';
import { StudentLayout, type StudentTab } from './components/StudentLayout';
import { StudentDashboard } from './components/StudentDashboard';
import { ExamRunner } from './components/ExamRunner';
import { AttemptReviewView } from './components/AttemptReviewView';
import { AlertCircle } from 'lucide-react';

type RouteState =
  | { view: 'admin'; tab: AdminTab }
  | { view: 'student'; tab: StudentTab }
  | { view: 'exam'; examId: string }
  | { view: 'review'; attemptId: string };

function parseHashRoute(role: 'admin' | 'student'): RouteState {
  const hash = window.location.hash.replace(/^#/, '');

  // Strict role-based routing: students can NEVER open admin pages
  if (role === 'student') {
    if (hash.startsWith('/exam/')) {
      const examId = hash.slice('/exam/'.length).trim();
      if (examId) return { view: 'exam', examId };
    }
    if (hash.startsWith('/review/')) {
      const attemptId = hash.slice('/review/'.length).trim();
      if (attemptId) return { view: 'review', attemptId };
    }
    if (hash === '/student/completed') {
      return { view: 'student', tab: 'completed' };
    }
    return { view: 'student', tab: 'available' };
  }

  // Admin routes
  if (hash === '/admin/questions') return { view: 'admin', tab: 'questions' };
  if (hash === '/admin/submissions') return { view: 'admin', tab: 'submissions' };
  return { view: 'admin', tab: 'exams' };
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [route, setRoute] = useState<RouteState>({ view: 'student', tab: 'available' });

  // Admin state
  const [adminExams, setAdminExams] = useState<Exam[]>([]);
  const [adminExamsLoading, setAdminExamsLoading] = useState(false);
  const [selectedAdminExamId, setSelectedAdminExamId] = useState<string | null>(null);

  // Student state
  const [studentItems, setStudentItems] = useState<StudentDashboardItem[]>([]);
  const [studentServerNow, setStudentServerNow] = useState<string | null>(null);
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentError, setStudentError] = useState<string | null>(null);
  const [examFullscreenUnavailable, setExamFullscreenUnavailable] = useState(false);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return;
    setProfileError(null);
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, matric_number, email, role, created_at')
      .eq('id', userId)
      .single();

    if (error || !data) {
      setProfileError(
        error?.message ??
          'Profile not found. Ensure supabase/schema.sql has been executed in your Supabase SQL Editor.'
      );
      setProfile(null);
      return;
    }

    const loadedProfile = data as Profile;
    setProfile(loadedProfile);
    const initialRoute = parseHashRoute(loadedProfile.role);
    setRoute(initialRoute);
  }, []);

  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        loadProfile(data.session.user.id).finally(() => {
          if (mounted) setAuthLoading(false);
        });
      } else {
        setAuthLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
        setAdminExams([]);
        setStudentItems([]);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  // Listen to browser hash changes and enforce role guard
  useEffect(() => {
    if (!profile) return;
    const onHashChange = () => {
      const next = parseHashRoute(profile.role);
      setRoute(next);
      // Enforce URL normalization if student tried navigating to #/admin/*
      if (profile.role === 'student' && window.location.hash.startsWith('#/admin')) {
        window.location.hash = '#/student/available';
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [profile]);

  const navigateHash = (hash: string) => {
    window.location.hash = hash;
  };

  const loadAdminExams = useCallback(async () => {
    if (!supabase || profile?.role !== 'admin') return;
    setAdminExamsLoading(true);
    try {
      const { data: examsData, error: examsErr } = await supabase
        .from('exams')
        .select('*')
        .order('created_at', { ascending: false });
      if (examsErr) throw examsErr;

      const { data: qCountsData } = await supabase.from('questions').select('exam_id');
      const countMap = new Map<string, number>();
      (qCountsData ?? []).forEach((row: { exam_id: string }) => {
        countMap.set(row.exam_id, (countMap.get(row.exam_id) ?? 0) + 1);
      });

      const merged: Exam[] = (examsData ?? []).map((e) => ({
        ...(e as Exam),
        question_count: countMap.get(e.id) ?? 0,
      }));
      setAdminExams(merged);
      if (merged.length > 0 && !selectedAdminExamId) {
        setSelectedAdminExamId(merged[0].id);
      }
    } finally {
      setAdminExamsLoading(false);
    }
  }, [profile?.role, selectedAdminExamId]);

  const loadStudentDashboard = useCallback(async () => {
    if (!supabase || profile?.role !== 'student') return;
    setStudentLoading(true);
    setStudentError(null);
    try {
      const { data, error } = await supabase.rpc('get_student_dashboard_data');
      if (error) throw error;
      const payload = data as StudentDashboardPayload;
      setStudentItems(payload.items ?? []);
      setStudentServerNow(payload.server_now ?? null);
    } catch (err: unknown) {
      setStudentError(err instanceof Error ? err.message : 'Failed to load student dashboard.');
    } finally {
      setStudentLoading(false);
    }
  }, [profile?.role]);

  useEffect(() => {
    if (profile?.role === 'admin') {
      loadAdminExams();
    } else if (profile?.role === 'student') {
      loadStudentDashboard();
    }
  }, [profile?.role, loadAdminExams, loadStudentDashboard]);

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    window.location.hash = '';
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="w-8 h-8 border-2 border-brand-navy border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session) {
    return (
      <AuthScreen
        onAuthSuccess={() => {
          if (supabase) {
            supabase.auth.getSession().then(({ data }) => {
              if (data.session?.user) {
                setSession(data.session);
                loadProfile(data.session.user.id);
              }
            });
          }
        }}
      />
    );
  }

  if (profileError || !profile) {
    return (
      <div className="min-h-screen bg-brand-navy flex items-center justify-center p-6">
        <div className="bg-white border border-brand-navy/20 rounded-xl p-6 max-w-md w-full space-y-4 shadow-lg">
          <div className="flex items-start gap-3 text-red-800">
            <AlertCircle className="w-5 h-5 mt-0.5 shrink-0 text-red-700" />
            <div>
              <h1 className="text-base font-bold text-brand-navy">Unable to load user profile</h1>
              <p className="mt-1 text-sm text-brand-navy/75">
                {profileError ?? 'Loading profile...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // Strict role-based routing
  if (profile.role === 'admin') {
    const activeTab: AdminTab = route.view === 'admin' ? route.tab : 'exams';
    return (
      <AdminLayout
        profile={profile}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setRoute({ view: 'admin', tab });
          navigateHash(`/admin/${tab}`);
        }}
        onSignOut={handleSignOut}
      >
        {activeTab === 'exams' && (
          <AdminExamsView
            exams={adminExams}
            loading={adminExamsLoading}
            onRefresh={loadAdminExams}
            onOpenQuestions={(examId) => {
              setSelectedAdminExamId(examId);
              setRoute({ view: 'admin', tab: 'questions' });
              navigateHash('/admin/questions');
            }}
            onOpenSubmissions={(examId) => {
              setSelectedAdminExamId(examId);
              setRoute({ view: 'admin', tab: 'submissions' });
              navigateHash('/admin/submissions');
            }}
          />
        )}

        {activeTab === 'questions' && (
          <AdminQuestionsView
            exams={adminExams}
            selectedExamId={selectedAdminExamId}
            onSelectExam={setSelectedAdminExamId}
            onQuestionsChanged={loadAdminExams}
          />
        )}

        {activeTab === 'submissions' && (
          <AdminSubmissionsView
            exams={adminExams}
            selectedExamId={selectedAdminExamId}
            onSelectExam={setSelectedAdminExamId}
            onRefreshExams={loadAdminExams}
          />
        )}
      </AdminLayout>
    );
  }

  // Student Role Views
  if (route.view === 'exam') {
    return (
      <ExamRunner
        examId={route.examId}
        initialFullscreenUnavailable={examFullscreenUnavailable}
        onExitToDashboard={() => {
          setExamFullscreenUnavailable(false);
          setRoute({ view: 'student', tab: 'completed' });
          navigateHash('/student/completed');
          loadStudentDashboard();
        }}
      />
    );
  }

  if (route.view === 'review') {
    return (
      <AttemptReviewView
        attemptId={route.attemptId}
        onBack={() => {
          setRoute({ view: 'student', tab: 'completed' });
          navigateHash('/student/completed');
        }}
      />
    );
  }

  const studentTab: StudentTab = route.view === 'student' ? route.tab : 'available';

  return (
    <StudentLayout
      profile={profile}
      activeTab={studentTab}
      onSelectTab={(tab) => {
        setRoute({ view: 'student', tab });
        navigateHash(`/student/${tab}`);
      }}
      onSignOut={handleSignOut}
    >
      <StudentDashboard
        profile={profile}
        activeTab={studentTab}
        items={studentItems}
        serverNow={studentServerNow}
        loading={studentLoading}
        error={studentError}
        onRefresh={loadStudentDashboard}
        onStartExam={(examId, fsUnavailable) => {
          setExamFullscreenUnavailable(Boolean(fsUnavailable));
          setRoute({ view: 'exam', examId });
          navigateHash(`/exam/${examId}`);
        }}
        onReviewAttempt={(attemptId) => {
          setRoute({ view: 'review', attemptId });
          navigateHash(`/review/${attemptId}`);
        }}
      />
    </StudentLayout>
  );
}
