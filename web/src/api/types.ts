// APIの型。名前は docs/04_api.md とそろえる

export type Role = "member" | "admin";
export type Affiliation = "campus" | "alumni" | "pending";

export interface User {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  affiliation: Affiliation;
  grade: number | null;
  email_verified: boolean;
  /** 自分でパスワードを決めたか。GoogleやGitHubだけで登録した人はfalse（S-22） */
  password_set: boolean;
  /** プロフィール画像。なければnullで、頭文字の丸を出す */
  avatar_url: string | null;
  /** 届いたレビューが多い人（アイコンを青く光らせる） */
  popular?: boolean;
}

/** OB・OGの申請（GET・POST /me/alumni-application、GET /admin/alumni-applications） */
export interface AlumniApplication {
  id: string;
  name: string;
  graduation_year: number;
  status: "pending" | "approved" | "rejected";
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  user?: { id: string; display_name: string; email: string };
}

/** GET /auth/me、POST /auth/login、POST /auth/register の data */
export interface AuthPayload {
  user: User | null;
  csrf_token: string;
}

export interface Tag {
  id: string;
  slug: string;
  name: string;
  category?: string;
}

export type OriginType = "hackathon" | "personal" | "class" | "other";

export interface ProjectMember {
  id: string;
  display_name: string;
  affiliation?: Affiliation;
  popular?: boolean;
}

/** GET /projects の1件分 */
export interface ProjectSummary {
  id: string;
  slug: string;
  title: string;
  summary: string;
  deploy_url: string;
  thumbnail_url: string | null;
  tags: { slug: string; name: string }[];
  origin: { type: OriginType; label: string | null };
  review_count: number;
  last_activity_at: string | null;
  widget_connected: boolean;
  members: ProjectMember[];
  /** おすすめの理由（GET /projects の一覧だけ） */
  reason?: ProjectReason;
}

/** no_reviews：レビューがまだない、improving：レビューをもとに直している */
export type ProjectReason = "no_reviews" | "improving" | null;

/** GET /users の1件（作品一覧の検索で出すアカウント） */
export interface AccountHit {
  id: string;
  display_name: string;
  project_count: number;
}

/** GET /projects/{slug}。widget_key と origins はメンバーにだけ返る */
export interface ProjectDetail extends ProjectSummary {
  description: string | null;
  repo_url: string | null;
  visibility: "public" | "private";
  my_role: "owner" | "member" | null;
  widget_key?: string;
  origins?: string[];
  /** サムネイルをどこから取ったか（メンバーにだけ返る）。null はまだないか、見つからなかった */
  thumbnail_source?: ThumbnailSource | null;
}

/** upload：作者が選んだ画像、og：作品のページの画像、github：GitHubのSocial preview、readme：READMEの最初の画像 */
export type ThumbnailSource = "upload" | "og" | "github" | "readme";

/** POST /projects/{slug}/thumbnail などの返り値 */
export interface ThumbnailState {
  thumbnail_url: string | null;
  source: ThumbnailSource | null;
}

export type ProjectSort = "new" | "needs_review" | "recently_updated" | "recommended";

/** POST /projects、PATCH /projects/{slug} の本文 */
export interface ProjectInput {
  title: string;
  summary: string;
  description: string;
  deploy_url: string;
  repo_url: string;
  tag_ids: string[];
  origin_type: OriginType;
  origin_label: string;
  visibility: "public" | "private";
}

// レビュー（docs/04_api.md の GET /projects/{slug}/reviews、docs/03_database.md の3.7）

export type ReviewCategory = "bug" | "usability" | "feature" | "performance" | "other";
export type AuthorStatus = "none" | "planned" | "done" | "wontfix";
export type DeviceType = "pc" | "mobile" | "tablet" | "unknown";

export interface ReviewPin {
  id: string;
  page_path: string;
  comment: string;
  screenshot_url: string | null;
  page_x: number;
  page_y: number;
  viewport_w: number;
  viewport_h: number;
  scroll_x?: number;
  scroll_y?: number;
  /** 作者が「直した」の印を付けた付箋。作者に返すときだけ入る */
  fixed?: boolean;
}

/** 作者が読めるレビュー */
export interface UnlockedReview {
  id: string;
  locked: false;
  /** 匿名や退会したユーザーのときは id が null で、display_name が「匿名」など */
  reviewer: { id: string | null; display_name: string; affiliation?: Affiliation };
  submitted_at: string;
  one_fix: string;
  stuck_point: string | null;
  good_point: string | null;
  free_text: string | null;
  category: ReviewCategory | null;
  device_type: DeviceType;
  pins: ReviewPin[];
  helpful: boolean;
  author_status: AuthorStatus;
  behavior: { reached_pages: string[]; duration_sec: number } | null;
}

/** まだ読めないレビュー。冒頭と付箋の数だけ */
export interface LockedReview {
  id: string;
  locked: true;
  submitted_at: string;
  /** 長さの目安。本文はサーバーから届かないので、この長さでモザイクを描く */
  size: "short" | "medium" | "long";
  pin_count: number;
}

export type ProjectReview = UnlockedReview | LockedReview;

export interface UnlockMeta {
  mode: "all_after_one" | "one_for_one";
  locked_count: number;
  available_credits: number;
  next_action: string | null;
}

/** 自分が書いているレビュー（GET /reviews/{id}） */
export interface MyReview {
  id: string;
  project_id: string;
  /** サーバーが返すようになったら作品名とリンクを出す */
  project?: { slug: string; title: string; deploy_url: string; thumbnail_url: string | null };
  status: "draft" | "submitted" | "hidden";
  one_fix: string;
  stuck_point: string;
  good_point: string;
  free_text: string;
  is_anonymous: boolean;
  submitted_at: string | null;
  editable_until: string | null;
  /** 画面の案内に使う決まり（GET /reviews/{id}だけ） */
  rules?: { edit_hours: number };
  /** 作品の上で貼った付箋（ウィジェットから） */
  pins?: WriterPin[];
}

/** 書いた本人に返る付箋 */
export type WriterPin = Pick<ReviewPin, "id" | "page_path" | "comment" | "screenshot_url"> &
  Partial<PinPosition>;

/** 貼った場所（画面の左上からのpx）と、そのときの画面の大きさ */
export type PinPosition = Pick<
  ReviewPin,
  "page_x" | "page_y" | "viewport_w" | "viewport_h" | "scroll_x" | "scroll_y"
>;

/** 作品ページの「みんなのレビュー」の1件（GET /projects/{slug}/reviews、作品のメンバー以外。ログインしていない人も含む） */
export interface CommunityReview {
  id: string;
  reviewer: { id: string | null; display_name: string; affiliation?: Affiliation };
  mine: boolean;
  submitted_at: string | null;
  device_type: string | null;
  one_fix: string | null;
  stuck_point: string | null;
  good_point: string | null;
  free_text: string | null;
  pins: WriterPin[];
}

/** PATCH /reviews/{id} の本文。送った欄だけが変わる */
export type ReviewInput = Partial<
  Pick<MyReview, "one_fix" | "stuck_point" | "good_point" | "free_text" | "is_anonymous">
>;

// AI改善提案（docs/04_api.md の POST /projects/{slug}/suggestions、docs/07_ai.md の出力の形）

export type SuggestionStatus = "queued" | "running" | "done" | "failed";

export interface SuggestionItem {
  id: string;
  /** 1が最優先 */
  rank: number;
  title: string;
  rationale: string;
  evidence_review_ids: string[];
  evidence_behavior: string | null;
  consistency: "consistent" | "not_reached" | "unclear";
  consistency_note: string | null;
  related_files: string[];
  steps: string[];
  prompt: string;
  effort: "S" | "M" | "L";
  decision: SuggestionDecision;
}

export type SuggestionDecision = "adopted" | "skipped" | null;

export interface Suggestion {
  id: string;
  status: SuggestionStatus;
  created_at: string;
  /** 作成中に出す「レビュー5件、ファイル12個を読んでいます」の数 */
  review_count: number | null;
  file_count: number | null;
  /** GitHubのリポジトリを読めたか。入力を集め終わるまでは null */
  repo_read: boolean | null;
  failure_reason: "ai_unavailable" | "invalid_output" | null;
  overall: string | null;
  items: SuggestionItem[];
}

// 更新ログ（S-10）

export interface UpdateLog {
  id: string;
  title: string;
  body: string;
  change_url: string | null;
  author: { id: string; display_name: string };
  /** 対応したレビューの数 */
  review_count: number;
  published_at: string;
}

export interface UpdateLogInput {
  title: string;
  body: string;
  change_url: string;
  review_ids: string[];
  /** AIの下書きから公開するときの、その下書きのID */
  draft_id?: string;
  /** もとにした付箋。公開すると「直した」になる（AIと直したとき） */
  pin_ids?: string[];
}

/** 付箋についてAIと話したやり取りの記録（GET /projects/{slug}/improvement-chats）。AIがMCPで送ったまま */
export interface ImprovementChat {
  id: string;
  /** どの付箋の会話か。付箋のない前のレビューの会話はnullで、review_idに入る */
  pin_id: string | null;
  review_id: string | null;
  client_name: string | null;
  created_at: string;
  updated_at: string;
  messages: { role: "user" | "assistant"; text: string; created_at: string }[];
}

// マイページ（S-12）と通知（S-13）

/** GET /me/unlock-status の1件：自分の作品ごとの解放状況 */
export interface MyUnlockStatus extends UnlockMeta {
  project_slug: string;
  project_title: string;
}

/** GET /me/reviews の1件 */
export interface MyReviewSummary {
  id: string;
  project: { slug: string; title: string };
  status: "draft" | "submitted" | "hidden";
  submitted_at: string | null;
  author_status: AuthorStatus;
  helpful_count: number;
  /** このレビューをもとに更新ログが書かれたか */
  led_to_update: boolean;
}

/** GET /me/reviews の meta */
export interface MyReviewStats {
  written: number;
  helpful: number;
  led_to_update: number;
  improved_projects: number;
}

export type NotificationType =
  | "review.received"
  | "review.unlocked"
  | "update_log.published"
  | "review.helpful"
  | "project.invited"
  | "project.reminder"
  | "admin.report";

/** 文と開く先はサーバーが作る（設定で変わる日数などもサーバーが入れる） */
export interface AppNotification {
  id: string;
  type: NotificationType | string;
  text: string;
  link: string;
  read: boolean;
  created_at: string;
}

/** POST /projects/{slug}/review-sessions の返事 */
export interface ReviewSession {
  review_id: string;
  open_url: string;
  expires_at: string;
}

// 作者が見る行動ログの集計（docs/04_api.md の GET /projects/{slug}/insights）

export type InsightsPeriod = "7" | "30" | "all";
export type HeatmapDevice = "pc" | "mobile";

export interface InsightsPage {
  path: string;
  sessions: number;
  pageviews: number;
  avg_duration_sec: number | null;
  avg_scroll_depth: number | null;
  exit_rate: number;
  clicks: number;
  errors: number;
}

export interface Insights {
  period: { days: InsightsPeriod; from: string | null; to: string };
  tracking_enabled: boolean;
  truncated: boolean;
  sessions: number;
  reviewer_sessions: number;
  avg_session_sec: number | null;
  devices: { pc: number; mobile: number; tablet: number; unknown: number };
  daily: { date: string; sessions: number }[];
  pages: InsightsPage[];
  funnel: { path: string; sessions: number }[];
  dead_clicks: { path: string; selector: string; sessions: number }[];
  heatmap: {
    path: string;
    device: HeatmapDevice;
    grid: number;
    clicks: number;
    /** [x, y, 回数] */
    cells: [number, number, number][];
  } | null;
  /** レビューと付箋から数えたもの。ウィジェットがなくても返る（docs/10_analytics.md の2.1と6.1） */
  reviews: InsightsReviews;
}

export interface InsightsReviews {
  submitted: number;
  drafts: number;
  devices: { pc: number; mobile: number; tablet: number; unknown: number };
  pins: number;
  fixed_pins: number;
  median_duration_sec: number | null;
  flow: { started: number; with_pins: number; sent: number };
  daily: { date: string; reviews: number }[];
  screens: { path: string; pins: number; reviewers: number; fixed: number }[];
}

// 運営（docs/04_api.md の /admin/*）

/** 割合。分母が0のときは null */
export type Rate = number | null;

export interface SurvivalStep {
  day: number;
  at_risk: number;
  stopped: number;
  survival: number;
}

export interface SurvivalGroup {
  projects: number;
  stopped: number;
  at_30_days: Rate;
  steps: SurvivalStep[];
}

/** GET /admin/dashboard の data */
export interface AdminDashboard {
  computed_at: string;
  small_sample: boolean;
  metrics: {
    projects: { count: number; by_origin: Record<string, number> };
    reviews: { count: number; reviewers: number; median_per_project: number | null };
    updated_after_review: {
      confirmed: number;
      broad: number;
      received_review: number;
      broad_rate: Rate;
    };
    days_to_update: { median: number | null; updated: number; not_yet: number };
    active_after_month: { active: number; eligible: number; rate: Rate };
  };
  platform: {
    reviewer_share: { reviewers: number; members: number; period_days: number; rate: Rate };
    zero_review_projects: { count: number; days: number };
    helpful: { unlocked: number; helpful: number; rate: Rate };
  };
  post_unlock: {
    mode: string;
    teams: number;
    total: { written: number; after_unlock: number; rate: Rate };
    settled: { teams: number; written: number; after_unlock: number; rate: Rate };
  };
  survival: {
    inactive_days: number;
    all: SurvivalGroup;
    with_reviews: SurvivalGroup;
    without_reviews: SurvivalGroup;
  };
}

export type ReportReason = "abuse" | "spam" | "personal_info" | "other";

/** GET /admin/reports の1件 */
export interface AdminReport {
  id: string;
  reason: ReportReason;
  detail: string | null;
  created_at: string;
  reporter: { id: string; display_name: string };
  resolved_at: string | null;
  resolution: "hidden" | "kept" | null;
  report_count: number;
  project: { slug: string; title: string } | null;
  review: {
    id: string;
    status: "draft" | "submitted" | "hidden";
    reviewer: { id: string; display_name: string };
    is_anonymous: boolean;
    submitted_at: string | null;
    one_fix: string;
    stuck_point: string;
    good_point: string;
    free_text: string;
    pins: { id: string; page_path: string; comment: string }[];
  } | null;
}

/** GET /admin/users の1件 */
export interface AdminUser {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  affiliation: Affiliation;
  email_verified: boolean;
  project_count: number;
  review_count: number;
  last_login_at: string | null;
  created_at: string;
}

/** GET /admin/projects の1件 */
export interface AdminProject {
  id: string;
  slug: string;
  title: string;
  visibility: "public" | "private";
  review_count: number;
  widget_connected: boolean;
  members: string;
  last_activity_at: string | null;
  created_at: string;
}

/** GET /admin/settings の1件 */
export interface AdminSetting {
  key: string;
  value: number | boolean | string | null;
  type: "int" | "bool" | "enum";
  label: string;
  min?: number;
  max?: number;
  options?: string[];
}

export interface PageMeta {
  total: number;
  page: number;
  per_page: number;
}
