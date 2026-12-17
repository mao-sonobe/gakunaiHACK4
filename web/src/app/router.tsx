import { createBrowserRouter, Navigate, useParams, type RouteObject } from "react-router-dom";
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
import { TryPage } from "../pages/try/TryPage";
import { SuggestionPage } from "../pages/suggestion/SuggestionPage";
import { UpdateLogFormPage } from "../pages/update-log-form/UpdateLogFormPage";
import { RegisterCompletePage } from "../pages/register-complete/RegisterCompletePage";
import { RegisterPage } from "../pages/register/RegisterPage";
import { FocusLayout } from "./FocusLayout";
import { Layout } from "./Layout";
import { RequireAuth } from "./RequireAuth";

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
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
      { path: "/register/complete", element: <RegisterCompletePage /> },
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
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
