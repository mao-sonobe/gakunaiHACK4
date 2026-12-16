import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, toQuery } from "../../api/client";
import type {
  ProjectDetail,
  ProjectInput,
  ProjectSort,
  ProjectSummary,
  Tag,
} from "../../api/types";

export interface ProjectListQuery {
  sort: ProjectSort;
  tags: string[];
}

export function useProjects({ sort, tags }: ProjectListQuery) {
  return useQuery({
    queryKey: ["projects", "list", sort, [...tags].sort()],
    queryFn: async () => {
      // サーバーはタグをカンマ区切りで受け取る（tag=react,php）
      const res = await api.get<ProjectSummary[]>(
        `/projects${toQuery({ sort, tag: tags.length > 0 ? tags.join(",") : undefined })}`,
      );
      return res.data;
    },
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
