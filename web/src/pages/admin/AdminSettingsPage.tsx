import { useState, type FormEvent } from "react";
import type { AdminSetting } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useAdminSettings, useSaveSettings } from "../../features/admin/useAdmin";
import { fieldErrors, formMessage } from "../../lib/errors";
import { AdminLayout } from "./AdminLayout";

const optionLabels: Record<string, string> = {
  all_after_one: "1件書けば、届いたレビューがすべて読める",
  one_for_one: "1件書くごとに、1件読める",
};

/** S-18 運営：設定。回数や日数を変える */
export function AdminSettingsPage() {
  const { data, isPending, error } = useAdminSettings();
  return (
    <AdminLayout title="設定">
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error || !data ? (
        <FormAlert message={formMessage(error) ?? "設定を読み込めませんでした。"} />
      ) : (
        <SettingsForm key={JSON.stringify(data)} settings={data} />
      )}
    </AdminLayout>
  );
}

function SettingsForm({ settings }: { settings: AdminSetting[] }) {
  const [values, setValues] = useState<Record<string, AdminSetting["value"]>>(() =>
    Object.fromEntries(settings.map((s) => [s.key, s.value])),
  );
  const [saved, setSaved] = useState(false);
  const save = useSaveSettings();
  const errors = fieldErrors(save.error);

  const changed = Object.fromEntries(
    settings.filter((s) => values[s.key] !== s.value).map((s) => [s.key, values[s.key]]),
  );

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (Object.keys(changed).length === 0) return;
    setSaved(false);
    try {
      await save.mutateAsync(changed);
      setSaved(true);
    } catch {
      // エラーは欄の下に出す
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-2xl flex-col gap-6">
      <FormAlert message={Object.keys(errors).length > 0 ? null : formMessage(save.error)} />
      <div className="card divide-y divide-gray-200">
        {settings.map((s) => (
          <SettingField
            key={s.key}
            setting={s}
            value={values[s.key]}
            error={errors[s.key]}
            onChange={(v) => {
              setSaved(false);
              setValues((cur) => ({ ...cur, [s.key]: v }));
            }}
          />
        ))}
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={save.isPending || Object.keys(changed).length === 0}>
          保存する
        </Button>
        <p aria-live="polite" className="text-sm text-gray-600">
          {saved
            ? "保存しました"
            : Object.keys(changed).length > 0
              ? `${Object.keys(changed).length}件を変えています`
              : ""}
        </p>
      </div>
    </form>
  );
}

function SettingField({
  setting: s,
  value,
  error,
  onChange,
}: {
  setting: AdminSetting;
  value: AdminSetting["value"];
  error?: string;
  onChange: (v: AdminSetting["value"]) => void;
}) {
  const id = `setting-${s.key}`;
  const errId = `${id}-error`;
  const describedBy = error ? errId : undefined;
  return (
    <div className="flex flex-col gap-2 px-5 py-4">
      {s.type === "bool" ? (
        <label className="flex min-h-11 items-center gap-3 font-bold">
          <input
            id={id}
            type="checkbox"
            className="h-5 w-5 accent-ink"
            checked={value === true}
            aria-describedby={describedBy}
            onChange={(e) => onChange(e.target.checked)}
          />
          {s.label}
        </label>
      ) : (
        <>
          <label htmlFor={id} className="font-bold">
            {s.label}
          </label>
          {s.type === "enum" ? (
            <select
              id={id}
              className="field"
              value={String(value ?? "")}
              aria-describedby={describedBy}
              onChange={(e) => onChange(e.target.value)}
            >
              {(s.options ?? []).map((o) => (
                <option key={o} value={o}>
                  {optionLabels[o] ?? o}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex items-center gap-3">
              <input
                id={id}
                type="number"
                inputMode="numeric"
                className="field w-32"
                min={s.min}
                max={s.max}
                value={value === null ? "" : String(value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
                // 空や小数のときは文字のまま送り、サーバーに誤りを返してもらう
                onChange={(e) => {
                  const n = Number(e.target.value);
                  onChange(e.target.value !== "" && Number.isInteger(n) ? n : e.target.value);
                }}
              />
              <span className="text-sm text-gray-600">
                {s.min}〜{s.max}
              </span>
            </div>
          )}
        </>
      )}
      {error && (
        <p id={errId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
