// 폰마다 다른 부분: 보관함 저장, 파일 고르기, 알림. 다른 코드는 어느 폰인지 모른 채 phone만 쓴다.
const phone = (() => {
  const hooks = {}, on = (name, run) => { hooks[name] = run; }; // incoming(파일), refuse(까닭), open(앱, 값), back(), theme(어두움)

  // 안드로이드 젠더 앱 안: 앱과 이어진 통로 하나로 이야기한다. 통로는 젠더 화면만 받고 미니앱은 받지 못한다.
  function android() {
    const waiting = new Map(), early = [];
    let next = 0, port = null;
    const post = message => { if (port) port.postMessage(JSON.stringify(message)); else early.push(message); };
    const ask = (what, data) => new Promise((resolve, reject) => { waiting.set(++next, { resolve, reject }); post({ id: next, what, ...data }); });
    const file = async name => {
      const answer = await fetch(`/file/${name}`, { cache: "no-store" });
      if (!answer.ok) throw new Error("파일을 읽지 못했습니다.");
      return new Uint8Array(await answer.arrayBuffer());
    };
    addEventListener("message", event => {
      if (port || event.data !== "capp-phone" || !event.ports[0]) return;
      port = event.ports[0];
      port.onmessage = async ({ data }) => {
        const d = JSON.parse(data), w = waiting.get(d.id);
        if (w) { waiting.delete(d.id); return d.error ? w.reject(new Error(d.error)) : w.resolve(d.value); }
        if (d.event === "incoming") try { hooks.incoming(await file("incoming")); } catch (e) { hooks.refuse(e.message); }
        if (d.event === "refuse") hooks.refuse(d.text);
        if (d.event === "open") hooks.open(d.app, d.params);
        if (d.event === "theme") hooks.theme(d.dark);
        if (d.event === "back") { post({ what: "backed" }); hooks.back(); }
      };
      early.splice(0).forEach(post);
    });
    return {
      can: ["remind"], history: false,
      start: () => post({ what: "hello" }),
      pick: () => post({ what: "pick" }),
      leave: () => post({ what: "leave" }),
      bars: look => post({ what: "bars", ...look }),
      list: () => ask("list"),
      bytes: file,
      install: info => ask("install", { info }), // 파일은 이미 앱이 들고 있다. 지문이 같은지 앱이 한 번 더 확인한다
      note: info => ask("note", { info }),
      uninstall: app => ask("uninstall", { app }),
      load: async (app, key) => JSON.parse(await ask("load", { app, key }) ?? "null"),
      save: (app, key, value) => ask("save", { app, key, value: JSON.stringify(value) }),
      remove: (app, key) => ask("remove", { app, key }),
      clear: app => ask("clear", { app }),
      remind: (app, key, at, text) => ask("remind", { app, key, at, text }),
      unremind: (app, key) => ask("unremind", { app, key }),
      reminders: app => ask("reminders", { app }),
      alarm: app => ask("alarm", { app }), // { on: 알림이 켜져 있는지, exact: 제시간에 울릴 수 있는지 }
      allow: (app, what) => ask("allow", { app, how: what }) // 폰의 허락을 받고 위와 같은 답을 준다
    };
  }

  // 브라우저 안: 이 주소의 저장 공간을 쓴다. 정한 시간에 알릴 방법이 아직 없다.
  function web() {
    const store = new Promise((resolve, reject) => {
      const open = indexedDB.open("capp", 1);
      open.onupgradeneeded = () => { for (const name of ["info", "file", "data"]) open.result.createObjectStore(name); };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const work = async (mode, run) => {
      const t = (await store).transaction(["info", "file", "data"], mode), r = run(name => t.objectStore(name));
      return new Promise((resolve, reject) => {
        t.oncomplete = () => resolve(r?.result);
        t.onabort = () => reject(new Error("이 브라우저에 저장하지 못했습니다. 남은 공간을 확인해 주세요."));
      });
    };
    const all = app => IDBKeyRange.bound([app], [app, []]);
    // 글꼴 조각표. 앱 화면이 달라고 한 글자가 든 조각만, 한 화면에 한 번씩 건넨다
    const faces = fetch(FONT).then(answer => answer.text()).then(css => [...css.matchAll(/url\((.+?)\)[^}]*?unicode-range:([^;]+);/g)].map(([, url, range]) => ({
      url: new URL(url, FONT), range: range.trim(), spans: range.split(",").map(span => span.trim().slice(2).split("-").map(code => parseInt(code, 16)))
    })));
    faces.catch(() => {});
    const part = face => face.bytes ??= fetch(face.url).then(answer => answer.ok ? answer.arrayBuffer() : Promise.reject(new Error("글꼴을 읽지 못했습니다."))).catch(e => { face.bytes = null; throw e; });
    const look = document.querySelector("meta[name=theme-color]");
    const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const input = Object.assign(document.createElement("input"), { type: "file", id: "file", hidden: true });
    const take = async file => {
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) return hooks.refuse("파일이 10MB보다 큽니다.");
      hooks.incoming(new Uint8Array(await file.arrayBuffer()));
    };
    input.onchange = async () => { await take(input.files[0]); input.value = ""; };
    return {
      can: [], history: true,
      guide: apple && !navigator.standalone, // 아이폰의 브라우저 안이다. 홈 화면에 추가하라고 안내한다
      // 젠더 화면을 폰에 모두 넣어 두면 끝난다. 그 뒤로는 인터넷이 없어도 열린다
      offline: navigator.serviceWorker ? navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(() => true, () => false) : Promise.resolve(false),
      async font(text, sent) {
        const codes = [...text].map(letter => letter.codePointAt(0));
        const need = (await faces).filter(face => !sent.has(face) && codes.some(code => face.spans.some(([from, to = from]) => code >= from && code <= to)));
        need.forEach(face => sent.add(face));
        return Promise.all(need.map(async face => ({ range: face.range, bytes: await part(face) })));
      },
      start() {
        document.body.append(input);
        addEventListener("dragover", e => e.preventDefault());
        addEventListener("drop", e => { e.preventDefault(); take(e.dataTransfer.files[0]); });
      },
      pick: () => input.click(), leave() {}, bars: ({ top }) => { look.content = top; },
      list: () => work("readonly", s => s("info").getAll()),
      bytes: app => work("readonly", s => s("file").get(app)),
      install(info, bytes) {
        navigator.storage?.persist?.(); // 공간이 모자랄 때 폰이 마음대로 지우지 않게 부탁한다
        return work("readwrite", s => { s("info").put(info, info.app_id); s("file").put(bytes, info.app_id); });
      },
      note: info => work("readwrite", s => { s("info").put(info, info.app_id); }),
      uninstall: app => work("readwrite", s => { s("info").delete(app); s("file").delete(app); s("data").delete(all(app)); }),
      load: async (app, key) => JSON.parse(await work("readonly", s => s("data").get([app, key])) ?? "null"),
      save: (app, key, value) => work("readwrite", s => { s("data").put(JSON.stringify(value), [app, key]); }),
      remove: (app, key) => work("readwrite", s => { s("data").delete([app, key]); }),
      clear: app => work("readwrite", s => { s("data").delete(all(app)); })
    };
  }

  return { on, ...(location.hostname === "appassets.androidplatform.net" ? android() : web()) };
})();
