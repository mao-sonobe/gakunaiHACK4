"""作品の継続度の生存分析（docs/10_analytics.md の3章）。

運営が書き出した`projects_activity`のCSV（10_analytics.md の7章）を読み、
作品ごとの「続いた日数」と「止まったかどうか」に直して、カプラン・マイヤー法とログランク検定で比べる。
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
from lifelines import KaplanMeierFitter
from lifelines.statistics import multivariate_logrank_test

# 10_analytics.md の3.1：最後の活動から30日なにもなければ止まったとみなす
INACTIVE_DAYS = 30
# 3.2：レビューの数と更新ログは、開始からこの日数までの分で群を分ける（3.3の注意を参照）
LANDMARK_DAYS = 14

DATE_LIST_COLUMNS = ("activity_dates", "review_dates", "update_log_dates")
REQUIRED_COLUMNS = ("project_id", "started_on", "origin", "tag_count", "member_count", *DATE_LIST_COLUMNS)


@dataclass(frozen=True)
class Outcome:
    """1作品の生存分析の結果。duration_days は開始から止まった日（または打ち切りの日）までの日数"""

    duration_days: int
    stopped: bool


def load_projects_activity(path: str | Path) -> pd.DataFrame:
    """`projects_activity`のCSVを読む。日付の並び（`;`区切り）は日付のリストにする"""
    df = pd.read_csv(path, dtype={"project_id": str, "origin": str}, keep_default_na=False)
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"projects_activity に列が足りません: {', '.join(missing)}")
    df["started_on"] = pd.to_datetime(df["started_on"]).dt.date
    for col in DATE_LIST_COLUMNS:
        df[col] = df[col].map(parse_dates)
    return df


def parse_dates(value: str) -> list[date]:
    """'2026-12-01;2026-12-05' を日付のリストにする。空なら空のリスト"""
    return sorted({date.fromisoformat(v.strip()) for v in str(value).split(";") if v.strip()})


def outcome(started_on: date, activity_dates: list[date], as_of: date, inactive_days: int = INACTIVE_DAYS) -> Outcome:
    """3.1の定義で、続いた日数と止まったかどうかを決める。

    - 開始の日も活動した日として数える（登録した日、ハッカソンの最終日は手を動かしている）
    - 開始より前の活動と、分析する日より後の活動は見ない
    - 活動と活動のあいだが inactive_days 以上あいたら、その前の活動の日に止まったとする。
      あとで再開しても、最初に止まった日で数える（再開は別に数える）
    - 分析する日の時点で、最後の活動から inactive_days たっていなければ打ち切り
    """
    if as_of < started_on:
        raise ValueError("分析する日が開始の日より前です")
    days = sorted({d for d in activity_dates if started_on <= d <= as_of} | {started_on})
    for prev, nxt in zip(days, days[1:]):
        if (nxt - prev).days >= inactive_days:
            return Outcome((prev - started_on).days, True)
    last = days[-1]
    if (as_of - last).days >= inactive_days:
        return Outcome((last - started_on).days, True)
    return Outcome((as_of - started_on).days, False)


def review_group(review_count: int) -> str:
    """3.2の群：0件、1〜2件、3件以上"""
    if review_count <= 0:
        return "0件"
    if review_count <= 2:
        return "1〜2件"
    return "3件以上"


def build_survival_table(
    df: pd.DataFrame,
    as_of: date,
    inactive_days: int = INACTIVE_DAYS,
    landmark_days: int = LANDMARK_DAYS,
) -> pd.DataFrame:
    """作品ごとに、続いた日数、止まったか、群を1行にまとめる。

    レビューの数と更新ログは、開始から landmark_days 日までに起きた分だけで数える。
    長く続いた作品ほどレビューが集まりやすいので、全期間で数えると「レビューが多いと続く」が
    見かけ上できてしまう（不死時間バイアス）。そのため、landmark_days 日より前に止まった作品と、
    まだ landmark_days 日たっていない作品は、群の比較（in_landmark が False）から外す。
    """
    rows = []
    for r in df.itertuples(index=False):
        o = outcome(r.started_on, r.activity_dates, as_of, inactive_days)
        cutoff = r.started_on + timedelta(days=landmark_days)
        reviews = sum(1 for d in r.review_dates if r.started_on <= d < cutoff)
        wrote_log = any(r.started_on <= d < cutoff for d in r.update_log_dates)
        rows.append(
            {
                "project_id": r.project_id,
                "origin": r.origin,
                "tag_count": int(r.tag_count),
                "member_count": int(r.member_count),
                "duration_days": o.duration_days,
                "stopped": o.stopped,
                "in_landmark": o.duration_days >= landmark_days,
                "reviews_by_landmark": reviews,
                "review_group": review_group(reviews),
                "received_review": "受け取った" if reviews > 0 else "受け取っていない",
                "wrote_update_log": "書いた" if wrote_log else "書いていない",
            }
        )
    return pd.DataFrame(rows)


def kaplan_meier(table: pd.DataFrame, group_column: str | None = None) -> dict[str, KaplanMeierFitter]:
    """群ごとにカプラン・マイヤー法で当てはめる。group_column を省くと全体を1本で"""
    if table.empty:
        return {}
    groups = [("全体", table)] if group_column is None else list(table.groupby(group_column, sort=True))
    fitted = {}
    for name, g in groups:
        kmf = KaplanMeierFitter(label=f"{name}（{len(g)}作品）")
        kmf.fit(g["duration_days"], event_observed=g["stopped"])
        fitted[str(name)] = kmf
    return fitted


def survival_at(kmf: KaplanMeierFitter, day: int) -> float:
    """day 日目まで続いている作品の割合（生存曲線の値）"""
    return float(kmf.survival_function_at_times(day).iloc[0])


@dataclass(frozen=True)
class LogrankResult:
    group_column: str
    groups: int
    test_statistic: float
    p_value: float


def logrank(table: pd.DataFrame, group_column: str) -> LogrankResult | None:
    """群の差のログランク検定。群が2つ未満なら検定できないので None"""
    if table[group_column].nunique() < 2:
        return None
    res = multivariate_logrank_test(table["duration_days"], table[group_column], table["stopped"])
    return LogrankResult(group_column, int(table[group_column].nunique()), float(res.test_statistic), float(res.p_value))


# 08_business_rules.md の4.1：止まりそうな作品への通知の日数を決め直すときの目安
REMINDER_THRESHOLD = 0.5
REMINDER_MIN_GAPS = 10


@dataclass(frozen=True)
class Gap:
    """活動のあとの、なにもない期間。closed は次の活動で終わったか（False なら分析する日の時点でまだ続いている）"""

    days: int
    closed: bool


def silence_gaps(started_on: date, activity_dates: list[date], as_of: date) -> list[Gap]:
    """1作品の、なにもない期間をすべて並べる。活動の日の取り方は outcome と同じ。

    止まったあとに再開した作品の、再開後の期間も入れる（通知は再開したあとにも届くため）
    """
    if as_of < started_on:
        raise ValueError("分析する日が開始の日より前です")
    days = sorted({d for d in activity_dates if started_on <= d <= as_of} | {started_on})
    gaps = [Gap((nxt - prev).days, True) for prev, nxt in zip(days, days[1:])]
    if as_of > days[-1]:
        gaps.append(Gap((as_of - days[-1]).days, False))
    return gaps


def stall_risk(df: pd.DataFrame, as_of: date, inactive_days: int = INACTIVE_DAYS) -> pd.DataFrame:
    """なにもない日が silent_days 日続いた作品が、そのまま inactive_days 日なにもなくなる（止まる）割合。

    なにもない期間の長さをカプラン・マイヤー法で数える。分析する日の時点でまだ続いている期間は、
    その長さで打ち切りにする（短く打ち切られた期間を外すと、割合が高めに出るため）。
    inactive_days 以上の期間は、そこで止まったとわかっているので inactive_days で打ち切る。

    列：silent_days（なにもない日数）、gaps（その日数まで続いた期間の数）、
        ended（その日に活動があって終わった期間の数）、stall_risk（止まる割合。数えられなければ NaN）
    """
    gaps = [
        g
        for r in df.itertuples(index=False)
        for g in silence_gaps(r.started_on, r.activity_dates, as_of)
    ]
    at_risk, ended = [], []
    for day in range(1, inactive_days):
        at_risk.append(sum(1 for g in gaps if g.days >= day))
        ended.append(sum(1 for g in gaps if g.closed and g.days == day))
    rows = []
    for i, day in enumerate(range(1, inactive_days)):
        risk = 1.0
        for n, e in zip(at_risk[i:], ended[i:]):
            if n == 0:
                risk = float("nan")
                break
            risk *= 1 - e / n
        rows.append({"silent_days": day, "gaps": at_risk[i], "ended": ended[i], "stall_risk": risk})
    return pd.DataFrame(rows)


def suggest_reminder_day(
    risk: pd.DataFrame, threshold: float = REMINDER_THRESHOLD, min_gaps: int = REMINDER_MIN_GAPS
) -> int | None:
    """止まる割合が threshold 以上になる、一番短いなにもない日数。

    その日数まで続いた期間が min_gaps 未満の日は、数が少なくて当てにならないので使わない。
    当てはまる日がなければ None（データが足りない）
    """
    ok = risk[(risk["gaps"] >= min_gaps) & (risk["stall_risk"] >= threshold)]
    return None if ok.empty else int(ok["silent_days"].iloc[0])
