import { createBrowserRouter, type RouteObject } from "react-router-dom";
import { DeployGuidePage } from "../pages/guide/DeployGuidePage";
import { HomePage } from "../pages/home/HomePage";
import { LoginPage } from "../pages/login/LoginPage";
import { ConnectPage } from "../pages/connect/ConnectPage";
import { DashboardPage } from "../pages/dashboard/DashboardPage";
import { WidgetSettingsPage } from "../pages/widget-settings/WidgetSettingsPage";
import { WidgetGuidePage } from "../pages/guide/WidgetGuidePage";
import { MyPage } from "../pages/mypage/MyPage";
import { NotFoundPage } from "../pages/not-found/NotFoundPage";
import { NotificationsPage } from "../pages/notifications/NotificationsPage";
import { ProjectDetailPage } from "../pages/project-detail/ProjectDetailPage";
import { ProjectFormPage } from "../pages/project-form/ProjectFormPage";
import { ReviewFormPage } from "../pages/review-form/ReviewFormPage";
import { ReviewStartPage } from "../pages/review-form/ReviewStartPage";
import { TryPage } from "../pages/try/TryPage";
import { SuggestionPage } from "../pages/suggestion/SuggestionPage";
import { UpdateLogFormPage } from "../pages/update-log-form/UpdateLogFormPage";
import { RegisterCompletePage } from "../pages/register-complete/RegisterCompletePage";
import { WelcomeAiConnectPage, WelcomeAiPage } from "../pages/welcome-ai/WelcomeAiPage";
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
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
      { path: "/password/forgot", element: <ForgotPasswordPage /> },
      { path: "/password/reset", element: <ResetPasswordPage /> },
      { path: "/register/complete", element: <RegisterCompletePage /> },
      {
        path: "/welcome/ai",
        element: (
          <RequireAuth>
            <WelcomeAiPage />
          </RequireAuth>
        ),
      },
      {
        path: "/welcome/ai/:id",
        element: (
          <RequireAuth>
            <WelcomeAiConnectPage />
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
        path: "/projects/:slug/widget",
        element: (
          <RequireAuth>
            <WidgetSettingsPage />
          </RequireAuth>
        ),
      },
      {
        path: "/projects/:slug/review",
        element: (
          <RequireAuth>
            <ReviewStartPage />
          </RequireAuth>
        ),
      },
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
      { path: "/guide/widget", element: <WidgetGuidePage /> },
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
