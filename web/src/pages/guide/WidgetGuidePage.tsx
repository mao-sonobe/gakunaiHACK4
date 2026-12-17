import { Link } from "react-router-dom";

const KEY = "（作品の鍵）";
const tag = `<script async src="${location.origin}/widget.js" data-fbp-key="${KEY}"></script>`;

const examples = [
  {
    kind: "素のHTML、Vite（React、Vue）",
    file: "index.html",
    code: `<body>\n  ...\n  ${tag}\n</body>`,
  },
  {
    kind: "Next.js（App Router）",
    file: "app/layout.tsx",
    code: `import Script from "next/script";\n\nexport default function RootLayout({ children }) {\n  return (\n    <html lang="ja">\n      <body>\n        {children}\n        <Script\n          src="${location.origin}/widget.js"\n          data-fbp-key="${KEY}"\n          strategy="afterInteractive"\n        />\n      </body>\n    </html>\n  );\n}`,
  },
  {
    kind: "Next.js（Pages Router）",
    file: "pages/_document.tsx",
    code: `<body>\n  <Main />\n  <NextScript />\n  ${tag}\n</body>`,
  },
];

/** S-15 ウィジェットの入れ方 */
export function WidgetGuidePage() {
  return (
    <article className="flex max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-bold">ウィジェットの入れ方</h1>
      <p>
        作品に1行足すと、レビューする人が作品の画面に付箋を貼れるようになります。どの画面を見たかも分かるので、AI改善提案にも使えます。
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">手順</h2>
        <ol className="list-decimal pl-6">
          <li>
            作品のダッシュボードから「ウィジェットの設定」を開き、埋め込みコードをコピーします
          </li>
          <li>下の例のとおりに貼り、デプロイし直します</li>
          <li>デプロイした作品を開きます</li>
          <li>ウィジェットの設定に戻り、「接続済み」になっているか確かめます</li>
        </ol>
        <p className="text-sm text-gray-600">
          鍵は作品ごとに違います。下の例の{KEY}
          のところは、ウィジェットの設定にあるコードを使ってください。
        </p>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">置き場所の例</h2>
        {examples.map((e) => (
          <div key={e.kind} className="flex flex-col gap-1">
            <h3 className="font-bold">
              {e.kind}：<span className="font-mono font-normal">{e.file}</span>
            </h3>
            <pre className="overflow-x-auto rounded bg-gray-900 p-3 text-sm text-white">
              <code>{e.code}</code>
            </pre>
          </div>
        ))}
        <p>
          Streamlitの作品には入れられません（中身がiframeになるため）。その場合は、フォームでレビューしてもらえます。
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">記録するもの、しないもの</h2>
        <p>記録するのは、開いた画面のパス、押した場所、スクロールの深さ、画面にいた時間です。</p>
        <p>
          入力欄の中身、キー入力、パスワードの欄、URLのクエリとハッシュは記録しません。個人情報の多い部分には
          <code className="mx-1 rounded bg-gray-100 px-1">data-fbp-ignore</code>
          を付けると、その中で押した場所も記録しません。
        </p>
        <p>
          付箋だけ使いたいときは、スクリプトに
          <code className="mx-1 rounded bg-gray-100 px-1">data-fbp-tracking="off"</code>
          を足すか、ウィジェットの設定で行動ログを切ってください。
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">つながらないとき</h2>
        <ul className="list-disc pl-6">
          <li>
            作品を開いたURLが、ウィジェットの設定の「許可するオリジン」に入っているか確かめてください。手元で試すときは
            http://localhost:5173 のように足します
          </li>
          <li>鍵を作り直したときは、作品のコードも新しい鍵に書き換えてデプロイし直してください</li>
          <li>ウィジェットは作品の動きを止めないよう、失敗しても画面には何も出しません</li>
        </ul>
      </section>

      <Link to="/" className="text-brand underline">
        作品一覧に戻る
      </Link>
    </article>
  );
}
