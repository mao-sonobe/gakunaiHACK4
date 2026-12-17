from datetime import date, timedelta

import pandas as pd
import pytest

from fbp_analysis.survival import (
    Gap,
    Outcome,
    build_survival_table,
    kaplan_meier,
    load_projects_activity,
    logrank,
    outcome,
    parse_dates,
    review_group,
    silence_gaps,
    stall_risk,
    suggest_reminder_day,
    survival_at,
)

START = date(2026, 12, 1)


def d(n: int) -> date:
    """開始から n 日目"""
    return START + timedelta(days=n)


class TestOutcome:
    def test_まだ30日たっていなければ打ち切り(self):
        assert outcome(START, [d(5), d(20)], as_of=d(40)) == Outcome(40, False)

    def test_最後の活動から30日たったら最後の活動の日に止まった(self):
        assert outcome(START, [d(5), d(20)], as_of=d(50)) == Outcome(20, True)

    def test_ちょうど30日あいたら止まったとみなす(self):
        assert outcome(START, [d(10), d(40)], as_of=d(45)) == Outcome(10, True)

    def test_29日のあいだなら続いている(self):
        assert outcome(START, [d(10), d(39)], as_of=d(45)) == Outcome(45, False)

    def test_再開しても最初に止まった日で数える(self):
        assert outcome(START, [d(3), d(60), d(61)], as_of=d(70)) == Outcome(3, True)

    def test_活動がなくても開始の日は活動として数える(self):
        assert outcome(START, [], as_of=d(30)) == Outcome(0, True)
        assert outcome(START, [], as_of=d(29)) == Outcome(29, False)

    def test_開始より前と分析する日より後の活動は見ない(self):
        # ハッカソン中のコミット（開始より前）と、分析した日より後のコミットは数えない
        assert outcome(START, [d(-3), d(100)], as_of=d(31)) == Outcome(0, True)

    def test_分析する日が開始より前ならエラー(self):
        with pytest.raises(ValueError):
            outcome(START, [], as_of=d(-1))


def test_日付の並びを読む():
    assert parse_dates("2026-12-05; 2026-12-01;2026-12-05") == [date(2026, 12, 1), date(2026, 12, 5)]
    assert parse_dates("") == []


def test_レビューの数の群():
    assert [review_group(n) for n in (0, 1, 2, 3, 10)] == ["0件", "1〜2件", "1〜2件", "3件以上", "3件以上"]


def project(pid: str, activity: list[int], reviews: list[int] = (), logs: list[int] = ()) -> dict:
    return {
        "project_id": pid,
        "started_on": START,
        "origin": "personal",
        "tag_count": 3,
        "member_count": 2,
        "activity_dates": [d(n) for n in activity],
        "review_dates": [d(n) for n in reviews],
        "update_log_dates": [d(n) for n in logs],
    }


class TestSurvivalTable:
    def test_レビューと更新ログはランドマークまでの分だけ数える(self):
        df = pd.DataFrame([project("a", [5, 20, 40], reviews=[2, 13, 14, 30], logs=[20])])
        row = build_survival_table(df, as_of=d(60)).iloc[0]
        assert row["reviews_by_landmark"] == 2  # 14日目のものは入れない
        assert row["review_group"] == "1〜2件"
        assert row["wrote_update_log"] == "書いていない"  # 20日目の更新ログは後から
        assert bool(row["in_landmark"]) is True

    def test_ランドマークより前に止まった作品は群の比較から外す(self):
        df = pd.DataFrame([project("a", [3], reviews=[1]), project("b", [], reviews=[])])
        table = build_survival_table(df, as_of=d(10))
        # a は3日目まで動いて、10日目の時点では打ち切り（10日）。b も打ち切り（10日）
        assert table["in_landmark"].tolist() == [False, False]


def test_全体の生存曲線():
    df = pd.DataFrame([project("a", [10], ), project("b", [5, 30, 50]), project("c", [])])
    table = build_survival_table(df, as_of=d(60))
    kmf = kaplan_meier(table)["全体"]
    # c は0日目、a は10日目に止まり、b は60日目で打ち切り
    assert survival_at(kmf, 0) == pytest.approx(2 / 3)
    assert survival_at(kmf, 10) == pytest.approx(1 / 3)
    assert survival_at(kmf, 59) == pytest.approx(1 / 3)


def test_群ごとの生存曲線とログランク検定():
    rows = [project(f"r{i}", list(range(0, 80, 7)), reviews=[1, 2]) for i in range(5)]
    rows += [project(f"n{i}", [15 + i]) for i in range(5)]
    table = build_survival_table(pd.DataFrame(rows), as_of=d(90))
    fitted = kaplan_meier(table, "received_review")
    assert set(fitted) == {"受け取った", "受け取っていない"}
    assert survival_at(fitted["受け取った"], 80) == pytest.approx(1.0)
    assert survival_at(fitted["受け取っていない"], 30) == pytest.approx(0.0)
    res = logrank(table, "received_review")
    assert res is not None and res.groups == 2 and res.p_value < 0.05


def test_群が1つしかなければ検定しない():
    table = build_survival_table(pd.DataFrame([project("a", [1]), project("b", [2])]), as_of=d(60))
    assert logrank(table, "received_review") is None


def test_CSVを読む(tmp_path):
    p = tmp_path / "projects_activity.csv"
    p.write_text(
        "project_id,started_on,origin,tag_count,member_count,activity_dates,review_dates,update_log_dates\n"
        "p1,2026-12-01,hackathon,3,2,2026-12-02;2026-12-10,2026-12-03,\n",
        encoding="utf-8",
    )
    df = load_projects_activity(p)
    assert df.loc[0, "started_on"] == date(2026, 12, 1)
    assert df.loc[0, "activity_dates"] == [date(2026, 12, 2), date(2026, 12, 10)]
    assert df.loc[0, "update_log_dates"] == []


def test_列が足りないCSVはエラー(tmp_path):
    p = tmp_path / "bad.csv"
    p.write_text("project_id,started_on\np1,2026-12-01\n", encoding="utf-8")
    with pytest.raises(ValueError, match="列が足りません"):
        load_projects_activity(p)


class TestSilenceGaps:
    def test_活動のあいだと最後の続いている期間を並べる(self):
        assert silence_gaps(START, [d(5), d(40)], as_of=d(50)) == [Gap(5, True), Gap(35, True), Gap(10, False)]

    def test_分析する日に活動があれば続いている期間はない(self):
        assert silence_gaps(START, [d(5)], as_of=d(5)) == [Gap(5, True)]

    def test_開始より前と分析する日より後の活動は見ない(self):
        assert silence_gaps(START, [d(-3), d(4), d(30)], as_of=d(10)) == [Gap(4, True), Gap(6, False)]

    def test_分析する日が開始より前ならエラー(self):
        with pytest.raises(ValueError):
            silence_gaps(START, [], as_of=d(-1))


def _df(rows):
    return pd.DataFrame(
        [{"started_on": START, "activity_dates": a} for a in rows],
    )


class TestStallRisk:
    def test_打ち切りがなければ割合そのもの(self):
        # 期間：5日と10日（活動で終わった）、35日と30日（止まった）。分析する日に両方とも活動があり、続いている期間はない
        df = _df([[d(5), d(40)], [d(10), d(40)]])
        risk = stall_risk(df, as_of=d(40)).set_index("silent_days")
        # 1日目：4つとも続いていて、そのうち2つが止まる
        assert risk.loc[1, "gaps"] == 4
        assert risk.loc[1, "stall_risk"] == pytest.approx(0.5)
        # 6日目：5日で終わった1つを除く3つのうち2つ
        assert risk.loc[6, "gaps"] == 3
        assert risk.loc[6, "stall_risk"] == pytest.approx(2 / 3)
        # 11日目：残りは止まった2つだけ
        assert risk.loc[11, "gaps"] == 2
        assert risk.loc[11, "stall_risk"] == pytest.approx(1.0)

    def test_まだ続いている期間は打ち切りとして数える(self):
        # 1つ目：5日（終わった）、35日（止まった）、10日（続いている）
        # 2つ目：30日（止まった）、20日（続いている）
        df = _df([[d(5), d(40)], [d(30)]])
        risk = stall_risk(df, as_of=d(50)).set_index("silent_days")
        assert risk.loc[1, "gaps"] == 5
        # 続いている期間を外して数えると 2/3 だが、打ち切りとして数えると 4/5
        assert risk.loc[1, "stall_risk"] == pytest.approx(0.8)
        assert risk.loc[6, "gaps"] == 4
        assert risk.loc[6, "stall_risk"] == pytest.approx(1.0)

    def test_30日まで見えている期間がなければ割合を出さない(self):
        # 1つ目：5日（終わった）、15日（続いている）。2つ目：20日（続いている）
        df = _df([[d(5)], []])
        risk = stall_risk(df, as_of=d(20)).set_index("silent_days")
        assert risk.loc[1, "gaps"] == 3
        assert risk.loc[6, "gaps"] == 2
        assert risk.loc[16, "gaps"] == 1
        assert risk["stall_risk"].isna().all()

    def test_日数の行がそろっている(self):
        risk = stall_risk(_df([[d(5)]]), as_of=d(60))
        assert list(risk["silent_days"]) == list(range(1, 30))


class TestSuggestReminderDay:
    def test_割合が目安を超える一番短い日数(self):
        risk = pd.DataFrame(
            {"silent_days": [1, 2, 3, 4], "gaps": [30, 20, 12, 8], "stall_risk": [0.2, 0.4, 0.6, 0.9]}
        )
        assert suggest_reminder_day(risk) == 3

    def test_数が少ない日は使わない(self):
        risk = pd.DataFrame({"silent_days": [1, 2], "gaps": [30, 9], "stall_risk": [0.2, 0.9]})
        assert suggest_reminder_day(risk) is None
