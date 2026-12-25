// 앱 화면 만들기: 두 폰의 차이를 없애는 공통 바탕과 capp 기능
const FONT = new URL("font/pretendardvariable-dynamic-subset.css", location.href).href;
const rules = from => `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' ${from}; font-src ${from || "'none'"}; img-src data:; form-action 'none'; base-uri 'none'`;
const BASE = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html{height:100%;color-scheme:only light;background:#fff;-webkit-text-size-adjust:100%;text-size-adjust:100%;overscroll-behavior:none;scrollbar-width:none}
::-webkit-scrollbar{display:none}
body{min-height:100%;font:400 16px/24px "Pretendard Variable",Pretendard,sans-serif;letter-spacing:0;color:#111;word-break:keep-all;overflow-wrap:anywhere;font-synthesis:none;-webkit-font-smoothing:antialiased}
h1,h2,h3,h4,h5,h6{font:inherit;font-weight:700}
ul,ol{list-style:none}
img{display:block;max-width:100%}
a{color:inherit;text-decoration:none}
button,input,textarea{font:inherit;letter-spacing:inherit;color:inherit;text-align:inherit;background:none;border:0;border-radius:0;-webkit-appearance:none;appearance:none;opacity:1;min-width:0}
button{text-align:center;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
textarea{display:block;resize:none}
input[type=checkbox],input[type=radio]{width:24px;height:24px;border:2px solid currentColor;border-radius:6px;vertical-align:middle}
input[type=radio]{border-radius:12px}
input:checked{background:currentColor;box-shadow:inset 0 0 0 4px #fff}
::placeholder{color:#707070;opacity:1}
:focus{outline:none}
:focus-visible,input:not([type=checkbox]):not([type=radio]):focus,textarea:focus{outline:3px solid #1a73e8;outline-offset:1px}
[hidden]{display:none!important}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}`;

// 앱 화면 안에서 실행된다. 젠더와는 메시지로만 이야기한다.
function bridge(boot) {
  let next = 0, busy = 0;
  const waiting = new Map(), post = message => parent.postMessage({ capp: boot.key, ...message }, "*");
  const ask = (what, data) => new Promise((resolve, reject) => { waiting.set(++next, { resolve, reject }); post({ what, id: next, ...data }); });
  const hold = work => { busy++; return work.finally(() => { busy--; }); };
  // 격리된 이 틀은 인터넷이 없으면 글꼴 파일을 스스로 읽지 못한다. 그런 폰에서는 화면에 나오는 글자에 필요한 조각만 젠더에게 받는다
  const seen = new Set();
  const letters = text => {
    const fresh = boot.fonts ? [...new Set(text)].filter(c => !seen.has(c)) : [];
    if (!fresh.length) return;
    fresh.forEach(c => seen.add(c));
    hold(ask("font", { text: fresh.join("") }).then(parts => Promise.all(parts.map(({ bytes, range }) => {
      const face = new FontFace("Pretendard Variable", bytes, { weight: "45 920", unicodeRange: range });
      document.fonts.add(face);
      return face.load();
    })))).catch(() => {}); // 못 받으면 폰의 글꼴로 보이고, 앱 정보에 그렇게 나온다
  };
  const heard = value => { letters(JSON.stringify(value ?? "")); return value; };
  addEventListener("message", event => {
    if (event.source !== parent || event.data?.capp !== boot.key) return;
    const w = waiting.get(event.data.id);
    if (!w) return;
    waiting.delete(event.data.id);
    event.data.error ? w.reject(new Error(event.data.error)) : w.resolve(event.data.value);
  });
  const plain = value => JSON.parse(JSON.stringify(value ?? null));
  Object.defineProperty(window, "capp", { value: Object.freeze({
    params: Object.freeze(boot.params),
    load: key => hold(ask("load", { key: String(key) }).then(heard)),
    save: (key, value) => ask("save", { key: String(key), value: plain(value) }),
    remove: key => ask("remove", { key: String(key) }),
    go: (page, params) => post({ what: "go", page: String(page), params: plain(params ?? {}), scroll: scrollY }),
    back: () => post({ what: "back" }),
    toast: text => post({ what: "toast", text: String(text) }),
    confirm: (text, names) => ask("confirm", { text: String(text), names: plain(names ?? {}) }),
    can: name => boot.can.includes(name),
    remind: (id, { at, text } = {}) => ask("remind", { key: String(id), at: Number(at), text: String(text ?? "") }),
    unremind: id => ask("unremind", { key: String(id) }),
    reminders: () => hold(ask("reminders").then(heard))
  }) });
  addEventListener("error", e => post({ what: "error", text: e.message === "Script error." ? "앱 코드에 오류가 있습니다. PC나 안드로이드의 크롬에서 열면 까닭이 나옵니다." : e.message }));
  addEventListener("unhandledrejection", e => post({ what: "error", text: String(e.reason?.message ?? e.reason) }));
  addEventListener("submit", e => e.preventDefault(), true);
  addEventListener("click", e => { if (e.target.closest?.("a[href]")) e.preventDefault(); }, true);
  const sleep = ms => new Promise(done => setTimeout(done, ms));
  addEventListener("input", e => letters(e.target.value ?? ""), true);
  addEventListener("DOMContentLoaded", async () => {
    letters(document.documentElement.outerHTML + document.documentElement.textContent);
    if (boot.fonts) new MutationObserver(() => letters(document.body.textContent)).observe(document.body, { subtree: true, childList: true, characterData: true });
    const start = Date.now();
    do await sleep(20); while (busy && Date.now() - start < 3000);
    await sleep(20);
    await Promise.race([document.fonts.ready, sleep(4000)]);
    scrollTo(0, boot.scroll);
    post({ what: "ready", font: [...document.fonts].some(f => f.status === "loaded") });
  });
}

function pageHtml(app, page, boot) {
  const css = s => s.replace(/url\(\s*["']?(common\/[^"')\s]+)["']?\s*\)/g, (all, name) => app.files.has(name) ? `url("${app.url(name)}")` : all).replace(/<\/(style)/gi, "<\\/$1");
  const js = s => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<(?=!--)/g, "<\\");
  const doc = new DOMParser().parseFromString(app.text(page + ".html"), "text/html");
  for (const img of doc.querySelectorAll("img[src]")) { const n = img.getAttribute("src"); if (app.files.has(n)) img.setAttribute("src", app.url(n)); }
  const style = s => `<style>${css(s)}</style>`, script = s => `<script>${js(s)}<\/script>`;
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${rules(boot.fonts ? "" : location.origin)}">${boot.fonts ? "" : `<link rel="stylesheet" href="${FONT}">`}${style(BASE)}${style(app.text("app.css"))}${style(app.text(page + ".css"))}${script(`(${bridge})(${JSON.stringify(boot).replace(/</g, "\\u003c")})`)}</head><body>${doc.body.innerHTML}${script(app.text("app.js"))}${script(app.text(page + ".js"))}</body></html>`;
}
