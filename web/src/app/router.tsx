import { createBrowserRouter, type RouteObject } from "react-router-dom";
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
import { SuggestionPage } from "../pages/suggestion/SuggestionPage";
import { UpdateLogFormPage } from "../pages/update-log-form/UpdateLogFormPage";
import { RegisterCompletePage } from "../pages/register-complete/RegisterCompletePage";
import { RegisterPage } from "../pages/register/RegisterPage";
import { PreviewReviewPage } from "../pages/review-preview/PreviewReviewPage";
import { Layout } from "./Layout";
import { RequireAuth } from "./RequireAuth";

// 画面一覧は docs/05_screens.md の1章
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { path: "/", element: <HomePage /> },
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
      {
        path: "/projects/:slug/review",
        element: (
          <RequireAuth>
            <ReviewStartPage />
          </RequireAuth>
        ),
      },
      {
        path: "/reviews/:id/edit",
        element: (
          <RequireAuth>
            <ReviewFormPage />
          </RequireAuth>
        ),
      },
      {
        path: "/reviews/:id/preview",
        element: (
          <RequireAuth>
            <PreviewReviewPage />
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
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
