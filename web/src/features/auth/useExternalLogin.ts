import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, setCsrfToken } from "../../api/client";
import type { AuthPayload } from "../../api/types";
import { meKey } from "./useAuth";

export type ExternalProvider = "google" | "github";

export const providerLabels: Record<ExternalProvider, string> = {
  google: "Google",
  github: "GitHub",
};

/** サーバーに設定してある外部ログイン。設定がなければ、ボタンを出さない */
export function useExternalProviders() {
  return useQuery({
    queryKey: ["auth", "providers"],
    queryFn: async () => (await api.get<Record<ExternalProvider, boolean>>("/auth/providers")).data,
    staleTime: Infinity,
  });
}

/** GoogleやGitHubの画面へ移るURL（ブラウザで開く。fetchでは呼ばない） */
export function externalLoginUrl(provider: ExternalProvider, returnTo: string): string {
  return `/api/auth/${provider}/start?return_to=${encodeURIComponent(returnTo)}`;
}

export interface PendingSignup {
  provider: ExternalProvider;
  email: string;
  display_name: string;
}

export function usePendingSignup() {
  return useQuery({
    queryKey: ["auth", "pending"],
    queryFn: async () => (await api.get<PendingSignup>("/auth/external/pending")).data,
    retry: false,
    gcTime: 0,
  });
}

export function useCompleteSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (displayName: string) => {
      const res = await api.post<AuthPayload & { return_to: string }>("/auth/external/complete", {
        display_name: displayName,
      });
      setCsrfToken(res.data.csrf_token);
      return res.data;
    },
    onSuccess: (data) => {
      qc.setQueryData(meKey, data.user);
    },
  });
}

export function useIdentities() {
  return useQuery({
    queryKey: ["me", "identities"],
    queryFn: async () =>
      (await api.get<{ provider: ExternalProvider; email: string }[]>("/me/identities")).data,
  });
}

/** /login?error=... と /mypage?error=... の文（docs/04_api.md） */
const messages: Record<string, string> = {
  expired: "時間がたったか、別の画面で始めたため、確かめられませんでした。もう一度お試しください",
  cancelled: "ログインを取りやめました",
  failed: "GoogleかGitHubから情報を受け取れませんでした。時間をおいてお試しください",
  unavailable: "このアカウントは使えません",
  no_email:
    "GitHubで確認済みのメールアドレスが見つかりません。GitHubの設定で確認するか、ほかの方法でログインしてください",
  email_taken:
    "このメールアドレスはすでに登録されています。パスワードでログインしてから、マイページでつないでください",
  already_linked: "そのアカウントは、ほかの登録とつながっているか、別のアカウントをつないでいます",
};

export function externalErrorMessage(code: string | null): string | null {
  if (code === null) return null;
  return messages[code] ?? messages.failed ?? null;
}
