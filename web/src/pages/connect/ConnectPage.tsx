import { useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useMe } from "../../features/auth/useAuth";
import { useConnectRequest, useDecideConnect } from "../../features/me/useMcp";
import { formMessage } from "../../lib/errors";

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
      <p>{user?.display_name}さんのアカウントで、次のことができるようになります。</p>
      <ul className="flex list-disc flex-col gap-1 pl-6">
        <li>自分の作品と、読めるようになったレビューを読む</li>
        <li>自分の作品の使われ方の集計を見る</li>
        <li>レビューを待っている作品を探す</li>
      </ul>
      <p>レビューを書いたり、作品を変えたりはできません。あとからマイページで切れます。</p>
      <p>
        許可しなくても、作品を出す、使う、レビューを書く、読むことはこれまでどおりできます。使えなくなるのは、
        {info.data.client_name}からレビューや集計を読むことだけです。
      </p>
      <p className="note text-sm">
        許可すると、
        <strong>{info.data.local ? "このパソコンの中のアプリ" : info.data.redirect_host}</strong>
        に戻ります。アプリの名前は自分で名乗ったもので、確かめていません。自分で始めた覚えがなければ、やめてください。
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
