// クリックした要素のCSSセレクターを作る（docs/06_widget.mdの5.5）
const MAX_DEPTH = 5;
const ATTRS = ["data-testid", "data-fbp-id", "name", "aria-label"];

const looksRandom = (s: string) => /^\d/.test(s) || /\d{3,}/.test(s) || /^[a-z0-9]{8,}$/i.test(s) && /\d/.test(s);
const generatedClass = (c: string) => /^(css|sc|jsx|emotion|svelte)-/.test(c) || /^_[\w-]{5,}$/.test(c) || looksRandom(c);
const esc = (s: string) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(s) : s.replace(/[^\w-]/g, "\\$&"));
/** 属性の値（引用符の中）のエスケープ。\\と引用符には\\を付け、改行などは番号で書く */
const escString = (s: string) => s.replace(/["\\]/g, "\\$&").replace(/[\0-\x1f\x7f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `);

function part(el: Element): { sel: string; unique: boolean } {
  const tag = el.tagName.toLowerCase();
  if (el.id && !looksRandom(el.id)) return { sel: `#${esc(el.id)}`, unique: true };
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v) return { sel: `${tag}[${a}="${escString(v)}"]`, unique: false };
  }
  const classes = Array.from(el.classList).filter((c) => !generatedClass(c)).slice(0, 2);
  let sel = tag + classes.map((c) => `.${esc(c)}`).join("");
  const parent = el.parentElement;
  if (parent) {
    const same = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
    if (same.length > 1 && (classes.length === 0 || parent.querySelectorAll(`:scope > ${sel}`).length > 1)) {
      sel += `:nth-of-type(${same.indexOf(el) + 1})`;
    }
  }
  return { sel, unique: false };
}

export function selectorFor(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== document.body && cur !== document.documentElement && parts.length < MAX_DEPTH) {
    const p = part(cur);
    parts.unshift(p.sel);
    if (p.unique) break;
    cur = cur.parentElement;
  }
  return parts.join(" > ") || "body";
}
