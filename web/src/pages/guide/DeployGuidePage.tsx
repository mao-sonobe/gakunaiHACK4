import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";

interface Service {
  name: string;
  /** 公式の手順 */
  url: string;
  fits: string;
  steps: string[];
  /** 無料の範囲で止まる条件 */
  stops: string;
}

const groups: { title: string; lead: string; services: Service[] }[] = [
  {
    title: "画面だけの作品",
    lead: "HTMLやReactなど、サーバーの処理がない作品です。しばらく使われなくても止まりません。",
    services: [
      {
        name: "GitHub Pages",
        url: "https://docs.github.com/ja/pages/getting-started-with-github-pages",
        fits: "HTML、CSS、JavaScriptだけの作品。GitHubだけで済みます",
        steps: [
          "GitHubのリポジトリを開き、SettingsのPagesを選ぶ",
          "公開するブランチとフォルダーを選んで保存する",
          "数分待つと、同じ画面にURLが出る",
        ],
        stops: "止まりません。サイトは1GBまで、通信は月100GBが目安です。",
      },
      {
        name: "Vercel",
        url: "https://vercel.com/docs/getting-started-with-vercel",
        fits: "Next.js、React、Vueなど。個人の、商用でない作品向けです",
        steps: [
          "GitHubのアカウントで登録する",
          "Add NewのProjectから、リポジトリを選ぶ",
          "Deployを押す。あとはGitHubへ送るたびに、自動で更新される",
        ],
        stops:
          "使われなくても止まりません。無料の上限を超えると、30日ほど使えなくなることがあります。",
      },
      {
        name: "Netlify",
        url: "https://docs.netlify.com/start/get-started-guide/",
        fits: "React、Vue、ふつうのHTML",
        steps: [
          "GitHubのアカウントで登録し、リポジトリを選ぶ",
          "ビルドのコマンドと、できあがるフォルダー（distなど）を入れる",
          "公開する",
        ],
        stops: "使われなくても止まりません。その月の無料分を使い切ると、翌月まで止まります。",
      },
    ],
  },
  {
    title: "サーバーの処理がある作品",
    lead: "FastAPI、Flask、Express、Streamlitなどで作った作品です。無料のものは、使われないと休みます。",
    services: [
      {
        name: "Render",
        url: "https://render.com/docs/web-services",
        fits: "Python、Node.js、Dockerの作品",
        steps: [
          "GitHubのアカウントで登録し、NewのWeb Serviceでリポジトリを選ぶ",
          "Build CommandとStart Commandを入れる。ポート番号は環境変数PORTを使う",
          "Instance TypeでFreeを選んで作る",
        ],
        stops:
          "15分アクセスがないと休み、次に開いたとき1分ほど待ちます。休むと、サーバーの中に保存したファイルは消えます。",
      },
      {
        name: "Railway",
        url: "https://docs.railway.com/quick-start",
        fits: "サーバーとDBを、まとめて置きたい作品",
        steps: [
          "GitHubのアカウントで登録し、New Projectでリポジトリを選ぶ",
          "必要なら、同じ画面でDBを足す",
          "SettingsのNetworkingで、URLを発行する",
        ],
        stops: "使われないと休みます。無料で使えるのは月5ドル分までで、超えると止まります。",
      },
      {
        name: "Cloud Run",
        url: "https://cloud.google.com/run/docs/quickstarts",
        fits: "Dockerを使ったことがある人向け。クレジットカードの登録が必要です",
        steps: [
          "Google Cloudでプロジェクトを作り、請求先を登録する",
          "gcloud run deployか、GitHubとの連携で公開する",
          "「未認証の呼び出しを許可」を選ぶ。選ばないと、ほかの人が開けない",
        ],
        stops:
          "使われないと休み、次に開いたとき少し待ちます。無料の範囲を超えると、止まらずに料金がかかります。",
      },
    ],
  },
  {
    title: "DB",
    lead: "データを保存する場所です。サーバーの中のファイルに保存すると消えることがあるので、分けて置きます。",
    services: [
      {
        name: "Supabase",
        url: "https://supabase.com/docs/guides/getting-started",
        fits: "ログインや画像の保存も、まとめて使いたい作品",
        steps: [
          "プロジェクトを作り、Table Editorで表を作る",
          "表ごとにRow Level Securityを有効にし、だれが読み書きできるかを決める",
          "接続先とキーを、作品の環境変数に入れる",
        ],
        stops:
          "1週間使われないと止まります。管理画面から戻せるので、レビューをお願いする前に確かめてください。",
      },
      {
        name: "Neon",
        url: "https://neon.com/docs/get-started/signing-up",
        fits: "PostgreSQLだけがほしい作品",
        steps: [
          "プロジェクトを作る",
          "接続の文字列をコピーして、作品の環境変数に入れる",
          "表を作る",
        ],
        stops: "5分使われないと休みますが、次につないだときに自動で動き出します。",
      },
    ],
  },
];

/** S-14 デプロイガイド */
export function DeployGuidePage() {
  return (
    <article className="flex flex-col gap-12">
      <header className="flex flex-col gap-3">
        <h1 className="text-2xl font-black">デプロイガイド</h1>
        <p className="max-w-3xl text-gray-700">
          作品を登録するには、だれでも開けるURLが必要です。無料で公開できる場所と手順をまとめました。作品の作りに合うものを、1つ選んでください。
        </p>
      </header>

      {groups.map((g) => (
        <section key={g.title} className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-black">{g.title}</h2>
            <p className="text-sm text-gray-700">{g.lead}</p>
          </div>
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {g.services.map((s) => (
              <li key={s.name} className="card flex flex-col gap-3 p-[19px]">
                <h3 className="text-card font-black">{s.name}</h3>
                <p className="text-sm text-gray-700">{s.fits}</p>
                <ol className="ml-5 flex list-decimal flex-col gap-1.5 text-sm">
                  {s.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <p className="mt-auto border-t border-gray-200 pt-3 text-hint text-gray-600">
                  <strong className="font-bold text-ink">止まる条件：</strong>
                  {s.stops}
                </p>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link -my-2 flex min-h-11 items-center gap-1 self-start text-sm"
                >
                  公式の手順を見る
                  <Icon name="external" size={14} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-black">登録する前に確かめること</h2>
        <ul className="ml-5 flex list-disc flex-col gap-1.5">
          <li>URLが「https://」で始まっている</li>
          <li>ログインしていないスマートフォンでも開ける</li>
          <li>パスワードやAPIキーを、GitHubに上げていない。環境変数に入れる</li>
        </ul>
        <p className="text-hint text-gray-600">
          無料で使える範囲は2026年12月に確かめたものです。変わることがあるので、公式のページも見てください。
        </p>
        <Link to="/projects/new" className="btn btn-ink mt-2 self-start">
          作品を登録する
        </Link>
      </section>
    </article>
  );
}
