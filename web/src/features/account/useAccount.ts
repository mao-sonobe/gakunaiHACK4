import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { User } from "../../api/types";
import { meKey } from "../auth/useAuth";

/** S-22 アカウント情報（docs/04_api.md のアカウント情報）。変えたら、ヘッダーなどに出す自分の情報も入れ替える */
export function useAccount() {
  const qc = useQueryClient();
  const setMe = (user: User) => qc.setQueryData(meKey, user);
  const patchMe = (patch: Partial<User>) =>
    qc.setQueryData<User | null>(meKey, (u) => (u ? { ...u, ...patch } : u));

  const updateName = useMutation({
    mutationFn: async (displayName: string) =>
      (await api.patch<User>("/me", { display_name: displayName })).data,
    onSuccess: setMe,
  });
  const requestEmailChange = useMutation({
    mutationFn: async (input: { email: string; current_password: string | null }) =>
      (await api.post<{ email: string; expires_at: string }>("/me/email", input)).data,
  });
  const changePassword = useMutation({
    mutationFn: async (input: { current_password: string | null; password: string }) =>
      (await api.post<User>("/me/password", input)).data,
    onSuccess: setMe,
  });
  const uploadAvatar = useMutation({
    mutationFn: async (jpeg: Blob) => {
      const form = new FormData();
      form.append("image", jpeg, "avatar.jpg");
      return (await api.post<{ avatar_url: string | null }>("/me/avatar", form)).data;
    },
    onSuccess: (d) => patchMe({ avatar_url: d.avatar_url }),
  });
  const removeAvatar = useMutation({
    mutationFn: () => api.delete<void>("/me/avatar"),
    onSuccess: () => patchMe({ avatar_url: null }),
  });
  return { updateName, requestEmailChange, changePassword, uploadAvatar, removeAvatar };
}

/** メールのリンクから来て、メールアドレスを変える */
export function useConfirmEmailChange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (token: string) =>
      (await api.post<User>("/email-change/confirm", { token })).data,
    onSuccess: (user) => qc.setQueryData(meKey, user),
  });
}
