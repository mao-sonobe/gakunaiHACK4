import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, setCsrfToken } from "../../api/client";
import type { AuthPayload, User } from "../../api/types";

export const meKey = ["auth", "me"] as const;

/** ログイン中のユーザー。ログインしていなければ null */
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async (): Promise<User | null> => {
      const res = await api.get<AuthPayload>("/auth/me");
      setCsrfToken(res.data.csrf_token);
      return res.data.user;
    },
    staleTime: 60_000,
  });
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  display_name: string;
  /** 在学中か卒業したか（S-04） */
  status?: "student" | "alumni";
  alumni_name?: string;
  graduation_year?: number;
}

function useAuthMutation<I>(path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: I) => {
      const res = await api.post<AuthPayload>(path, input);
      setCsrfToken(res.data.csrf_token);
      return res.data.user;
    },
    onSuccess: (user) => {
      qc.setQueryData(meKey, user);
    },
  });
}

export const useLogin = () => useAuthMutation<LoginInput>("/auth/login");
export const useRegister = () => useAuthMutation<RegisterInput>("/auth/register");

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>("/auth/logout"),
    onSuccess: () => {
      // ログアウトでセッションが変わるので、トークンは次の呼び出しで取り直す
      setCsrfToken(null);
      qc.setQueryData(meKey, null);
      qc.invalidateQueries();
    },
  });
}
