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
}

/** GET /projects/{slug}。widget_key と origins はメンバーにだけ返る */
export interface ProjectDetail extends ProjectSummary {
  description: string | null;
  repo_url: string | null;
  visibility: "public" | "private";
  my_role: "owner" | "member" | null;
  widget_key?: string;
  origins?: string[];
}

export type ProjectSort = "new" | "needs_review" | "recently_updated";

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
}

/** 作者が読めるレビュー */
export interface UnlockedReview {
  id: string;
  locked: false;
  /** 匿名や退会したユーザーのときは id が null で、display_name が「匿名」など */
  reviewer: { id: string | null; display_name: string };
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
  teaser: string;
  pin_count: number;
}

export type ProjectReview = UnlockedReview | LockedReview;

export interface UnlockMeta {
  mode: "all_after_one" | "one_for_one";
  locked_count: number;
  available_credits: number;
  next_action: string | null;
}

/** 作者以外が GET /projects/{slug}/reviews を呼んだときの1件 */
export interface VisitorReview {
  id: string;
  submitted_at: string;
  good_point_teaser: string;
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
}

/** PATCH /reviews/{id} の本文 */
export type ReviewInput = Pick<
  MyReview,
  "one_fix" | "stuck_point" | "good_point" | "free_text" | "is_anonymous"
>;
