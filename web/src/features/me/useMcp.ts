import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, toQuery } from "../../api/client";

export interface ConnectRequest {
  client_name: string;
  redirect_host: string;
  /** 戻り先が自分のパソコンの中か */
  local: boolean;
}

export interface McpConnection {
  id: string;
  name: string;
  host: string;
  last_used_at: string | null;
  created_at: string;
}

const connectionsKey = ["me", "mcp-connections"] as const;

/** 許可の画面に出す内容。つなぐアプリが付けたクエリをそのまま渡して、サーバーで確かめる */
export function useConnectRequest(request: Record<string, string>) {
  return useQuery({
    queryKey: ["oauth", "authorize", request],
    queryFn: async () =>
      (await api.get<ConnectRequest>(`/oauth/authorize${toQuery(request)}`)).data,
    retry: false,
  });
}

export function useDecideConnect() {
  return useMutation({
    mutationFn: async (input: { request: Record<string, string>; allow: boolean }) =>
      (await api.post<{ redirect_to: string }>("/oauth/authorize", input)).data.redirect_to,
  });
}

export function useMcpConnections() {
  return useQuery({
    queryKey: connectionsKey,
    queryFn: async () => (await api.get<McpConnection[]>("/me/mcp-connections")).data,
    // 許可は別のタブで行うので、戻ってきたら取り直す
    refetchOnWindowFocus: "always",
  });
}

export function useDisconnectMcp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/me/mcp-connections/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: connectionsKey }),
  });
}
