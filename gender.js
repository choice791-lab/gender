// 보관함과 앱 실행
{
  const $ = id => document.getElementById(id), W = 360;
  let app = null;   // 지금 연 앱 { 파일 내용…, info: 보관함 기록, 한 번만 열면 null }
  let slot = null;  // 넣은 파일 { app, bytes, old: 이미 설치된 기록 }
  let shelf = [], stack = [], frame = null, key = "", errors = [], fontOk = true, answer = null, toastTimer = 0, scale = 1, busy = false;

  const make = (tag, set = {}, ...inside) => { const el = Object.assign(document.createElement(tag), set); el.append(...inside); return el; };
  const list = items => make("ul", {}, ...items.map(t => make("li", { textContent: t })));
  const note = (box, title, items) => { box.replaceChildren(make("h3", { textContent: title }), list(items)); box.hidden = !items.length; };
  const size = n => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`;
  const asksFor = (a, name) => (a.manifest.req_permissions ?? []).find(p => p.name === name);
  // 단추를 빨리 두 번 눌러도 한 번만 한다
  const single = work => async () => { if (busy) return; busy = true; try { await work(); } catch (e) { $("run").hidden ? refuse(e, "하지 못했습니다") : toast(e.message); } finally { busy = false; } };

  /* 폰 위아래 띠의 색을 화면에 맞춘다 */
  function bars() {
    if (!$("run").hidden) return phone.bars({ top: "#04140d", bottom: "#04140d", dark: true });
    const dark = matchMedia("(prefers-color-scheme:dark)").matches, now = document.documentElement.dataset.theme;
    phone.bars(now === "dark" || (!now && dark) ? { top: "#00784c", bottom: "#47192a", dark: true } : { top: "#00a86b", bottom: "#ffd6e0", dark: false });
  }
  const theme = dark => { document.documentElement.dataset.theme = dark ? "dark" : "light"; bars(); };

  /* 보관함 */
  const INFO = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/></svg>';
  async function draw() {
    shelf = (await phone.list()).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    $("shelf").replaceChildren(...shelf.map(info => {
      const open = make("button", { type: "button", className: "open" }, make("img", { src: info.icon, alt: "" }), make("span", {}, make("b", { textContent: info.name }), make("small", { textContent: `버전 ${info.version.name}` })));
      const about = make("button", { type: "button", className: "about", ariaLabel: `${info.name} 정보`, innerHTML: INFO });
      open.onclick = single(() => start(info.app_id, {}));
      about.onclick = single(() => start(info.app_id, null));
      const li = make("li", {}, open, about);
      li.dataset.app = info.app_id;
      return li;
    }));
    const none = !shelf.length;
    $("home").classList.toggle("guide", !!phone.guide && none && !stay); $("guide").hidden = !$("home").classList.contains("guide");
    $("home").classList.toggle("none", none); $("empty").hidden = !none;
    $("head").textContent = none ? "공통 앱 젠더" : "보관함";
    $("sub").textContent = none ? "앱 파일 하나를 아이폰과 안드로이드에서 똑같이 엽니다." : `앱 ${shelf.length}개`;
  }
  let stay = false;
  $("stay").onclick = () => { stay = true; draw(); };
  phone.offline?.then(ok => { $("net").textContent = ok ? "인터넷 없이도 열립니다." : "지금은 인터넷이 있어야 열립니다."; });
  $("net").hidden = !phone.offline;
  const say = text => { $("say").textContent = text; $("say").hidden = !text; };

  /* 넣은 파일 보여 주기 */
  function empty() {
    slot = null; $("slot").hidden = $("bad").hidden = true; $("home").classList.remove("slot");
  }
  function refuse(why, title = "이 파일은 넣을 수 없습니다") {
    empty(); say(""); console.error(why);
    note($("why"), title, why instanceof Capp.Problem ? why.list : [typeof why === "string" ? why : why.message]);
    $("why").className = "note"; $("bad").hidden = false; $("home").classList.add("slot"); scrollTo(0, 0);
  }
  async function incoming(bytes) {
    quit(); empty(); say("");
    try {
      const a = await Capp.read(bytes), m = a.manifest, old = (await phone.list()).find(i => i.app_id === m.app_id) ?? null;
      slot = { app: a, bytes, old };
      $("name").textContent = m.name;
      $("meta").textContent = `버전 ${m.version.name} · ${size(a.size)}`;
      $("print").textContent = a.print; $("icon").src = a.icon;
      const same = old?.hash === a.hash, step = old ? m.version.code - old.version.code : 1;
      $("state").textContent = !old ? "보관함에 없는 앱입니다."
        : same ? "이미 설치된 파일입니다."
        : step < 0 ? `설치된 앱이 더 새로운 버전(${old.version.name})이라 이 파일로 바꿀 수 없습니다.`
        : step === 0 ? "설치된 앱과 버전은 같지만 내용이 다른 파일입니다. 바꿔도 적어 둔 내용은 그대로 남습니다."
        : `버전 ${old.version.name} → ${m.version.name}. 바꿔도 적어 둔 내용은 그대로 남습니다.`;
      $("install").textContent = !old ? "설치" : same ? "열기" : step === 0 ? "바꿔 설치" : "업데이트";
      $("install").hidden = step < 0; $("once").hidden = same;
      note($("asks"), "이 앱이 쓰는 폰 기능", (m.req_permissions ?? []).map(p => `${Capp.FEATURES[p.name]}: ${p.reason}${phone.can.includes(p.name) ? "" : " (이 폰에서는 아직 쓸 수 없습니다)"}`));
      note($("warn"), "열리지만 두 폰이 다를 수 있습니다", a.warnings);
      $("slot").hidden = false; $("home").classList.add("slot"); scrollTo(0, 0);
    } catch (e) { refuse(e); }
  }

  /* 아이콘은 보관함과 알림에서 바로 쓸 수 있게 작은 그림으로 바꿔 둔다 */
  async function picture(src) {
    const img = new Image(); img.src = src;
    try {
      await img.decode();
      const c = make("canvas", { width: 192, height: 192 });
      c.getContext("2d").drawImage(img, 0, 0, 192, 192);
      return c.toDataURL("image/png");
    } catch { return src; }
  }
  $("install").onclick = single(async () => {
    const { app: a, bytes, old } = slot, m = a.manifest;
    if (old?.hash === a.hash) { empty(); return start(m.app_id, {}); }
    const allow = Object.fromEntries(Object.entries(old?.allow ?? {}).filter(([name]) => asksFor(a, name)));
    await phone.install({ app_id: m.app_id, name: m.name, version: m.version, hash: a.hash, size: a.size, icon: await picture(a.icon), allow }, bytes);
    empty(); await draw();
    say(old ? `${m.name} 버전 ${m.version.name} 업데이트가 끝났습니다.` : `${m.name} 설치가 끝났습니다. 눌러서 여세요.`);
  });
  $("once").onclick = single(() => { const a = slot.app; empty(); memory.clear(); app = { ...a, info: null }; enter({}); });
  $("drop").onclick = $("badclose").onclick = empty;
  $("pick").onclick = () => { say(""); phone.pick(); };

  /* 저장: 앱마다 따로. 설치하지 않고 연 앱은 닫을 때까지만 */
  const memory = new Map();
  const store = {
    load: k => app.info ? phone.load(app.info.app_id, k) : memory.has(k) ? JSON.parse(memory.get(k)) : null,
    save(k, value) {
      const v = JSON.stringify(value);
      if (!k || k.length > 100) throw new Error("저장할 이름은 1자에서 100자까지입니다.");
      if (v.length > 1e6) throw new Error("한 번에 저장할 수 있는 크기(1MB)를 넘었습니다.");
      return app.info ? phone.save(app.info.app_id, k, value) : void memory.set(k, v);
    },
    remove: k => app.info ? phone.remove(app.info.app_id, k) : void memory.delete(k),
    clear: () => app.info ? phone.clear(app.info.app_id) : memory.clear()
  };

  /* 화면 크기: 앱은 언제나 폭 360으로 그리고, 폰 폭에 맞춰 통째로 늘린다 */
  function fit() {
    scale = $("stage").clientWidth / W;
    if (!scale) return;
    $("run").style.setProperty("--s", scale);
    for (const el of [...$("stage").querySelectorAll("iframe"), $("layer")]) { el.style.height = `${Math.ceil($("stage").clientHeight / scale)}px`; el.style.transform = `scale(${scale})`; }
  }
  new ResizeObserver(fit).observe($("stage"));

  /* 화면 열기: 새 화면이 다 그려진 뒤에 바꿔 끼운다 */
  function show() {
    const top = stack[stack.length - 1], el = make("iframe", { className: "wait", title: app.manifest.name });
    key = Math.random().toString(36).slice(2);
    $("stage").querySelectorAll("iframe.wait").forEach(f => f.remove());
    el.setAttribute("sandbox", "allow-scripts allow-forms");
    el.srcdoc = pageHtml(app, top.page, { key, params: top.params, scroll: top.scroll, can: phone.can, fonts: !!phone.font });
    $("stage").prepend(el);
    frame = el;
    fit();
  }
  function push(top) {
    stack.push(top);
    if (phone.history) try { history.pushState({ capp: stack.length }, ""); top.past = true; } catch {} // 브라우저의 뒤로 가기로도 돌아올 수 있게
  }
  function go(page, params) { push({ page, params, scroll: 0, past: false }); show(); }
  function trim(depth) {
    if (stack.length <= depth) return;
    stack.length = depth;
    close(null); info(false);
    if (depth) show(); else leave();
  }
  function back() {
    if (!$("ask").hidden) return close(null);
    if (!$("info").hidden && stack[0]?.page) return info(false);
    const to = stack.length - 1;
    if (to < 0) return;
    if (stack[to].past) history.back();
    setTimeout(() => trim(to), 120); // 브라우저 기록을 쓸 수 없는 곳에서도 뒤로 간다
  }
  addEventListener("popstate", e => trim(e.state?.capp ?? 0));

  function enter(params) {
    errors = []; stack = []; say("");
    $("title").textContent = app.manifest.name;
    $("run").hidden = false; $("home").inert = true; document.body.classList.add("on"); bars();
    if (params) go(app.manifest.pages[0], params);
    else { push({ page: null }); info(true); } // 앱을 열지 않고 정보만 본다
    $("back").focus({ preventScroll: true });
  }
  async function start(id, params) {
    const found = (await phone.list()).find(i => i.app_id === id);
    if (!found) throw new Error("보관함에 없는 앱입니다.");
    const next = await Capp.read(await phone.bytes(id));
    if (next.hash !== found.hash) throw new Error("설치된 파일이 손상되었습니다. 앱 파일을 다시 넣어 주세요. 적어 둔 내용은 그대로 있습니다.");
    app = { ...next, info: found };
    enter(params);
  }
  function leave() {
    close(null);
    $("stage").querySelectorAll("iframe").forEach(f => f.remove());
    frame = null; $("toast").hidden = $("info").hidden = true;
    $("run").hidden = true; $("home").inert = false; document.body.classList.remove("on"); bars();
  }
  function quit() { // 앱을 닫고 보관함으로
    if ($("run").hidden) return;
    const past = stack.filter(s => s.past).length;
    stack = []; leave();
    if (past) history.go(-past);
  }
  $("back").onclick = back;

  /* 알림과 확인 창: 폰의 기본 창 대신 젠더가 직접 그린다 */
  function toast(text) { $("toast").textContent = text; $("toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 2200); }
  function close(value) { // true: 확인, false: 취소, null: 고르지 않고 닫음
    $("ask").hidden = true; const a = answer; answer = null; a?.(value); }
  function confirm(text, names) {
    close(null);
    $("asktext").textContent = text;
    $("yes").textContent = String(names?.ok || "확인"); $("no").textContent = String(names?.cancel || "취소");
    $("ask").hidden = false; $("no").focus({ preventScroll: true });
    return new Promise(done => { answer = done; });
  }
  $("yes").onclick = () => close(true);
  $("no").onclick = () => close(false);
  $("ask").onkeydown = e => {
    if (e.key === "Escape") close(null);
    if (e.key === "Tab") { e.preventDefault(); (document.activeElement === $("no") ? $("yes") : $("no")).focus(); }
  };

  /* 정한 시간에 알리기. 쓸 수 없으면 까닭을 알려 주고 false를 돌려준다. 앱은 멈추지 않는다 */
  async function remind({ key: id, at, text }) {
    if (!asksFor(app, "remind")) throw new Error("알림을 쓰려면 manifest.json의 req_permissions에 remind를 적어 주세요.");
    if (!id || id.length > 100) throw new Error("알림 이름은 1자에서 100자까지입니다.");
    if (!text.trim() || text.length > 100) throw new Error("알림 글은 1자에서 100자까지입니다.");
    if (!Number.isFinite(at)) throw new Error("알림 시각 at은 숫자(밀리초)로 적어 주세요.");
    if (!phone.can.includes("remind")) { toast("이 폰에서는 아직 알림을 쓸 수 없습니다"); return false; }
    if (!app.info) { toast("알림은 앱을 설치한 뒤에 쓸 수 있습니다"); return false; }
    if (at <= Date.now()) { toast("이미 지난 시각입니다"); return false; }
    const who = app.info;
    if (who.allow.remind === undefined) {
      const yes = await confirm(`${who.name}에서 알림을 보내도 될까요? ${asksFor(app, "remind").reason}`, { ok: "허용", cancel: "허용 안 함" });
      if (yes === null) return false;
      await allow(who, yes);
    }
    if (!who.allow.remind) { toast("이 앱의 알림이 꺼져 있습니다. 오른쪽 위 정보에서 켤 수 있습니다"); return false; }
    let now = await phone.alarm(who.app_id);
    if (!now.on) now = await phone.allow(who.app_id, "ask");
    if (!now.on && await confirm("폰 설정에서 알림이 꺼져 있습니다. 설정에서 켜 주세요.", { ok: "설정 열기", cancel: "그대로 두기" })) now = await phone.allow(who.app_id, "settings");
    if (!now.on) { toast("알림이 꺼져 있어 알려 드릴 수 없습니다"); return false; }
    if (!now.exact && !who.allow.late) {
      if (await confirm("제시간에 알리려면 폰 설정에서 '알람 및 리마인더'를 켜야 합니다. 켜지 않으면 늦게 올 수 있습니다.", { ok: "설정 열기", cancel: "늦어도 됨" })) now = await phone.allow(who.app_id, "exact");
      if (!now.exact) { who.allow.late = true; await phone.note(who); }
    }
    await phone.remind(who.app_id, id, at, text);
    return true;
  }
  async function allow(who, yes) { who.allow.remind = yes; await phone.note(who); }

  /* 앱이 보낸 부탁 처리 */
  addEventListener("message", async event => {
    const d = event.data;
    if (!frame || event.source !== frame.contentWindow || d?.capp !== key) return;
    const from = event.source, k = key, sent = frame.sent ??= new Set(), reply = message => from.postMessage({ capp: k, id: d.id, ...message }, "*");
    try {
      if (d.what === "load") reply({ value: await store.load(d.key) });
      if (d.what === "save") { await store.save(d.key, d.value); reply({ value: true }); }
      if (d.what === "remove") { await store.remove(d.key); reply({ value: true }); }
      if (d.what === "confirm") reply({ value: await confirm(d.text, d.names) === true });
      if (d.what === "remind") reply({ value: await remind(d) });
      if (d.what === "unremind") { if (app.info) await phone.unremind?.(app.info.app_id, d.key); reply({ value: true }); }
      if (d.what === "reminders") reply({ value: app.info ? await phone.reminders?.(app.info.app_id) ?? [] : [] });
      if (d.what === "font") reply({ value: await phone.font(d.text, sent) });
      if (d.what === "toast") toast(d.text);
      if (d.what === "back") back();
      if (d.what === "go") {
        if (!app.manifest.pages.includes(d.page)) throw new Error(`pages에 없는 화면입니다: ${d.page}`);
        stack[stack.length - 1].scroll = Number(d.scroll) || 0;
        go(d.page, d.params);
      }
      if (d.what === "ready") {
        fontOk = d.font;
        frame.classList.remove("wait");
        $("stage").querySelectorAll("iframe").forEach(f => { if (f !== frame) f.remove(); });
      }
      if (d.what === "error") throw new Error(d.text);
    } catch (e) {
      errors.push(e.message); console.error(e);
      if (d.id) reply({ error: e.message });
      toast("앱에 오류가 생겼습니다. 오른쪽 위 정보에서 볼 수 있습니다");
      if (d.what === "error") frame?.classList.remove("wait");
    }
  });

  /* 앱 정보 */
  let sure = null;
  const twice = (id, text, work) => { // 되돌릴 수 없는 일은 두 번 눌러야 한다
    const b = $(id), reset = () => { b.textContent = text(); b.classList.remove("sure"); };
    b.onclick = single(async () => {
      if (sure !== id) { sureOff(); sure = id; b.textContent = "한 번 더 누르면 되돌릴 수 없습니다"; b.classList.add("sure"); return; }
      sure = null; await work();
    });
    return reset;
  };
  const resets = [
    twice("wipe", () => "적어 둔 내용 모두 비우기", async () => {
      await store.clear(); info(false);
      const top = stack[stack.length - 1];
      if (!top.page) { info(true); $("wipe").textContent = "비웠습니다"; return; }
      top.scroll = 0; show(); toast("적어 둔 내용을 비웠습니다");
    }),
    twice("gone", () => "보관함에서 지우기", async () => {
      const { app_id, name } = app.info;
      await phone.uninstall(app_id);
      quit(); await draw(); say(`${name} 앱과 적어 둔 내용을 지웠습니다.`);
    })
  ];
  const sureOff = () => { sure = null; resets.forEach(run => run()); };

  function info(on) {
    $("info").hidden = !on; $("more").setAttribute("aria-expanded", on);
    if (!on) return;
    sureOff();
    const m = app.manifest, bell = app.info && asksFor(app, "remind") && phone.can.includes("remind") && app.info.allow.remind !== undefined;
    $("facts").replaceChildren(...[
      ["이름", m.name], ["버전", m.version.name], ["앱 번호", m.app_id], ["파일 지문", app.print], ["크기", size(app.size)], ["규격", `v0.${m.platform_version.min_code}부터`],
      ["글꼴", fontOk ? "공통 글꼴 사용 중" : "공통 글꼴을 불러오지 못했습니다. 지금은 두 폰이 다르게 보일 수 있습니다."],
      ["저장", app.info ? "이 폰에 저장됩니다" : "설치하지 않고 열어서 닫으면 사라집니다"],
      ...(asksFor(app, "remind") ? [["알림", !phone.can.includes("remind") ? "이 폰에서는 아직 쓸 수 없습니다" : !bell ? "아직 쓰지 않았습니다" : app.info.allow.remind ? "켜짐" : "꺼짐"]] : [])
    ].flatMap(([a, b]) => [make("dt", { textContent: a }), make("dd", { textContent: b })]));
    $("bell").hidden = !bell; $("bell").textContent = bell && app.info.allow.remind ? "이 앱의 알림 끄기" : "이 앱의 알림 켜기";
    $("gone").hidden = !app.info;
    $("closeinfo").textContent = stack[0]?.page ? "앱으로 돌아가기" : "보관함으로 돌아가기";
    $("issues").replaceChildren();
    for (const [title, items] of [["앱 오류", errors], ["두 폰이 다를 수 있는 부분", app.warnings]]) if (items.length) $("issues").append(make("b", { textContent: title }), list(items));
  }
  $("more").onclick = () => stack[0]?.page ? info($("info").hidden) : back();
  $("closeinfo").onclick = back;
  $("bell").onclick = single(async () => { await allow(app.info, !app.info.allow.remind); info(true); });

  phone.on("incoming", incoming);
  phone.on("refuse", refuse);
  phone.on("open", (id, params) => single(async () => { quit(); empty(); await start(id, params); })());
  phone.on("theme", theme);
  phone.on("back", () => !$("run").hidden ? back() : $("home").classList.contains("slot") ? empty() : phone.leave());
  draw().catch(e => refuse(e, "보관함을 열지 못했습니다")).finally(() => { bars(); phone.start(); });
}
