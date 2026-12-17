import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { OriginType, ProjectInput } from "../../api/types";
import { Button } from "../../components/Button";
import { FieldNote } from "../../components/FieldNote";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useProject, useSaveProject, useTags } from "../../features/projects/useProjects";
import { fieldErrors, formMessage } from "../../lib/errors";
import { originLabels } from "../../lib/labels";

const empty: ProjectInput = {
  title: "",
  summary: "",
  description: "",
  deploy_url: "",
  preview_device: "pc",
  repo_url: "",
  tag_ids: [],
  origin_type: "hackathon",
  origin_label: "",
  visibility: "public",
};

const GITHUB_URL = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/?$/;

/** 送る前に分かる間違いだけをここで見る。文字数などの上限はサーバーが決める */
export function checkProjectInput(v: ProjectInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (v.title.trim() === "") e.title = "作品名を入力してください";
  if (v.summary.trim() === "") e.summary = "概要を入力してください";
  if (!v.deploy_url.trim().startsWith("https://"))
    e.deploy_url = "https://で始まるURLを入力してください";
  if (v.repo_url.trim() !== "" && !GITHUB_URL.test(v.repo_url.trim()))
    e.repo_url = "https://github.com/持ち主/リポジトリ名 の形で入力してください";
  if (v.tag_ids.length === 0) e.tag_ids = "技術タグを1つ以上選んでください";
  return e;
}

/** S-06 作品の登録・編集 */
export function ProjectFormPage() {
  const { slug } = useParams();
  const editing = slug !== undefined;
  const navigate = useNavigate();
  const { data: tags } = useTags();
  const { data: current } = useProject(slug);
  const save = useSaveProject(slug);
  const [v, setV] = useState<ProjectInput>(empty);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  // 編集のときは、いまの内容を入れておく（一覧のタグは slug で返るので id に直す）
  useEffect(() => {
    if (!current || !tags) return;
    setV({
      title: current.title,
      summary: current.summary,
      description: current.description ?? "",
      deploy_url: current.deploy_url,
      preview_device: current.preview_device ?? "pc",
      repo_url: current.repo_url ?? "",
      tag_ids: tags.filter((t) => current.tags.some((c) => c.slug === t.slug)).map((t) => t.id),
      origin_type: current.origin.type,
      origin_label: current.origin.label ?? "",
      visibility: current.visibility,
    });
  }, [current, tags]);

  const set = <K extends keyof ProjectInput>(key: K, value: ProjectInput[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));
  const toggleTag = (id: string) =>
    set("tag_ids", v.tag_ids.includes(id) ? v.tag_ids.filter((t) => t !== id) : [...v.tag_ids, id]);

  const errors = { ...fieldErrors(save.error), ...localErrors };
  const alert =
    Object.keys(localErrors).length > 0 ? "入力内容を確認してください" : formMessage(save.error);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const found = checkProjectInput(v);
    setLocalErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      const saved = await save.mutateAsync(v);
      // 登録したら、続けてウィジェットを入れてもらう（S-06 → S-07）
      navigate(editing ? `/projects/${saved.slug}` : `/projects/${saved.slug}/widget`);
    } catch {
      // エラーは save.error から画面に出す
    }
  };

  if (editing && current && current.my_role === null) {
    return <p role="alert">この作品を編集できるのは、作品のメンバーだけです。</p>;
  }

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-extrabold">{editing ? "作品を編集する" : "作品を登録する"}</h1>
      <form onSubmit={onSubmit} className="card flex flex-col gap-7 p-5 sm:p-8" noValidate>
        <FormAlert message={alert} />
        <TextField
          label="作品名"
          required
          value={v.title}
          onChange={(e) => set("title", e.target.value)}
          error={errors.title}
        />
        <TextField
          label="概要"
          required
          value={v.summary}
          onChange={(e) => set("summary", e.target.value)}
          error={errors.summary}
          hint={`ひとことで、何ができる作品かを書きます（いま${v.summary.length}文字）`}
        />
        <TextField
          label="デプロイ先URL"
          type="url"
          required
          placeholder="https://"
          value={v.deploy_url}
          onChange={(e) => set("deploy_url", e.target.value)}
          error={errors.deploy_url}
        />

        <fieldset className="flex flex-col gap-1" aria-describedby="preview-device-hint">
          <legend className="font-bold">おもに使う画面</legend>
          <p id="preview-device-hint" className="text-sm text-gray-600">
            レビューする人がプラットフォームの中で作品を開いたとき、最初にこの大きさの画面で表示します。あとから切り替えることもできます
          </p>
          {(["pc", "mobile"] as const).map((d) => (
            <label key={d} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                className="h-5 w-5 accent-ink"
                name="preview_device"
                checked={v.preview_device === d}
                onChange={() => set("preview_device", d)}
              />
              {d === "pc" ? "パソコン" : "スマホ"}
            </label>
          ))}
          {errors.preview_device && <p className="text-sm text-danger">{errors.preview_device}</p>}
        </fieldset>
        <TextField
          label="GitHubリポジトリ"
          type="url"
          placeholder="https://github.com/持ち主/リポジトリ名"
          value={v.repo_url}
          onChange={(e) => set("repo_url", e.target.value)}
          error={errors.repo_url}
          hint="公開リポジトリのみ。入れると最終更新日を自動で取ります"
        />

        <div className="flex flex-col gap-1">
          <label htmlFor="description" className="font-bold">
            説明
          </label>
          <textarea
            id="description"
            rows={8}
            value={v.description}
            onChange={(e) => set("description", e.target.value)}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errors.description ? "description-error" : undefined}
            className="field"
          />
          {errors.description && (
            <p id="description-error" className="text-sm text-danger">
              {errors.description}
            </p>
          )}
        </div>

        <fieldset className="flex flex-col gap-2" aria-describedby="tags-error">
          <legend className="font-bold">
            技術タグ<FieldNote required>必須</FieldNote>
          </legend>
          <div className="flex flex-wrap gap-2">
            {(tags ?? []).map((t) => (
              <label
                key={t.id}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-gray-300 bg-white px-4 text-sm has-[:checked]:border-ink has-[:checked]:bg-note-light has-[:checked]:font-bold"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-ink"
                  checked={v.tag_ids.includes(t.id)}
                  onChange={() => toggleTag(t.id)}
                />
                {t.name}
              </label>
            ))}
          </div>
          {errors.tag_ids && (
            <p id="tags-error" className="text-sm text-danger">
              {errors.tag_ids}
            </p>
          )}
        </fieldset>

        <div className="flex flex-col gap-1">
          <label htmlFor="origin_type" className="font-bold">
            出どころ
          </label>
          <select
            id="origin_type"
            value={v.origin_type}
            onChange={(e) => set("origin_type", e.target.value as OriginType)}
            className="field"
          >
            {(Object.keys(originLabels) as OriginType[]).map((o) => (
              <option key={o} value={o}>
                {originLabels[o]}
              </option>
            ))}
          </select>
        </div>
        <TextField
          label="出どころの補足"
          value={v.origin_label}
          onChange={(e) => set("origin_label", e.target.value)}
          error={errors.origin_label}
          hint="例：第4回学内ハッカソン、〇〇演習"
        />

        <fieldset className="flex flex-col gap-1">
          <legend className="font-bold">公開設定</legend>
          {(["public", "private"] as const).map((vis) => (
            <label key={vis} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                className="h-5 w-5 accent-ink"
                name="visibility"
                checked={v.visibility === vis}
                onChange={() => set("visibility", vis)}
              />
              {vis === "public"
                ? "公開（だれでも見られます）"
                : "非公開（メンバーだけが見られます）"}
            </label>
          ))}
        </fieldset>

        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "保存しています" : editing ? "保存する" : "登録する"}
        </Button>
      </form>
    </section>
  );
}
