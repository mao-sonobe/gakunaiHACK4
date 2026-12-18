import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, toQuery } from "../../api/client";
import type {
  AccountHit,
  OriginType,
  ProjectDetail,
  ProjectInput,
  ProjectSort,
  ProjectSummary,
  Tag,
} from "../../api/types";

export interface ProjectListQuery {
  sort: ProjectSort;
  tags?: string[];
  origin?: OriginType | null;
  /** 作品名と概要の部分一致 */
  q?: string;
  /** この人がメンバーの作品だけ */
  user?: string;
}

export function useProjects({
  sort,
  tags = [],
  origin = null,
  q = "",
  user = "",
}: ProjectListQuery) {
  return useInfiniteQuery({
    queryKey: ["projects", "list", sort, [...tags].sort(), origin, q, user],
    queryFn: async ({ pageParam }) => {
      // サーバーはタグをカンマ区切りで受け取る（tag=react,php）
      const res = await api.get<ProjectSummary[]>(
        `/projects${toQuery({
          sort,
          tag: tags.length > 0 ? tags.join(",") : undefined,
          origin: origin ?? undefined,
          q,
          user,
          cursor: pageParam ?? undefined,
        })}`,
      );
      const next = res.meta?.next_cursor;
      return { items: res.data, next: typeof next === "string" ? next : null };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  });
}

/** 検索バーの候補。アカウントと作品を、打った文字で探す */
export function useSearchSuggestions(q: string) {
  const accounts = useQuery({
    queryKey: ["users", "search", q],
    queryFn: async () => (await api.get<AccountHit[]>(`/users${toQuery({ q })}`)).data,
    enabled: q !== "",
    staleTime: 30_000,
  });
  const projects = useQuery({
    queryKey: ["projects", "suggest", q],
    queryFn: async () =>
      (
        await api.get<ProjectSummary[]>(
          `/projects${toQuery({ sort: "recommended", q, limit: "3" })}`,
        )
      ).data,
    enabled: q !== "",
    staleTime: 30_000,
  });
  return { accounts: accounts.data ?? [], projects: projects.data ?? [] };
}

/** 自分がレビューを送った作品（S-21） */
export function useSupportedProjects(enabled = true) {
  return useQuery({
    queryKey: ["me", "supported-projects"],
    queryFn: async () => (await api.get<ProjectSummary[]>("/me/supported-projects")).data,
    enabled,
  });
}

export function useProject(slug: string | undefined) {
  return useQuery({
    queryKey: ["projects", "detail", slug],
    queryFn: async () => (await api.get<ProjectDetail>(`/projects/${slug}`)).data,
    enabled: slug !== undefined,
  });
}

export function useTags() {
  return useQuery({
    queryKey: ["tags"],
    queryFn: async () => (await api.get<Tag[]>("/tags")).data,
    staleTime: 10 * 60_000,
  });
}

export function useSaveProject(slug?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProjectInput) => {
      const res =
        slug === undefined
          ? await api.post<ProjectDetail>("/projects", input)
          : await api.patch<ProjectDetail>(`/projects/${slug}`, input);
      return res.data;
    },
    onSuccess: (project) => {
      qc.setQueryData(["projects", "detail", project.slug], project);
      qc.invalidateQueries({ queryKey: ["projects", "list"] });
    },
  });
}
