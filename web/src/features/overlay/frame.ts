/**
 * 作品を枠の中に出すときのURL。httpの作品は、ブラウザがhttpsの画面の中に出さないのでnull。
 * Streamlitは、embed=trueを付けないと枠の中に出ない
 */
export function frameUrl(deployUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(deployUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.hostname.endsWith(".streamlit.app")) url.searchParams.set("embed", "true");
  return url.toString();
}
