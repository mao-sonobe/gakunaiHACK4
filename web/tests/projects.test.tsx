import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ProjectDetail, ProjectSummary } from "../src/api/types";
import { checkProjectInput } from "../src/pages/project-form/ProjectFormPage";
import { guestMe, mockFetch, renderAt, sampleUser } from "./helpers";

const summary: ProjectSummary = {
  id: "12",
  slug: "ofukuro",
  title: "おふくろの味",
  summary: "家庭の味をレシピとして残すアプリ",
  deploy_url: "https://ofukuro.example.app",
  thumbnail_url: null,
  tags: [{ slug: "react", name: "React" }],
  origin: { type: "hackathon", label: "第4回学内ハッカソン" },
  review_count: 4,
  last_activity_at: null,
  widget_connected: false,
  members: [{ id: "3", display_name: "まお" }],
};
const tags = [
  { id: "1", slug: "react", name: "React", category: "framework" },
  { id: "2", slug: "php", name: "PHP", category: "language" },
];
const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });

describe("S-01 作品一覧", () => {
  it("作品カードを並べ、並び替えとタグでAPIのクエリが変わる", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "GET /tags": () => ({ status: 200, body: { data: tags } }),
      "GET /projects?sort=new": () => ({ status: 200, body: { data: [summary] } }),
      "GET /projects?sort=needs_review": () => ({ status: 200, body: { data: [summary] } }),
      "GET /projects?sort=needs_review&tag=react%2Cphp": () => ({
        status: 200,
        body: { data: [] },
      }),
    });
    renderAt("/");
    const user = userEvent.setup();
    const card = (await screen.findByRole("link", { name: "おふくろの味" })).closest("li")!;
    expect(within(card).getByText("レビュー4件")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "レビュー募集中" }));
    await user.click(await screen.findByRole("checkbox", { name: "React" }));
    await user.click(screen.getByRole("checkbox", { name: "PHP" }));
    expect(await screen.findByText("この条件に合う作品はありません。")).toBeInTheDocument();
    expect(calls.map((c) => c.key)).toContain("GET /projects?sort=needs_review&tag=react%2Cphp");
  });

  it("出どころで絞り込み、続きがあれば「もっと見る」で足す", async () => {
    const page = (title: string, next: string | null) => () => ({
      status: 200,
      body: {
        data: [{ ...summary, id: title, slug: title, title }],
        meta: { next_cursor: next },
      },
    });
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /tags": () => ({ status: 200, body: { data: tags } }),
      "GET /projects?sort=new": page("a", null),
      "GET /projects?sort=new&origin=class": page("b", "c2"),
      "GET /projects?sort=new&origin=class&cursor=c2": page("c", null),
    });
    renderAt("/");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: "授業課題" }));
    await user.click(await screen.findByRole("button", { name: "もっと見る" }));
    expect(await screen.findByRole("link", { name: "c" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "b" })).toBeInTheDocument();
    expect(screen.getByText("2件")).toBeInTheDocument();
  });

  it("作品がないときは、登録をすすめる", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /tags": () => ({ status: 200, body: { data: [] } }),
      "GET /projects?sort=new": () => ({ status: 200, body: { data: [] } }),
    });
    renderAt("/");
    expect(
      await screen.findByText("まだ作品がありません。最初の作品を登録しましょう。"),
    ).toBeInTheDocument();
  });
});

describe("S-02 作品詳細", () => {
  it("作品の情報と、作品を開くリンクを出す。メンバーでなければ編集は出さない", async () => {
    const detail: ProjectDetail = {
      ...summary,
      description: "## 何ができるか\nレシピを残せます",
      repo_url: null,
      visibility: "public",
      my_role: null,
    };
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: detail } }),
    });
    renderAt("/projects/ofukuro");
    expect(await screen.findByRole("heading", { name: "おふくろの味" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /作品を開く/ })).toHaveAttribute(
      "href",
      "https://ofukuro.example.app",
    );
    expect(screen.queryByRole("link", { name: "作品を編集する" })).not.toBeInTheDocument();
  });

  it("ない作品は「ページが見つかりません」を出す", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects/nothing": () => ({
        status: 404,
        body: { error: { code: "not_found", message: "見つかりません" } },
      }),
    });
    renderAt("/projects/nothing");
    expect(await screen.findByText("ページが見つかりません")).toBeInTheDocument();
  });
});

describe("S-06 作品の登録", () => {
  it("ログインしていなければ、ログインへ送る", async () => {
    mockFetch({ "GET /auth/me": guestMe });
    const router = renderAt("/projects/new");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });

  it("送る前に分かる間違いを、項目ごとに出す", () => {
    const e = checkProjectInput({
      title: " ",
      summary: "",
      description: "",
      deploy_url: "http://x.example",
      repo_url: "https://gitlab.com/a/b",
      tag_ids: [],
      origin_type: "hackathon",
      origin_label: "",
      visibility: "public",
    });
    expect(Object.keys(e).sort()).toEqual(
      ["deploy_url", "repo_url", "summary", "tag_ids", "title"].sort(),
    );
  });

  it("登録できたらウィジェットの設定へ移る。サーバーの入力エラーは項目の下に出す", async () => {
    let n = 0;
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /tags": () => ({ status: 200, body: { data: tags } }),
      "POST /projects": () =>
        ++n === 1
          ? {
              status: 422,
              body: {
                error: {
                  code: "validation_failed",
                  message: "入力内容を確認してください",
                  fields: { title: "1〜80文字で入力してください" },
                },
              },
            }
          : {
              status: 201,
              body: {
                data: {
                  ...summary,
                  description: null,
                  repo_url: null,
                  visibility: "public",
                  my_role: "owner",
                },
              },
            },
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: {
          data: {
            ...summary,
            description: null,
            repo_url: null,
            visibility: "public",
            my_role: "owner",
          },
        },
      }),
    });
    const router = renderAt("/projects/new");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/作品名/), "おふくろの味");
    await user.type(screen.getByLabelText(/概要/), "家庭の味をレシピとして残すアプリ");
    await user.type(screen.getByLabelText(/デプロイ先URL/), "https://ofukuro.example.app");
    await user.click(await screen.findByRole("checkbox", { name: "React" }));
    await user.click(screen.getByRole("button", { name: "登録する" }));

    const title = screen.getByLabelText(/作品名/);
    await waitFor(() => expect(title).toHaveAccessibleDescription("1〜80文字で入力してください"));

    await user.click(screen.getByRole("button", { name: "登録する" }));
    // 登録のあとは、チームの仲間を招待する画面（S-06b）へ進む
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/invite"));
    const sent = JSON.parse(String(calls.find((c) => c.key === "POST /projects")?.init?.body));
    expect(sent.tag_ids).toEqual(["1"]);
    expect(sent.origin_type).toBe("hackathon");
  });
});

describe("S-14 デプロイガイド", () => {
  it("ログインしていなくても、止まる条件と公式の手順が読める", async () => {
    mockFetch({ "GET /auth/me": guestMe });
    renderAt("/guide/deploy");
    expect(await screen.findByRole("heading", { name: "デプロイガイド" })).toBeInTheDocument();
    expect(screen.getByText(/15分アクセスがないと休み/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "公式の手順を見る" })).toHaveLength(8);
  });
});
