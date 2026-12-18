import { AdminAlumniPage } from "../pages/admin/AdminAlumniPage";
import { VerifyCampusPage } from "../pages/verify/VerifyCampusPage";
import { createBrowserRouter, Navigate, useParams, type RouteObject } from "react-router-dom";
import { DeployGuidePage } from "../pages/guide/DeployGuidePage";
import { HomePage } from "../pages/home/HomePage";
import { InvitePage } from "../pages/invite/InvitePage";
import { TeamInvitePage } from "../pages/team-invite/TeamInvitePage";
import { SupportingPage } from "../pages/supporting/SupportingPage";
import { LoginPage } from "../pages/login/LoginPage";
import { ConnectPage } from "../pages/connect/ConnectPage";
import { DashboardPage } from "../pages/dashboard/DashboardPage";
import { MyPage } from "../pages/mypage/MyPage";
import { AccountPage } from "../pages/account/AccountPage";
import { EmailChangeConfirmPage } from "../pages/account/EmailChangeConfirmPage";
import { NotFoundPage } from "../pages/not-found/NotFoundPage";
import { NotificationsPage } from "../pages/notifications/NotificationsPage";
import { ProjectDetailPage } from "../pages/project-detail/ProjectDetailPage";
import { ProjectFormPage } from "../pages/project-form/ProjectFormPage";
import { ReviewFormPage } from "../pages/review-form/ReviewFormPage";
import { TryPage } from "../pages/try/TryPage";
import { SuggestionPage } from "../pages/suggestion/SuggestionPage";
import { UpdateLogFormPage } from "../pages/update-log-form/UpdateLogFormPage";
import { RegisterCompletePage } from "../pages/register-complete/RegisterCompletePage";
import { WelcomeAiPage } from "../pages/welcome-ai/WelcomeAiPage";
import { RegisterPage } from "../pages/register/RegisterPage";
import { FocusLayout } from "./FocusLayout";
import { AdminDashboardPage } from "../pages/admin/AdminDashboardPage";
import { AdminProjectsPage } from "../pages/admin/AdminProjectsPage";
import { AdminReportsPage } from "../pages/admin/AdminReportsPage";
import { AdminSettingsPage } from "../pages/admin/AdminSettingsPage";
import { AdminUsersPage } from "../pages/admin/AdminUsersPage";
import { ForgotPasswordPage } from "../pages/password/ForgotPasswordPage";
import { ResetPasswordPage } from "../pages/password/ResetPasswordPage";
import { Layout } from "./Layout";
import { RequireAdmin } from "./RequireAdmin";
import { RequireAuth } from "./RequireAuth";

function ToDashboard() {
  const { slug = "" } = useParams();
  return <Navigate to={`/projects/${slug}/dashboard`} replace />;
}

function ToTry() {
  const { slug = "" } = useParams();
  return <Navigate to={`/projects/${slug}/try`} replace />;
}

// 画面一覧は docs/05_screens.md の1章
export const routes: RouteObject[] = [
  // 作品を大きく出すため、ヘッダーのない画面にする
  {
    path: "/projects/:slug/try",
    element: (
      <RequireAuth>
        <TryPage />
      </RequireAuth>
    ),
  },
  {
    element: <FocusLayout />,
    children: [
      {
        path: "/reviews/:id/edit",
        element: (
          <RequireAuth>
            <ReviewFormPage />
          </RequireAuth>
        ),
      },
    ],
  },
  {
    element: <Layout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/guide/deploy", element: <DeployGuidePage /> },
      {
        path: "/supporting",
        element: (
          <RequireAuth>
            <SupportingPage />
          </RequireAuth>
        ),
      },
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
      { path: "/password/forgot", element: <ForgotPasswordPage /> },
      { path: "/password/reset", element: <ResetPasswordPage /> },
      { path: "/register/complete", element: <RegisterCompletePage /> },
      { path: "/invites/:token", element: <InvitePage /> },
      {
        path: "/welcome/ai",
        element: (
          <RequireAuth>
            <WelcomeAiPage />
          </RequireAuth>
        ),
      },
      {
        path: "/connect",
        element: (
          <RequireAuth>
            <ConnectPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/new",
        element: (
          <RequireAuth>
            <ProjectFormPage />
          </RequireAuth>
        ),
      },
      { path: "/projects/:slug", element: <ProjectDetailPage /> },
      {
        path: "/projects/:slug/edit",
        element: (
          <RequireAuth>
            <ProjectFormPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/:slug/dashboard",
        element: (
          <RequireAuth>
            <DashboardPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/:slug/invite",
        element: (
          <RequireAuth>
            <TeamInvitePage />
          </RequireAuth>
        ),
      },
      // ウィジェットの設定の画面はなくした。前のリンクはダッシュボードへ移す
      { path: "/projects/:slug/widget", element: <ToDashboard /> },
      // 前のフォームの入口。レビューは付箋だけになったので、使ってレビューする画面へ移す
      { path: "/projects/:slug/review", element: <ToTry /> },
      {
        path: "/projects/:slug/suggestions/:id",
        element: (
          <RequireAuth>
            <SuggestionPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/:slug/update-logs/new",
        element: (
          <RequireAuth>
            <UpdateLogFormPage />
          </RequireAuth>
        ),
      },
      {
        path: "/account",
        element: (
          <RequireAuth>
            <AccountPage />
          </RequireAuth>
        ),
      },
      {
        path: "/email-change/confirm",
        element: (
          <RequireAuth>
            <EmailChangeConfirmPage />
          </RequireAuth>
        ),
      },
      {
        path: "/mypage",
        element: (
          <RequireAuth>
            <MyPage />
          </RequireAuth>
        ),
      },
      {
        path: "/notifications",
        element: (
          <RequireAuth>
            <NotificationsPage />
          </RequireAuth>
        ),
      },
      {
        path: "/admin",
        element: (
          <RequireAdmin>
            <AdminDashboardPage />
          </RequireAdmin>
        ),
      },
      {
        path: "/admin/reports",
        element: (
          <RequireAdmin>
            <AdminReportsPage />
          </RequireAdmin>
        ),
      },
      {
        path: "/admin/alumni",
        element: (
          <RequireAdmin>
            <AdminAlumniPage />
          </RequireAdmin>
        ),
      },
      {
        path: "/verify/campus",
        element: (
          <RequireAuth>
            <VerifyCampusPage />
          </RequireAuth>
        ),
      },
      {
        path: "/admin/users",
        element: (
          <RequireAdmin>
            <AdminUsersPage />
          </RequireAdmin>
        ),
      },
      {
        path: "/admin/projects",
        element: (
          <RequireAdmin>
            <AdminProjectsPage />
          </RequireAdmin>
        ),
      },
      {
        path: "/admin/settings",
        element: (
          <RequireAdmin>
            <AdminSettingsPage />
          </RequireAdmin>
        ),
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
