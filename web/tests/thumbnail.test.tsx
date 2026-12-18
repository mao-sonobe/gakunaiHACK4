import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail } from "../src/api/types";
import { mockFetch, renderAt, sampleUser } from "./helpers";

// 画像を縮める処理は canvas を使うので、テストではそのまま返す
vi.mock("../src/lib/toJpeg", () => ({ toJpeg: async (b: Blob) => b }));
// 画面共有は jsdom にないので、撮った結果だけを差し替える
type Result = { file: File | null; error: string | null; cancelled?: boolean };
const capture = vi.hoisted(() => ({
  here: { file: null, error: null } as Result,
  other: { file: null, error: null } as Result,
  canHere: true,
}));
vi.mock("../src/features/projects/captureTab", () => ({
  canCaptureTab: () => true,
  canCaptureHere: () => capture.canHere,
  captureHere: async () => capture.here,
  captureOtherTab: async () => capture.other,
}));

const project: ProjectDetail = {
  id: "12",
  slug: "ofukuro",
  title: "おふくろの味",
  summary: "家庭の味をレシピとして残すアプリ",
  deploy_url: "https://ofukuro.example.app",
  thumbnail_url: "/api/files/projects/12.jpg?v=1",
  thumbnail_source: "readme",
  tags: [{ slug: "react", name: "React" }],
  origin: { type: "hackathon", label: null },
  review_count: 0,
  last_activity_at: null,
  widget_connected: false,
  members: [{ id: "3", display_name: "まお" }],
  description: null,
  repo_url: "https://github.com/mao/ofukuro",
  visibility: "public",
  my_role: "owner",
};
const tags = [{ id: "1", slug: "react", name: "React", category: "framework" }];
const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });
const png = () => new File(["x"], "screen.png", { type: "image/png" });

beforeEach(() => {
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }),
  );
});

describe("S-06 サムネイル", () => {
  it("登録のときに選んだ画像は、作品ができてから送る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /tags": () => ({ status: 200, body: { data: tags } }),
      "POST /projects": () => ({
        status: 201,
        body: { data: { ...project, thumbnail_url: null } },
      }),
      "POST /projects/ofukuro/thumbnail/image": () => ({
        status: 200,
        body: { data: { thumbnail_url: "/api/files/projects/12.jpg?v=2", source: "upload" } },
      }),
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
    });
    const router = renderAt("/projects/new");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/作品名/), "おふくろの味");
    await user.type(screen.getByLabelText(/概要/), "家庭の味");
    await user.type(screen.getByLabelText(/デプロイ先URL/), "https://ofukuro.example.app");
    await user.type(screen.getByLabelText(/GitHubリポジトリ/), "https://github.com/mao/ofukuro");
    await user.click(await screen.findByRole("checkbox", { name: "React" }));
    expect(
      screen.getByText(/選ばなければ、作品のページ、GitHub、READMEの画像から自動で取ります/),
    ).toBeInTheDocument();

    await user.upload(screen.getByLabelText("サムネイルの画像"), png());
    expect(screen.getByText("この画像をサムネイルにします")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "登録する" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/invite"), {
      timeout: 5000,
    });
    const keys = calls.map((c) => c.key);
    expect(keys.indexOf("POST /projects/ofukuro/thumbnail/image")).toBeGreaterThan(
      keys.indexOf("POST /projects"),
    );
    const form = calls.find((c) => c.key === "POST /projects/ofukuro/thumbnail/image")?.init?.body;
    expect(form).toBeInstanceOf(FormData);
    expect((form as FormData).get("image")).toBeInstanceOf(Blob);
  });

  it("編集では、どこから取ったかを出し、取り直す、選ぶ、外すをその場で送る", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /tags": () => ({ status: 200, body: { data: tags } }),
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "POST /projects/ofukuro/thumbnail": () => ({
        status: 200,
        body: { data: { thumbnail_url: null, source: null } },
      }),
      "POST /projects/ofukuro/thumbnail/image": () => ({
        status: 200,
        body: { data: { thumbnail_url: "/api/files/projects/12.jpg?v=3", source: "upload" } },
      }),
      "DELETE /projects/ofukuro/thumbnail/image": () => ({
        status: 200,
        body: { data: { thumbnail_url: "/api/files/projects/12.jpg?v=4", source: "og" } },
      }),
    });
    renderAt("/projects/ofukuro/edit");
    const user = userEvent.setup();
    expect(await screen.findByText("READMEの最初の画像から取りました")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "自動で取り直す" }));
    expect(
      await screen.findByText("ページやREADMEに画像が見つかりませんでした"),
    ).toBeInTheDocument();

    await user.upload(screen.getByLabelText("サムネイルの画像"), png());
    expect(await screen.findByText("撮った画面か、選んだ画像を使っています")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "この画像を外す" }));
    expect(
      await screen.findByText("作品のページの画像（og:image）から取りました"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "自動で取り直す" })).toBeInTheDocument();
  });

  it("作品の画面を撮ると、この画面に作品を出して撮り、選んだ画像と同じに扱う", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /tags": () => ({ status: 200, body: { data: tags } }),
      "POST /projects": () => ({
        status: 201,
        body: { data: { ...project, thumbnail_url: null } },
      }),
      "POST /projects/ofukuro/thumbnail/image": () => ({
        status: 200,
        body: { data: { thumbnail_url: "/api/files/projects/12.jpg?v=2", source: "upload" } },
      }),
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
    });
    const router = renderAt("/projects/new");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/作品名/), "おふくろの味");
    await user.type(screen.getByLabelText(/概要/), "家庭の味");
    // デプロイ先URLがなければ撮れない
    expect(screen.getByRole("button", { name: "作品の画面を撮る" })).toBeDisabled();
    await user.type(screen.getByLabelText(/デプロイ先URL/), "https://ofukuro.example.app");
    await user.click(await screen.findByRole("checkbox", { name: "React" }));

    await user.click(screen.getByRole("button", { name: "作品の画面を撮る" }));
    const dialog = screen.getByRole("dialog", { name: "作品の画面を撮る" });
    expect(screen.getByTitle("作品の画面")).toHaveAttribute("src", "https://ofukuro.example.app/");

    capture.here = { file: null, error: "画面を撮れませんでした。画像ファイルを選んでください" };
    await user.click(screen.getByRole("button", { name: "撮る" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("画面を撮れませんでした");
    expect(dialog).toBeInTheDocument();

    capture.here = { file: new File(["x"], "screen.jpg", { type: "image/jpeg" }), error: null };
    await user.click(screen.getByRole("button", { name: "撮る" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("この画像をサムネイルにします")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "登録する" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/invite"), {
      timeout: 5000,
    });
    const form = calls.find((c) => c.key === "POST /projects/ofukuro/thumbnail/image")?.init?.body;
    expect((form as FormData).get("image")).toBeInstanceOf(Blob);
  });

  it("作品が映らないときは、別のタブで開いて、タブを選んで撮れる", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /tags": () => ({ status: 200, body: { data: tags } }),
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "POST /projects/ofukuro/thumbnail/image": () => ({
        status: 200,
        body: { data: { thumbnail_url: "/api/files/projects/12.jpg?v=3", source: "upload" } },
      }),
    });
    renderAt("/projects/ofukuro/edit");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "作品の画面を撮る" }));
    await user.click(screen.getByRole("button", { name: "別のタブで開いて撮る" }));
    expect(screen.getByRole("link", { name: /作品を開く/ })).toHaveAttribute(
      "href",
      "https://ofukuro.example.app",
    );
    capture.other = { file: new File(["x"], "screen.jpg", { type: "image/jpeg" }), error: null };
    await user.click(screen.getByRole("button", { name: "タブを選んで撮る" }));
    expect(await screen.findByText("撮った画面か、選んだ画像を使っています")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
