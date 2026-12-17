from datetime import date, timedelta

import pandas as pd
import pytest

from fbp_analysis.past_projects import (
    PastProject,
    commit_dates,
    investigate,
    load_past_projects,
    parse_repo_url,
    summarize,
)

END = date(2026, 6, 1)


def iso(d: date) -> str:
    # 日本時間の昼（UTCの3時）にコミットしたことにする
    return f"{d.isoformat()}T03:00:00Z"


class FakeGitHub:
    """GitHub API の偽物。since より前のコミットは返さない（本物と同じ）"""

    def __init__(self, repos: dict[str, list[date] | None]):
        self.repos = repos
        self.paths: list[str] = []

    def get(self, path: str):
        self.paths.append(path)
        repo = path.split("/commits")[0].removeprefix("/repos/")
        commits = self.repos.get(repo)
        if commits is None:
            return 404, None
        if commits == []:
            return 409, None
        query = dict(kv.split("=", 1) for kv in path.split("?", 1)[1].split("&"))
        since = date.fromisoformat(query["since"][:10]) if "since" in query else None
        per_page, page = int(query["per_page"]), int(query["page"])
        newest_first = sorted((d for d in commits if since is None or d >= since), reverse=True)
        chunk = newest_first[(page - 1) * per_page : page * per_page]
        return 200, [{"commit": {"committer": {"date": iso(d)}}} for d in chunk]


def no_url_check(url: str):
    return None


def test_リポジトリのURLを読む():
    assert parse_repo_url("https://github.com/mao/ofukuro") == ("mao", "ofukuro")
    assert parse_repo_url("https://github.com/mao/ofukuro.git/") == ("mao", "ofukuro")
    assert parse_repo_url("https://gitlab.com/mao/ofukuro") is None
    assert parse_repo_url("https://github.com/mao") is None


def test_コミットの日は日本時間で数える():
    gh = FakeGitHub({})
    gh.get = lambda path: (200, [{"commit": {"committer": {"date": "2026-06-01T16:00:00Z"}}}])
    assert commit_dates(gh, "a", "b") == [date(2026, 6, 2)]  # UTCの16時は日本時間の翌日1時


def test_100件を超えるとページをめくる():
    many = [END + timedelta(days=i % 200) for i in range(250)]
    gh = FakeGitHub({"a/b": many})
    assert len(commit_dates(gh, "a", "b", since=END)) == 200
    assert sum("/commits" in p for p in gh.paths) == 3


class TestInvestigate:
    def test_6日後と1か月後はあり5か月後はない(self):
        gh = FakeGitHub({"a/b": [END - timedelta(days=1), END + timedelta(days=7), END + timedelta(days=35)]})
        row = investigate(PastProject("第3回", END, "https://github.com/a/b", ""), gh, as_of=END + timedelta(days=200), url_check=no_url_check)
        assert row["repo_public"] is True
        assert row["last_commit_on"] == (END + timedelta(days=35)).isoformat()
        assert (row["after_6d"], row["after_1m"], row["after_5m"]) == (True, True, False)
        # 7日目と35日目のあいだは28日なので続いていて、35日目から30日以上なにもないので止まった
        assert (row["duration_days"], row["stopped"]) == (35, True)

    def test_まだその日数たっていなければ分からない(self):
        gh = FakeGitHub({"a/b": [END + timedelta(days=10)]})
        row = investigate(PastProject("第4回", END, "https://github.com/a/b", ""), gh, as_of=END + timedelta(days=20), url_check=no_url_check)
        assert (row["after_6d"], row["after_1m"], row["after_5m"]) == (True, None, None)
        assert row["stopped"] is False

    def test_終了後にコミットがなければ最新のコミットを1件だけ読む(self):
        gh = FakeGitHub({"a/b": [END - timedelta(days=3), END - timedelta(days=1)]})
        row = investigate(PastProject("第3回", END, "https://github.com/a/b", ""), gh, as_of=END + timedelta(days=200), url_check=no_url_check)
        assert row["last_commit_on"] == (END - timedelta(days=1)).isoformat()
        assert (row["after_6d"], row["after_1m"], row["after_5m"]) == (False, False, False)
        assert (row["duration_days"], row["stopped"]) == (0, True)
        assert "per_page=1&" in gh.paths[-1]

    def test_非公開や削除されたリポジトリ(self):
        row = investigate(PastProject("第3回", END, "https://github.com/a/gone", "https://x.example"), FakeGitHub({}), as_of=END, url_check=lambda u: False)
        assert row["repo_public"] is False
        assert row["site_reachable"] is False
        assert row["after_6d"] is None
        assert "非公開" in row["note"]

    def test_GitHub以外のURL(self):
        row = investigate(PastProject("第3回", END, "https://example.com/x", ""), FakeGitHub({}), as_of=END, url_check=no_url_check)
        assert row["repo_public"] is None
        assert "GitHub" in row["note"]


def test_ハッカソンごとの表():
    result = pd.DataFrame(
        [
            {"event": "第3回", "after_6d": True, "after_1m": False, "after_5m": False, "repo_public": True, "site_reachable": True},
            {"event": "第3回", "after_6d": False, "after_1m": False, "after_5m": False, "repo_public": True, "site_reachable": None},
            {"event": "第4回", "after_6d": True, "after_1m": None, "after_5m": None, "repo_public": False, "site_reachable": False},
        ]
    )
    table = summarize(result)
    assert table["ハッカソン"].tolist() == ["第3回", "第4回", "合計"]
    assert table.loc[0, "6日後もコミット"] == "1/2（50%）"
    assert table.loc[1, "5か月後もコミット"] == "—"
    assert table.loc[2, "公開URLにアクセスできる"] == "1/2（50%）"


def test_入力のCSVを読む(tmp_path):
    p = tmp_path / "past_repos.csv"
    p.write_text("event,ended_on,repo_url,deploy_url\n第3回,2026-06-01,https://github.com/a/b,\n", encoding="utf-8")
    assert load_past_projects(p) == [PastProject("第3回", date(2026, 6, 1), "https://github.com/a/b", "")]
    bad = tmp_path / "bad.csv"
    bad.write_text("event,repo_url\nx,y\n", encoding="utf-8")
    with pytest.raises(ValueError, match="ended_on"):
        load_past_projects(bad)
