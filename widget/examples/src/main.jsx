// ウィジェットを試すための小さな作品（別オリジン :5174 で動く）
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const RECIPES = [
  { id: 1, title: "肉じゃが", time: "40分", note: "じゃがいもは大きめに切る" },
  { id: 2, title: "だし巻き卵", time: "15分", note: "火は弱めの中火" },
  { id: 3, title: "豚汁", time: "30分", note: "味噌は最後に溶く" },
];

function App() {
  const [page, setPage] = useState("list");
  const [saved, setSaved] = useState([]);
  const go = (p) => { history.pushState({}, "", p === "list" ? "/" : "/new"); setPage(p); };
  return (
    <div className="app">
      <header className="top">
        <h1>おふくろの味</h1>
        <nav>
          <button className="tab" onClick={() => go("list")}>レシピ一覧</button>
          <button className="tab" onClick={() => go("new")}>レシピを書く</button>
        </nav>
      </header>
      {page === "list" ? (
        <ul className="cards">
          {[...saved, ...RECIPES].map((r) => (
            <li key={r.id} className="card">
              <img src={`https://picsum.photos/seed/r${r.id}/480/240`} alt="" />
              <h2>{r.title}</h2>
              <p className="meta">{r.time}</p>
              <p>{r.note}</p>
              <button className="like" onClick={() => alert("いいね！")}>いいね</button>
            </li>
          ))}
        </ul>
      ) : (
        <form className="form" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setSaved((s) => [{ id: Date.now(), title: f.get("title"), time: f.get("time"), note: f.get("note") }, ...s]);
          go("list");
        }}>
          <label>料理名<input name="title" required /></label>
          <label>時間<input name="time" placeholder="30分" /></label>
          <label>コツ<textarea name="note" rows="4" /></label>
          <label data-fbp-ignore>家族の名前（記録しない）<input name="family" /></label>
          <button className="primary" type="submit">保存する</button>
        </form>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
