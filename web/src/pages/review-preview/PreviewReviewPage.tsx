import { useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { MyReview, WriterPin } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { TextArea } from "../../components/TextArea";
import { TextField } from "../../components/TextField";
import { PinNumber } from "../../components/Thumbnail";
import { usePreviewPins, useReview } from "../../features/reviews/useReviews";
import { fieldErrors, formMessage } from "../../lib/errors";
import { NotFoundPage } from "../not-found/NotFoundPage";

type Mode = "use" | "pin";
type Size = "pc" | "mobile";

/** スマホの大きさで見るときの枠（iPhoneのよくある幅） */
const MOBILE = { w: 390, h: 844 };

/** S-19 作品をこの画面の中に表示して、使いながら付箋を貼る。ウィジェットを入れていない作品でも使える */
export function PreviewReviewPage() {
  const { id = "" } = useParams();
  const { data: review, isPending, error } = useReview(id);

  if (isPending) return <p>読み込んでいます</p>;
  if (error instanceof ApiError && (error.status === 404 || error.status === 403))
    return <NotFoundPage />;
  if (error || !review?.project)
    return <FormAlert message="レビューを読み込めませんでした。時間をおいて開き直してください。" />;
  return <Preview review={review} project={review.project} />;
}

interface Pending {
  x: number;
  y: number;
  viewport: [number, number];
}

function Preview({
  review,
  project,
}: {
  review: MyReview;
  project: NonNullable<MyReview["project"]>;
}) {
  const [mode, setMode] = useState<Mode>("use");
  const [size, setSize] = useState<Size>("pc");
  const [pending, setPending] = useState<Pending | null>(null);
  const [comment, setComment] = useState("");
  // 同じ画面に続けて貼ることが多いので、前に書いた画面を残しておく
  const [pagePath, setPagePath] = useState("/");
  const frameBox = useRef<HTMLDivElement>(null);
  const { add, remove } = usePreviewPins(review.id);

  const pins = review.pins ?? [];
  const draft = review.status === "draft";

  const place = (e: MouseEvent<HTMLButtonElement>) => {
    const box = frameBox.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    // キーボードで押したとき（detail が 0）は、枠のまんなかに貼る
    const keyboard = e.detail === 0;
    const x = keyboard ? r.width / 2 : e.clientX - r.left;
    const y = keyboard ? r.height / 2 : e.clientY - r.top;
    add.reset();
    setPending({
      x: Math.round(x),
      y: Math.round(y),
      viewport: [Math.round(r.width), Math.round(r.height)],
    });
  };

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!pending) return;
    try {
      await add.mutateAsync({
        comment,
        page_path: pagePath,
        xy: [pending.x, pending.y],
        viewport: pending.viewport,
      });
      setPending(null);
      setComment("");
    } catch {
      // エラーは入力欄の下に出す
    }
  };

  const errors = fieldErrors(add.error);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-2xl font-extrabold">{project.title}を使ってレビューする</h1>
        <Link to={`/reviews/${review.id}/edit`} className="link">
          フォームでレビューを仕上げる
        </Link>
      </div>

      {!draft && (
        <p role="status" className="note">
          このレビューは提出済みなので、付箋を足したり外したりできません。
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {draft && (
          <div role="group" aria-label="操作の切り替え" className="flex gap-2">
            <ToggleButton pressed={mode === "use"} onClick={() => setMode("use")}>
              作品を操作する
            </ToggleButton>
            <ToggleButton pressed={mode === "pin"} onClick={() => setMode("pin")}>
              <Icon name="pin" />
              付箋を貼る
            </ToggleButton>
          </div>
        )}
        <div role="group" aria-label="表示の大きさ" className="flex gap-2">
          <ToggleButton pressed={size === "pc"} onClick={() => setSize("pc")}>
            パソコン
          </ToggleButton>
          <ToggleButton pressed={size === "mobile"} onClick={() => setSize("mobile")}>
            スマホ
          </ToggleButton>
        </div>
        <a
          href={project.deploy_url}
          target="_blank"
          rel="noopener noreferrer"
          className="link flex min-h-11 items-center gap-1 text-sm"
        >
          新しいタブで開く
          <Icon name="external" size={14} />
        </a>
      </div>

      <p className="text-sm text-gray-600" aria-live="polite">
        {mode === "pin"
          ? "気になった場所を押すと、そこに付箋を貼れます。作品を動かすときは「作品を操作する」に戻してください。"
          : "作品をふだんどおりに使えます。気になったところがあれば「付箋を貼る」に切り替えてください。"}
      </p>

      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex justify-center rounded-lg bg-gray-100 p-2">
          <div
            ref={frameBox}
            className="relative overflow-hidden rounded border border-gray-300 bg-white"
            style={
              size === "mobile"
                ? { width: MOBILE.w, height: MOBILE.h, maxWidth: "100%" }
                : { width: "100%", height: "75vh" }
            }
          >
            <iframe
              key={size}
              src={project.deploy_url}
              title={`${project.title}（作品の画面）`}
              // 作品のスクリプトは動かすが、この画面（プラットフォーム）には触れない
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals"
              referrerPolicy="strict-origin-when-cross-origin"
              className="h-full w-full"
            />
            {pins.map((pin, i) =>
              pin.source === "preview" && pin.xy ? (
                <span
                  key={pin.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  style={{ left: pin.xy[0], top: pin.xy[1] }}
                >
                  <PinNumber n={i + 1} />
                </span>
              ) : null,
            )}
            {draft && mode === "pin" && (
              <button
                type="button"
                onClick={place}
                aria-label="ここに付箋を貼る（押した場所に貼ります。キーボードでは枠のまんなかに貼ります）"
                className="absolute inset-0 cursor-crosshair bg-ink/5 outline-offset-[-4px]"
              />
            )}
            {pending && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent shadow"
                style={{ left: pending.x, top: pending.y }}
              />
            )}
          </div>
        </div>

        <aside aria-label="付箋" className="flex flex-col gap-6">
          {pending && (
            <form onSubmit={onSave} noValidate className="card flex flex-col gap-4 p-4">
              <h2 className="font-bold">付箋を書く</h2>
              <FormAlert message={errors.xy ?? (errors.comment ? null : formMessage(add.error))} />
              <TextArea
                label="気になったこと"
                hint="何をしたら、どうなったか"
                required
                autoFocus
                value={comment}
                error={errors.comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <TextField
                label="画面"
                hint="作品のURLの、ドメインのあとの部分（例：/recipes）。トップなら / のまま"
                value={pagePath}
                error={errors.page_path}
                onChange={(e) => setPagePath(e.target.value)}
              />
              <div className="flex gap-3">
                <Button type="submit" disabled={add.isPending}>
                  貼る
                </Button>
                <Button type="button" variant="secondary" onClick={() => setPending(null)}>
                  やめる
                </Button>
              </div>
            </form>
          )}
          <PinList
            pins={pins}
            canRemove={draft}
            removing={remove.isPending}
            onRemove={(pinId) => remove.mutate(pinId)}
          />
          <FormAlert message={formMessage(remove.error)} />
          <p className="text-sm text-gray-600">
            作品が表示されないときは、作品の側で、ほかのサイトの中に表示するのを止めています。新しいタブで開いて使い、気づいたことはフォームに書いてください。
          </p>
        </aside>
      </div>
    </div>
  );
}

function ToggleButton({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`btn min-h-11 gap-1.5 px-4 text-sm ${pressed ? "btn-ink" : "btn-outline"}`}
    >
      {children}
    </button>
  );
}

function PinList({
  pins,
  canRemove,
  removing,
  onRemove,
}: {
  pins: WriterPin[];
  canRemove: boolean;
  removing: boolean;
  onRemove: (id: string) => void;
}) {
  if (pins.length === 0) return <p className="text-sm text-gray-600">まだ付箋はありません。</p>;
  return (
    <section aria-label={`貼った付箋（${pins.length}枚）`} className="flex flex-col gap-2.5">
      <h2 className="flex items-baseline justify-between font-bold">
        貼った付箋
        <span className="text-sm font-normal text-gray-600">{pins.length}枚</span>
      </h2>
      <ol className="flex flex-col gap-2.5">
        {pins.map((pin, i) => (
          <li key={pin.id} className="note flex gap-3 text-sm">
            <PinNumber n={i + 1} />
            <span className="min-w-0 flex-1">
              <code className="block truncate text-xs text-gray-700">{pin.page_path}</code>
              {pin.comment}
            </span>
            {canRemove && pin.source === "preview" && (
              <button
                type="button"
                onClick={() => onRemove(pin.id)}
                disabled={removing}
                className="link min-h-11 shrink-0 self-start text-xs"
              >
                外す<span className="sr-only">（付箋{i + 1}）</span>
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
