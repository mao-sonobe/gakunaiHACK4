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

/**
 * S-19 で付箋を貼れるか。小窓の形なら作品を新しいタブで開き、枠に出せない作品でも、
 * 場所なしの付箋なら書けるので、httpとhttpsの作品はどれも使える
 */
export function canTry(deployUrl: string): boolean {
  return /^https?:\/\//.test(deployUrl);
}
