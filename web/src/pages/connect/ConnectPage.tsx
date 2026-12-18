import { useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useMe } from "../../features/auth/useAuth";
import { useConnectRequest, useDecideConnect } from "../../features/me/useMcp";
import { formMessage } from "../../lib/errors";

const canDo = [
  "自分の作品と、読めるようになったレビューを読む",
  "自分の作品の使われ方の集計を見る",
  "レビューを待っている作品を探す",
  "直したところと考えたことを、改善の記録の下書きにする（公開するのは自分）",
];

/** S-12b MCPの許可。自分のClaudeなどから、ブラウザでつなぐときに開く（docs/07_ai.md の9.6） */
export function ConnectPage() {
  const [params] = useSearchParams();
  const request = Object.fromEntries(params);
  const { data: user } = useMe();
  const info = useConnectRequest(request);
  const decide = useDecideConnect();

  if (info.isPending) return <p>読み込んでいます</p>;
  if (info.isError) {
    return (
      <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
        <h1 className="text-2xl font-black">つなげませんでした</h1>
        <FormAlert message={formMessage(info.error)} />
      </section>
    );
  }

  const onDecide = async (allow: boolean) => {
    try {
      window.location.assign(await decide.mutateAsync({ request, allow }));
    } catch {
      // エラーは decide.error から画面に出す
    }
  };
  const busy = decide.isPending || decide.isSuccess;

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">{info.data.client_name}とつなぎますか</h1>
      <p>
        {user?.display_name}さんのアカウントで、{info.data.client_name}に次のことを許可します。
      </p>
      <section aria-labelledby="connect-can" className="rounded bg-pastel-green p-4">
        <h2 id="connect-can" className="mb-2 text-sm font-bold">
          できるようになること
        </h2>
        <ul className="flex flex-col gap-1">
          {canDo.map((t) => (
            <li key={t} className="flex gap-2">
              <span aria-hidden="true" className="font-bold">
                ✓
              </span>
              {t}
            </li>
          ))}
        </ul>
      </section>
      <p>
        許可しなくても、ふだんの機能はこれまでどおり使えます。あとから、右上のAIとつなぐボタンで切れます。
      </p>
      <p className="text-sm text-gray-600">
        戻り先：
        <strong>{info.data.local ? "このパソコンの中のアプリ" : info.data.redirect_host}</strong>
      </p>
      <FormAlert message={formMessage(decide.error)} />
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={() => onDecide(true)} disabled={busy}>
          許可する
        </Button>
        <Button type="button" variant="secondary" onClick={() => onDecide(false)} disabled={busy}>
          やめる
        </Button>
      </div>
      {decide.isSuccess && <p role="status">アプリに戻ります。この画面は閉じてかまいません。</p>}
    </section>
  );
}
