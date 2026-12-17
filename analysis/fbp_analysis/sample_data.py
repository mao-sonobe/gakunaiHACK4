"""試し用の作り物のデータ（本物のデータが手元にないときに、ノートブックを動かして確かめるため）。

本物のユーザーのデータは入っていない。数字はでたらめなので、結果を発表などに使わないこと。
使い方：uv run python -m fbp_analysis.sample_data data/projects_activity.sample.csv
"""

from __future__ import annotations

import random
import sys
from datetime import date, timedelta
from pathlib import Path

import pandas as pd


def make(n: int = 40, start: date = date(2026, 9, 1), as_of: date = date(2026, 12, 16), seed: int = 4) -> pd.DataFrame:
    rng = random.Random(seed)
    rows = []
    for i in range(n):
        started = start + timedelta(days=rng.randrange(0, 60))
        reviews = rng.choice([0, 0, 1, 2, 3, 5])
        # 作り物：レビューの多い作品ほど、活動が長く続きやすいようにしてある
        keep_prob = 0.80 + 0.03 * min(reviews, 5)
        activity, day = [], 0
        while started + timedelta(days=day) <= as_of and rng.random() < keep_prob:
            day += rng.randrange(1, 20)
            activity.append(started + timedelta(days=day))
        review_dates = sorted(started + timedelta(days=rng.randrange(0, 21)) for _ in range(reviews))
        logs = [d for d in activity if rng.random() < 0.15]
        rows.append(
            {
                "project_id": f"p{i + 1:03d}",
                "started_on": started.isoformat(),
                "origin": rng.choice(["hackathon", "hackathon", "personal", "class", "other"]),
                "tag_count": rng.randrange(1, 7),
                "member_count": rng.randrange(1, 5),
                "activity_dates": ";".join(d.isoformat() for d in activity if d <= as_of),
                "review_dates": ";".join(d.isoformat() for d in review_dates),
                "update_log_dates": ";".join(d.isoformat() for d in logs if d <= as_of),
            }
        )
    return pd.DataFrame(rows)


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "data/projects_activity.sample.csv")
    out.parent.mkdir(parents=True, exist_ok=True)
    make().to_csv(out, index=False)
    print(f"{out} に書き出しました")
