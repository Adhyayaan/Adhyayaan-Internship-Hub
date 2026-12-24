import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Redirect, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { Shell } from '@/components/app/shell';
import Dashboard from '@/pages/dashboard';
import Explore from '@/pages/explore';
import CoursePage from '@/pages/course';
import MyLearning from '@/pages/my-learning';
import Projects from '@/pages/projects';
import Logbook from '@/pages/logbook';
import Practice from '@/pages/practice';
import AiStudio from '@/pages/ai';
import LivePractice from '@/pages/ai-live';
import Profile from '@/pages/profile';
import StudyPage from '@/pages/study';
import ReelsPage from '@/pages/reels';
import GamesPage from '@/pages/games';
import StroopPage from '@/pages/games-stroop';
import MemoryMatrixPage from '@/pages/games-memory-matrix';
import MathSprintPage from '@/pages/games-math-sprint';
import ChessPage from '@/pages/games-chess';
import SudokuPage from '@/pages/games-sudoku';
import NBackPage from '@/pages/games-nback';
import { AuthSplash, CompleteProfile, ForgotPassword, Login, Register, ResetPassword, Welcome } from '@/pages/auth';
import { assessmentHref, authHref, useAuth } from '@/lib/app';
import { useHere } from '@/lib/use-here';
import { LearningReportPage } from '@/pages/assessment';
import Onboarding, { ProfileTestPage } from '@/pages/onboarding';
import LearningProfilePage from '@/pages/learning-profile';
import { AdminDirectoryPage, AdminLearnerPage, AdminLearningReportPage } from '@/pages/admin';
import { AdminGuidesPanel } from '@/pages/admin-guides';
import { GuideDashboardPage, GuideLearningReportPage } from '@/pages/guide';
import GuideLogbookPage from '@/pages/guide-logbook';
import GuideStudentsPage from '@/pages/guide-students';
import GuideProjectsPage from '@/pages/guide-projects';
import GuideCurriculumPage from '@/pages/guide-curriculum';
import SuperadminPage from '@/pages/superadmin';
import SuperadminJobHuntPage from '@/pages/superadmin-jobhunt';
import SuperadminJobHuntSourcesPage from '@/pages/superadmin-jobhunt-sources';
import SuperadminStudentsPage from '@/pages/superadmin-students';
import SuperadminGuidesPage from '@/pages/superadmin-guides';
import SuperadminReelsPage from '@/pages/superadmin-reels';
import { SuperadminAiUsagePage, SuperadminAiUsagePersonPage } from '@/pages/superadmin-ai-usage';
import { SuperadminCoursePage, SuperadminCoursesPage } from '@/pages/superadmin-courses';
import ChangePasswordPage from '@/pages/change-password';
import { MentorshipListPage } from '@/pages/mentorship';
import MentorshipThreadPage from '@/pages/mentorship';
import { GuideSupportPage, SupportGroupsPage } from '@/pages/support-groups';
import { JobHuntApplications, JobHuntExamDetail, JobHuntExams, JobHuntHome, JobHuntJobDetail, JobHuntJobs, JobHuntSaved } from '@/pages/jobhunt';
import { JobHuntProfile } from '@/pages/jobhunt-profile';
import { JobHuntSyllabus } from '@/pages/jobhunt-syllabus';
import NotificationsPage from '@/pages/notifications';
import { CalendarConnectNotice } from '@/components/app/calendar-connect-notice';
import { useChatAccount } from '@/lib/secure-chat';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

function Router() {
  const [loc] = useLocation();
  const here = useHere();
  const { user, isLoading } = useAuth();
  // A reset link must open even for a signed-in account, or its token would be lost in a redirect.
  const recovering = loc === '/reset-password' || loc === '/forgot-password';
  if (!isLoading && user?.mustChangePassword && loc !== '/change-password' && !recovering) return <Redirect to="/change-password" replace />;
  // Students who signed up with Google say what they are doing now before anything else. Older accounts with a college and discipline are not asked again.
  const needsProfile = !!user && !user.isGuide && !user.isAdmin && !user.isSuperadmin && !user.mustChangePassword && !user.lifeStage && (!user.college.trim() || !user.discipline.trim());
  if (!isLoading && needsProfile && loc !== '/complete-profile' && !recovering) return <Redirect to={`/complete-profile?next=${encodeURIComponent(here)}`} replace />;
  if (loc === '/complete-profile') return <RoutedErrorBoundary><CompleteProfile /></RoutedErrorBoundary>;
  if (loc === '/login' || loc === '/register' || loc === '/forgot-password' || loc === '/reset-password') {
    return (
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/login" component={Login} />
          <Route path="/register" component={Register} />
          <Route path="/forgot-password" component={ForgotPassword} />
          <Route path="/reset-password" component={ResetPassword} />
        </Switch>
      </RoutedErrorBoundary>
    );
  }
  // The old assessment links now open the learning profile onboarding.
  if (loc === '/assessment' || loc === '/assessment/guide') return <Redirect to={assessmentHref(new URLSearchParams(window.location.search).get('next'))} replace />;
  // Full-screen learning profile test: no app shell, so students can focus.
  if (loc === '/onboarding' || loc === '/learning-profile/test/1' || loc === '/learning-profile/test/2') {
    if (isLoading) return <AuthSplash />;
    if (!user) return <Redirect to={authHref('login', here)} replace />;
    if (user.isGuide) return <Redirect to="/guide" replace />;
    if (user.isSuperadmin) return <Redirect to="/superadmin" replace />;
    if (user.isAdmin) return <Redirect to="/admin" replace />;
    return (
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/onboarding" component={Onboarding} />
          <Route path="/learning-profile/test/1">{() => <ProfileTestPage sitting={1} />}</Route>
          <Route path="/learning-profile/test/2">{() => <ProfileTestPage sitting={2} />}</Route>
        </Switch>
      </RoutedErrorBoundary>
    );
  }
  if (isLoading) return <AuthSplash />;
  if (loc === '/notifications' && !user) return <Redirect to={authHref('login', loc)} replace />;
  if (loc.startsWith('/jobhunt') && !user) return <Redirect to={authHref('login', loc)} replace />;
  if (loc === '/change-password') return <RoutedErrorBoundary><ChangePasswordPage /></RoutedErrorBoundary>;
  if (user?.isSuperadmin && !loc.startsWith('/superadmin') && !loc.startsWith('/admin') && loc !== '/profile' && loc !== '/notifications') return <Redirect to="/superadmin" replace />;
  if (user?.isGuide && !user.isSuperadmin && !loc.startsWith('/guide') && !loc.startsWith('/mentorship') && !loc.startsWith('/support-groups') && loc !== '/profile' && loc !== '/notifications') return <Redirect to="/guide" replace />;
  if (user?.isAdmin && !user.isSuperadmin && !loc.startsWith('/admin') && loc !== '/profile' && loc !== '/notifications') return <Redirect to="/admin" replace />;
  if (user && !user.isGuide && !user.isAdmin && !user.isSuperadmin && user.assessmentRequired && !user.assessmentCompletedAt) {
    return <Redirect to={assessmentHref(here)} replace />;
  }
  if (loc === '/') {
    if (!user) return <RoutedErrorBoundary><Welcome /></RoutedErrorBoundary>;
  }
  return (
    <Shell>
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/explore" component={Explore} />
          <Route path="/courses/:id" component={CoursePage} />
          <Route path="/reels" component={ReelsPage} />
          <Route path="/games/chess" component={ChessPage} />
          <Route path="/games/sudoku" component={SudokuPage} />
          <Route path="/games/n-back" component={NBackPage} />
          <Route path="/games/stroop" component={StroopPage} />
          <Route path="/games/memory-matrix" component={MemoryMatrixPage} />
          <Route path="/games/math-sprint" component={MathSprintPage} />
          <Route path="/games" component={GamesPage} />
          <Route path="/study/:courseId/:lessonId" component={StudyPage} />
          <Route path="/study/:courseId" component={StudyPage} />
          <Route path="/my-learning" component={MyLearning} />
          <Route path="/jobhunt/onboarding" component={() => <JobHuntProfile onboarding />} />
          <Route path="/jobhunt/profile" component={() => <JobHuntProfile />} />
          <Route path="/jobhunt/jobs/:id" component={JobHuntJobDetail} />
          <Route path="/jobhunt/jobs" component={() => <JobHuntJobs />} />
          <Route path="/jobhunt/recommended" component={() => <JobHuntJobs recommended />} />
          <Route path="/jobhunt/saved" component={JobHuntSaved} />
          <Route path="/jobhunt/applications" component={JobHuntApplications} />
          <Route path="/jobhunt/syllabus" component={JobHuntSyllabus} />
          <Route path="/jobhunt/exams/:id" component={JobHuntExamDetail} />
          <Route path="/jobhunt/exams" component={JobHuntExams} />
          <Route path="/jobhunt" component={JobHuntHome} />
          <Route path="/mentorship" component={MentorshipListPage} />
          <Route path="/mentorship/:enrollmentId" component={MentorshipThreadPage} />
          <Route path="/guide/support" component={GuideSupportPage} />
          <Route path="/guide/students/:learnerId" component={GuideStudentsPage} />
          <Route path="/guide/students" component={GuideStudentsPage} />
          <Route path="/guide/logbook" component={GuideLogbookPage} />
          <Route path="/guide/projects" component={GuideProjectsPage} />
          <Route path="/guide/curriculum/:courseId/read/:lessonId" component={GuideCurriculumPage} />
          <Route path="/guide/curriculum/:courseId/read" component={GuideCurriculumPage} />
          <Route path="/guide/curriculum/:courseId/edit" component={GuideCurriculumPage} />
          <Route path="/guide/curriculum/:courseId" component={GuideCurriculumPage} />
          <Route path="/guide/curriculum" component={GuideCurriculumPage} />
          <Route path="/support-groups" component={SupportGroupsPage} />
          <Route path="/support-groups/:groupId/info" component={SupportGroupsPage} />
          <Route path="/support-groups/:groupId" component={SupportGroupsPage} />
          <Route path="/projects" component={Projects} />
          <Route path="/logbook" component={Logbook} />
          <Route path="/practice" component={Practice} />
          <Route path="/ai/live" component={LivePractice} />
          <Route path="/ai" component={AiStudio} />
          <Route path="/profile/reports/:id" component={LearningReportPage} />
          <Route path="/learning-profile" component={LearningProfilePage} />
          <Route path="/profile" component={Profile} />
          <Route path="/notifications" component={NotificationsPage} />
          <Route path="/guide/learners/:learnerId/reports/:reportId" component={GuideLearningReportPage} />
          <Route path="/guide" component={GuideDashboardPage} />
          <Route path="/admin/learners/:id/reports/:reportId" component={AdminLearningReportPage} />
          <Route path="/admin/learners/:id" component={AdminLearnerPage} />
          <Route path="/admin" component={AdminDirectoryPage} />
          <Route path="/superadmin/courses/:courseId/:lessonId" component={SuperadminCoursePage} />
          <Route path="/superadmin/courses/:courseId" component={SuperadminCoursePage} />
          <Route path="/superadmin/courses" component={SuperadminCoursesPage} />
          <Route path="/superadmin/enrollments" component={SuperadminStudentsPage} />
          <Route path="/superadmin/guides" component={SuperadminGuidesPage} />
          <Route path="/superadmin/jobhunt/sources" component={SuperadminJobHuntSourcesPage} />
          <Route path="/superadmin/reels" component={SuperadminReelsPage} />
          <Route path="/superadmin/ai-usage/:userId" component={SuperadminAiUsagePersonPage} />
          <Route path="/superadmin/ai-usage" component={SuperadminAiUsagePage} />
          <Route path="/superadmin/jobhunt" component={SuperadminJobHuntPage} />
          <Route path="/superadmin" component={SuperadminPage} />
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
    </Shell>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function ChatAccountSetup() {
  const { user } = useAuth();
  useChatAccount(user && !user.isAdmin && !user.isSuperadmin && !user.mustChangePassword ? user.id : undefined);
  return null;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ChatAccountSetup />
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
        <CalendarConnectNotice />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
