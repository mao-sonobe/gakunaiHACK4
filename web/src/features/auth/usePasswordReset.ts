import { useMutation } from "@tanstack/react-query";
import { api } from "../../api/client";

/**
 * POST /auth/password/forgot。登録されていないメールアドレスでも同じ返事をする（あるかどうかを外に知らせない）
 * docs/04_api.md の「POST /auth/password/forgot、POST /auth/password/reset」
 */
export function useForgotPassword() {
  return useMutation({
    mutationFn: async (email: string) => api.post("/auth/password/forgot", { email }),
  });
}

/** POST /auth/password/reset。メールのリンクのトークンと、新しいパスワード */
export function useResetPassword() {
  return useMutation({
    mutationFn: async (input: { token: string; password: string }) =>
      api.post("/auth/password/reset", input),
  });
}
