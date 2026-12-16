import { useSearchParams } from "react-router-dom";
import { ProviderIcon } from "../../components/ExternalLoginButtons";
import { FormAlert } from "../../components/FormAlert";
import {
  externalErrorMessage,
  externalLoginUrl,
  providerLabels,
  useExternalProviders,
  useIdentities,
  type ExternalProvider,
} from "../../features/auth/useExternalLogin";

/** ログインの方法：GoogleとGitHubをつなぐ */
export function LoginMethods() {
  const [params] = useSearchParams();
  const { data: providers } = useExternalProviders();
  const { data: identities } = useIdentities();
  const usable = (["google", "github"] as ExternalProvider[]).filter((p) => providers?.[p]);
  if (usable.length === 0 || !identities) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="login-methods">
      <h2 id="login-methods" className="text-xl font-bold">
        ログインの方法
      </h2>
      <FormAlert message={externalErrorMessage(params.get("error"))} />
      <ul className="flex flex-col gap-2">
        {usable.map((p) => {
          const linked = identities.find((i) => i.provider === p);
          return (
            <li
              key={p}
              className="flex flex-wrap items-center gap-3 rounded border border-gray-300 bg-white p-3"
            >
              <ProviderIcon provider={p} />
              <span className="font-bold">{providerLabels[p]}</span>
              {linked ? (
                <span className="text-sm text-gray-600">{linked.email || "つないでいます"}</span>
              ) : (
                <a href={externalLoginUrl(p, "/mypage")} className="ml-auto text-brand underline">
                  {providerLabels[p]}をつなぐ
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
