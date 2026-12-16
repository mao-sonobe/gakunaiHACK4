// session_uid とレビュー用トークン。トークンは URL から消してから使う（docs/06_widget.md の4章）
const TOKEN_KEY = "__fbp_t";
const UID_KEY = "__fbp_uid";

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function takeReviewToken(): string | null {
  const url = new URL(location.href);
  const fromUrl = url.searchParams.get("fbp_t");
  if (fromUrl) {
    url.searchParams.delete("fbp_t");
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    storage()?.setItem(TOKEN_KEY, fromUrl);
    return fromUrl;
  }
  return storage()?.getItem(TOKEN_KEY) ?? null;
}

export function sessionUid(): string {
  const s = storage();
  let uid = s?.getItem(UID_KEY);
  if (!uid) {
    uid = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    s?.setItem(UID_KEY, uid);
  }
  return uid;
}
