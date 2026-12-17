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
