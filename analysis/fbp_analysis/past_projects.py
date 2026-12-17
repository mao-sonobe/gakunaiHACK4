"""学部の過去のハッカソン作品が、終わったあとも続いたかを調べる（#3、docs/00_overview.md の課題の裏付け）。

Nolteら（2020）と同じ測り方で、終了から6日、1か月、5か月たったあとにコミットがあるかを数える。
あわせて、最終コミット日、リポジトリが今も公開されているか、公開URLに今もアクセスできるかを調べる。

使い方：
    uv run python -m fbp_analysis.past_projects data/past_repos.csv data/past_projects_result.csv

入力のCSVの列：event（ハッカソンの名前）、ended_on（最終日、YYYY-MM-DD）、repo_url、deploy_url（なければ空）
GitHubのトークンは任意で、環境変数 GITHUB_TOKEN から読む（公開リポジトリの読み取りだけなので権限は付けない）。
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Protocol

import pandas as pd

from fbp_analysis.survival import INACTIVE_DAYS, Outcome, outcome

# Nolteら（2020）の測り方：終了からこの日数たったあとにコミットがあるか
CHECKPOINTS = {"after_6d": 6, "after_1m": 30, "after_5m": 150}
# 1作品で読むコミットの上限（100件×ページ数）。終了後のコミットだけを読むので、これで足りる
MAX_PAGES = 10
JST = timezone(timedelta(hours=9))

_REPO_RE = re.compile(r"^https?://github\.com/([A-Za-z0-9-]+)/([A-Za-z0-9._-]+?)(?:\.git)?/?$")


class GitHub(Protocol):
    def get(self, path: str) -> tuple[int, object]:
        """GitHub API の GET。ステータスと、JSONを読んだ中身を返す"""


class HttpGitHub:
    """urllib で GitHub REST API を呼ぶ"""

    def __init__(self, token: str | None = None, timeout: float = 15):
        self.token = token
        self.timeout = timeout

    def get(self, path: str) -> tuple[int, object]:
        req = urllib.request.Request("https://api.github.com" + path)
        req.add_header("Accept", "application/vnd.github+json")
        req.add_header("X-GitHub-Api-Version", "2022-11-28")
        req.add_header("User-Agent", "fbp-analysis")
        if self.token:
            req.add_header("Authorization", f"Bearer {self.token}")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                return res.status, json.loads(res.read() or b"null")
        except urllib.error.HTTPError as e:
            return e.code, None


def parse_repo_url(url: str) -> tuple[str, str] | None:
    """https://github.com/owner/name を (owner, name) にする。GitHub以外や形が違うものは None"""
    m = _REPO_RE.match(url.strip())
    return (m.group(1), m.group(2)) if m else None


def commit_dates(
    gh: GitHub, owner: str, name: str, since: date | None = None, max_pages: int = MAX_PAGES, per_page: int = 100
) -> list[date] | None:
    """既定のブランチのコミットの日（日本時間）。新しい順に読む。リポジトリが見つからないか非公開なら None"""
    dates: set[date] = set()
    # since は日本時間のその日の0時から
    query = f"?per_page={per_page}" + (f"&since={since.isoformat()}T00:00:00%2B09:00" if since else "")
    for page in range(1, max_pages + 1):
        status, body = gh.get(f"/repos/{owner}/{name}/commits{query}&page={page}")
        if status == 404 and page == 1:
            return None
        if status == 409:  # 空のリポジトリ
            return []
        if status != 200 or not isinstance(body, list):
            raise RuntimeError(f"GitHub API {status}: {owner}/{name}")
        for c in body:
            raw = (((c or {}).get("commit") or {}).get("committer") or {}).get("date")
            if isinstance(raw, str):
                dates.add(datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(JST).date())
        if len(body) < per_page:
            break
    return sorted(dates)


def check_url(url: str, timeout: float = 15) -> bool | None:
    """公開URLに今もアクセスできるか。URLがなければ None"""
    if not url.strip():
        return None
    req = urllib.request.Request(url.strip(), method="GET", headers={"User-Agent": "fbp-analysis"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status < 400
    except (urllib.error.URLError, TimeoutError, ValueError):
        return False


@dataclass(frozen=True)
class PastProject:
    event: str
    ended_on: date
    repo_url: str
    deploy_url: str


def investigate(
    p: PastProject,
    gh: GitHub,
    as_of: date,
    url_check: Callable[[str], bool | None] = check_url,
) -> dict[str, object]:
    """1作品分を調べて、表の1行にする"""
    row: dict[str, object] = {
        "event": p.event,
        "ended_on": p.ended_on.isoformat(),
        "repo_url": p.repo_url,
        "repo_public": None,
        "last_commit_on": None,
        **{k: None for k in CHECKPOINTS},
        "duration_days": None,
        "stopped": None,
        "site_reachable": url_check(p.deploy_url),
        "note": "",
    }
    parsed = parse_repo_url(p.repo_url)
    if parsed is None:
        row["note"] = "GitHubのリポジトリのURLではありません"
        return row
    # 終了の日からあとのコミットだけを読む（ハッカソン中のコミットが多い作品でも上限に当たらないように）
    dates = commit_dates(gh, *parsed, since=p.ended_on)
    if dates is None:
        row["repo_public"] = False
        row["note"] = "リポジトリが見つからないか、非公開です"
        return row
    row["repo_public"] = True
    if dates:
        row["last_commit_on"] = dates[-1].isoformat()
    else:
        # 終了後にコミットがなければ、いちばん新しいコミット（終了より前）を1件だけ読む
        latest = commit_dates(gh, *parsed, max_pages=1, per_page=1)
        row["last_commit_on"] = latest[-1].isoformat() if latest else None
    for key, days in CHECKPOINTS.items():
        # まだその日数たっていなければ分からない（None）
        threshold = p.ended_on + timedelta(days=days)
        row[key] = None if as_of < threshold else any(d >= threshold for d in dates)
    o: Outcome = outcome(p.ended_on, dates, as_of, INACTIVE_DAYS)
    row["duration_days"] = o.duration_days
    row["stopped"] = o.stopped
    return row


def load_past_projects(path: str | Path) -> list[PastProject]:
    df = pd.read_csv(path, dtype=str, keep_default_na=False)
    missing = [c for c in ("event", "ended_on", "repo_url") if c not in df.columns]
    if missing:
        raise ValueError(f"列が足りません: {', '.join(missing)}")
    return [
        PastProject(r["event"], date.fromisoformat(r["ended_on"]), r["repo_url"], r.get("deploy_url", ""))
        for r in df.to_dict("records")
    ]


def summarize(result: pd.DataFrame) -> pd.DataFrame:
    """ハッカソンごとに、6日・1か月・5か月後もコミットがある割合などをまとめる（発表用の表）"""
    def rate(s: pd.Series) -> str:
        known = s.dropna()
        return "—" if known.empty else f"{int(known.sum())}/{len(known)}（{known.mean():.0%}）"

    groups = list(result.groupby("event", sort=False)) + [("合計", result)]
    return pd.DataFrame(
        [
            {
                "ハッカソン": name,
                "作品数": len(g),
                "6日後もコミット": rate(g["after_6d"]),
                "1か月後もコミット": rate(g["after_1m"]),
                "5か月後もコミット": rate(g["after_5m"]),
                "リポジトリが公開のまま": rate(g["repo_public"]),
                "公開URLにアクセスできる": rate(g["site_reachable"]),
            }
            for name, g in groups
        ]
    )


def main(argv: list[str]) -> None:
    if len(argv) != 3:
        print("使い方: python -m fbp_analysis.past_projects 入力.csv 出力.csv", file=sys.stderr)
        sys.exit(2)
    gh = HttpGitHub(os.environ.get("GITHUB_TOKEN") or None)
    today = datetime.now(JST).date()
    rows = []
    for p in load_past_projects(argv[1]):
        try:
            rows.append(investigate(p, gh, today))
        except RuntimeError as e:
            print(f"取得できませんでした（あとでもう一度）: {p.repo_url}: {e}", file=sys.stderr)
    result = pd.DataFrame(rows)
    if "duration_days" in result:
        result["duration_days"] = result["duration_days"].astype("Int64")  # 分からない作品があっても整数のまま
    Path(argv[2]).parent.mkdir(parents=True, exist_ok=True)
    result.to_csv(argv[2], index=False)
    print(summarize(result).to_string(index=False))
    print(f"\n{argv[2]} に書き出しました（{today.isoformat()}時点）")


if __name__ == "__main__":
    main(sys.argv)
