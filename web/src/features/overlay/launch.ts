import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import { useMe } from "../auth/useAuth";
import { frameUrl } from "./frame";
import { canUseMiniWindow, openMiniWindow } from "./miniWindow";
import { shareThisTab } from "./useTabShot";

/**
 * レビューを始めたときに用意したもの。ブラウザは、押した操作の中でしか共有や小窓を許さないので、
 * 押した画面で用意して、S-19の画面へ渡す
 */
export interface Launch {
  slug: string;
  mode: "frame" | "mini";
  stream: MediaStream | null;
  shareError: string | null;
  pip: Window | null;
  /** 開けた作品のタブ（ポップアップを許可している人だけ、押さずに開ける）。戻るときに閉じる */
  work: Window | null;
}

let pending: Launch | null = null;

/** 渡されたものを見る。StrictModeで2回呼ばれても同じものを返すよう、ここでは消さない */
export function peekLaunch(slug: string): Launch | null {
  return pending?.slug === slug ? pending : null;
}

export function clearLaunch(slug: string) {
  if (pending?.slug === slug) pending = null;
}

const frameKey = (slug: string) => ["frame-check", slug];
const fetchFrame = async (slug: string) =>
  (await api.get<{ frameable: boolean | null }>(`/projects/${slug}/frame-check`)).data.frameable;

/** 作品を枠に出せるか。trueは出せる、falseは出せない、nullは分からない */
export function useFrameCheck(slug: string, deployUrl: string | undefined, enabled = true) {
  return useQuery({
    queryKey: frameKey(slug),
    queryFn: () => (deployUrl && frameUrl(deployUrl) === null ? false : fetchFrame(slug)),
    enabled: enabled && deployUrl !== undefined,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
}

/** 押してからブラウザが許してくれる時間（5秒）に収まるよう、待つのは少しだけにする */
const CHECK_WAIT_MS = 2500;

interface Target {
  slug: string;
  deploy_url: string;
}

/**
 * 「レビューする」を押したら、その場で始められる状態にする（docs/05_screens.md の S-19）。
 * 小窓が使えるパソコンは、小窓を開いて作品のページへ。使えなければ、同じタブの枠で
 */
export function useReviewLauncher(project: Target) {
  const { data: user } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  const prefetch = () => {
    // 小窓が使えるパソコンは、枠に出せるかを調べなくてよい
    if (!user || canUseMiniWindow() || frameUrl(project.deploy_url) === null) return;
    void qc.prefetchQuery({
      queryKey: frameKey(project.slug),
      queryFn: () => fetchFrame(project.slug),
      staleTime: 10 * 60 * 1000,
    });
  };

  const start = async () => {
    if (!user) {
      navigate("/login", { state: { from: location.pathname + location.search } });
      return;
    }
    // 小窓が使えるパソコンは、作品のページ（ふつうのタブ）で使ってもらう（docs/05_screens.md の S-19）
    if (canUseMiniWindow()) {
      const pip = await openMiniWindow().catch(() => null);
      // 小窓を開くと、押した操作は使い切る。ポップアップを許可している人なら、それでも作品のタブを開ける。
      // 止められたら null が返るので、小窓の「作品を開く」で開いてもらう
      // opener は切らない。切ると、ほかのサイトのタブをこちらから閉じられなくなる（小窓の「patch note」で閉じる）
      const work = pip ? window.open(project.deploy_url, "_blank") : null;
      pending = {
        slug: project.slug,
        mode: "mini",
        stream: null,
        shareError: null,
        pip,
        work,
      };
      navigate(`/projects/${project.slug}/try`);
      return;
    }
    let frameable: boolean | null | undefined =
      frameUrl(project.deploy_url) === null
        ? false
        : qc.getQueryData<boolean | null>(frameKey(project.slug));
    if (frameable === undefined) {
      frameable = await Promise.race([
        qc.fetchQuery({
          queryKey: frameKey(project.slug),
          queryFn: () => fetchFrame(project.slug),
        }),
        new Promise<null>((r) => setTimeout(() => r(null), CHECK_WAIT_MS)),
      ]).catch(() => null);
    }
    // 小窓が使えないとき（スマートフォンなど）は、枠の形。分からないときは、枠に出してみる
    const shared = frameable === false ? { stream: null, error: null } : await shareThisTab();
    pending = {
      slug: project.slug,
      mode: "frame",
      stream: shared.stream,
      shareError: shared.error,
      pip: null,
      work: null,
    };
    navigate(`/projects/${project.slug}/try`);
  };

  return { start, prefetch };
}
