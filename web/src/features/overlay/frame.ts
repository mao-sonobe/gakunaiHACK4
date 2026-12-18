const isLocal = (host: string) => host === "localhost" || host === "127.0.0.1";

/**
 * 作品を枠の中に出すときのURL。httpの作品は、ブラウザがhttpsの画面の中に出さないのでnull
 * （この画面も作品も手元のhttpで動かしている確かめでは出す）。
 * Streamlitは、embed=trueを付けないと枠の中に出ない
 */
export function frameUrl(deployUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(deployUrl);
  } catch {
    return null;
  }
  const local =
    url.protocol === "http:" &&
    location.protocol === "http:" &&
    isLocal(url.hostname) &&
    isLocal(location.hostname);
  if (url.protocol !== "https:" && !local) return null;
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
