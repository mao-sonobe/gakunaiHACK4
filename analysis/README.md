# 分析（analysis/）

作品の継続度などの分析です。中身の考え方は[docs/10_analytics.md](../docs/10_analytics.md)にあります。手元のパソコンで動かし、サーバーには置きません。

## 用意

[uv](https://docs.astral.sh/uv/)を使います。

```bash
cd analysis
uv sync
```

## データ

- 運営が`GET /admin/export/projects_activity`で書き出したCSVを、`analysis/data/`に置きます。列の形は10_analytics.mdの7章にあります
- `data/`とCSVはGitに入りません。本物のデータをリポジトリに入れないでください
- 本物のデータがないときは、作り物のデータで動きを確かめられます。数字はでたらめなので、結果を発表に使わないでください

```bash
uv run python -m fbp_analysis.sample_data
```

## 生存分析（10_analytics.mdの3章）

```bash
uv run jupyter lab survival.ipynb
```

ノートブックの最初のセルで、読むCSVと分析する日を書き換えます。止まったの定義や群の分け方は`fbp_analysis/survival.py`にまとめてあり、ノートブックはそれを呼ぶだけです。止まりそうな作品への通知の日数を決め直す分析（10_analytics.mdの3.5）も、同じノートブックの4章にあります。

ノートブックは、出力を消してからコミットします（グラフに本物のデータが入るため）。

## 過去のハッカソン作品の継続状況（#3）

Nolteら（2020）と同じ測り方で、終了から6日、1か月、5か月たったあとにコミットがあるかを数えます。あわせて、最終コミット日、リポジトリが今も公開されているか、公開URLにアクセスできるかを調べます。

1. `data/past_repos.csv`に、過去の作品を1行ずつ書きます

   ```csv
   event,ended_on,repo_url,deploy_url
   第3回学内ハッカソン,2026-06-01,https://github.com/owner/name,https://example.app
   ```

2. GitHubから調べます。トークンは任意です（ないと1時間60回まで。権限は付けません）

   ```bash
   GITHUB_TOKEN=... uv run python -m fbp_analysis.past_projects data/past_repos.csv data/past_projects_result.csv
   ```

3. `past_projects.ipynb`で、表と生存曲線を出します

結果には、ほかの学生のリポジトリが入ります。CSVとノートブックの出力はコミットしないでください。

## テスト

```bash
uv run pytest
```
