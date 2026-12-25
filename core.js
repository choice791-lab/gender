// 공통 앱 파일(.capp): 묶기, 풀기, 검사
const Capp = (() => {
  const SPEC_CODE = 2; // 규격 v0.2
  const LIMIT = { file: 10 * 1024 * 1024, total: 30 * 1024 * 1024, count: 300 };
  const FEATURES = { remind: "알림" }; // req_permissions에 적을 수 있는 폰 기능
  const TYPES = { json: "application/json", html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
  const NAME = /^[a-z0-9_-]+(\/[a-z0-9_-]+)*\.[a-z0-9]+$/;
  const JUNK = /(^|\/)(__macosx\/|\.ds_store$|thumbs\.db$|desktop\.ini$)/i;
  class Problem extends Error { constructor(list) { super(list.join("\n")); this.list = list; } }
  const fail = text => { throw new Problem([text]); };
  const text = bytes => new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const ext = name => name.slice(name.lastIndexOf(".") + 1);

  const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = bytes => { let c = ~0; for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

  // 파일 지문: SHA-256의 앞 8자리
  function sha256(bytes) {
    const primes = [], frac = x => ((x - Math.floor(x)) * 2 ** 32) | 0;
    for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
    const K = primes.map(p => frac(Math.cbrt(p))), H = primes.slice(0, 8).map(p => frac(Math.sqrt(p)));
    const size = ((bytes.length + 72) >> 6) << 6, data = new Uint8Array(size), view = new DataView(data.buffer), w = new Int32Array(64);
    data.set(bytes); data[bytes.length] = 128;
    view.setUint32(size - 8, Math.floor(bytes.length / 2 ** 29)); view.setUint32(size - 4, bytes.length << 3);
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let at = 0; at < size; at += 64) {
      for (let i = 0; i < 64; i++) w[i] = i < 16 ? view.getInt32(at + i * 4) : w[i - 16] + w[i - 7] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10));
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    return H.map(v => (v >>> 0).toString(16).padStart(8, "0")).join("");
  }

  // 파일 여러 개를 공통 앱 파일 하나로 묶는다. 같은 내용이면 언제나 같은 결과가 나온다.
  function pack(files) {
    const names = Object.keys(files).sort((a, b) => (b === "manifest.json") - (a === "manifest.json") || (a < b ? -1 : 1));
    const parts = [], index = [];
    let at = 0;
    for (const name of names) {
      const n = new TextEncoder().encode(name), body = files[name];
      const head = new DataView(new ArrayBuffer(30)), dir = new DataView(new ArrayBuffer(46));
      head.setUint32(0, 0x04034b50, true); dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true);
      for (const [v, o] of [[head, 4], [dir, 6]]) {
        v.setUint16(o, 20, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, crc32(body), true);
        v.setUint32(o + 14, body.length, true); v.setUint32(o + 18, body.length, true); v.setUint16(o + 22, n.length, true);
      }
      dir.setUint32(42, at, true);
      parts.push(new Uint8Array(head.buffer), n, body); index.push(new Uint8Array(dir.buffer), n);
      at += 30 + n.length + body.length;
    }
    const end = new DataView(new ArrayBuffer(22)), size = index.reduce((s, p) => s + p.length, 0);
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, names.length, true); end.setUint16(10, names.length, true);
    end.setUint32(12, size, true); end.setUint32(16, at, true);
    const out = new Uint8Array(at + size + 22);
    let o = 0;
    for (const p of [...parts, ...index, new Uint8Array(end.buffer)]) { out.set(p, o); o += p.length; }
    return out;
  }

  async function inflate(bytes, size) {
    let stream;
    try { stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")); }
    catch { fail("이 브라우저가 오래되어 압축을 풀 수 없습니다. 휴대폰을 업데이트해 주세요."); }
    const reader = stream.getReader(), out = new Uint8Array(size);
    let at = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > size) { reader.cancel(); throw new Error("size"); }
      out.set(value, at); at += value.length;
    }
    if (at !== size) throw new Error("size");
    return out;
  }

  async function unzip(bytes) {
    if (bytes.length > LIMIT.file) fail("파일이 10MB보다 큽니다.");
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map(), bad = [];
    let end = bytes.length - 22;
    while (end >= 0 && end >= bytes.length - 65557 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0 || end < bytes.length - 65557) fail("공통 앱 파일(.capp)이 아니거나 파일이 손상되었습니다.");
    const count = v.getUint16(end + 10, true);
    let at = v.getUint32(end + 16, true), total = 0;
    if (count > LIMIT.count) fail(`안에 든 파일이 ${LIMIT.count}개보다 많습니다.`);
    try {
      for (let i = 0; i < count; i++) {
        if (v.getUint32(at, true) !== 0x02014b50) throw new Error("index");
        const flag = v.getUint16(at + 8, true), way = v.getUint16(at + 10, true), crc = v.getUint32(at + 16, true);
        const packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true), nameLen = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
        at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
        if (name.endsWith("/") || JUNK.test(name)) continue;
        if (!NAME.test(name)) { bad.push(`파일 이름을 바꿔 주세요: ${name} (영어 소문자, 숫자, -, _만 사용)`); continue; }
        if (!(ext(name) in TYPES)) { bad.push(`쓸 수 없는 종류의 파일입니다: ${name}`); continue; }
        if (files.has(name)) { bad.push(`같은 이름의 파일이 두 번 들어 있습니다: ${name}`); continue; }
        if (flag & 1) fail("암호가 걸린 파일은 열 수 없습니다.");
        if (way !== 0 && way !== 8) fail(`지원하지 않는 압축 방식입니다: ${name}`);
        if ((total += size) > LIMIT.total) fail("압축을 푼 크기가 30MB보다 큽니다.");
        if (v.getUint32(from, true) !== 0x04034b50) throw new Error("entry");
        const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true);
        if (start + packed > bytes.length) throw new Error("range");
        const raw = bytes.subarray(start, start + packed), body = way ? await inflate(raw, size) : raw.slice();
        if (body.length !== size || crc32(body) !== crc) throw new Error("crc");
        files.set(name, body);
      }
    } catch (e) { if (e instanceof Problem) throw e; fail("파일이 손상되었습니다. 다시 받아 주세요."); }
    if (bad.length) throw new Problem(bad);
    return files;
  }

  // 열 수 없는 문제는 오류로 던지고, 두 폰이 달라질 수 있는 문제는 경고로 모은다.
  function check(files) {
    const bad = [], warn = [];
    if (!files.has("manifest.json")) {
      const inner = [...files.keys()].some(n => n.endsWith("/manifest.json"));
      fail(inner ? "manifest.json이 폴더 안에 있습니다. 폴더째 묶지 말고, 폴더 안의 파일들을 골라 묶어 주세요." : "manifest.json이 없습니다. 공통 앱 파일인지 확인해 주세요.");
    }
    let m;
    try { m = JSON.parse(text(files.get("manifest.json"))); } catch { fail("manifest.json을 읽을 수 없습니다. 쉼표와 따옴표를 확인해 주세요."); }
    if (!m || typeof m !== "object" || Array.isArray(m)) fail("manifest.json의 내용은 { }로 감싸야 합니다.");
    const word = (v, max) => typeof v === "string" && v.trim() && v.length <= max;
    if (!word(m.app_id, 100) || !/^[a-z0-9]+(\.[a-z0-9_-]+)+$/.test(m.app_id)) bad.push("app_id가 없거나 형식이 다릅니다. 예: kr.capp.checklist");
    if (!word(m.name, 30)) bad.push("name(앱 이름)이 없거나 30자를 넘습니다.");
    if (!word(m.version?.name, 20) || !Number.isInteger(m.version?.code) || m.version.code < 1) bad.push("version에는 name(예: 1.0.0)과 code(1 이상의 정수)가 필요합니다.");
    const min = m.platform_version?.min_code;
    if (!Number.isInteger(min) || min < 1) bad.push("platform_version.min_code가 없습니다. 알림을 쓰는 앱은 2, 나머지는 1을 적습니다.");
    else if (min > SPEC_CODE) bad.push("더 새로운 규격으로 만든 앱입니다. 젠더를 최신으로 바꿔야 열 수 있습니다.");
    const asks = m.req_permissions ?? [];
    if (!Array.isArray(asks)) bad.push("req_permissions는 [ ]로 감싸야 합니다.");
    else for (const p of asks) {
      if (!Object.hasOwn(FEATURES, p?.name)) bad.push(`req_permissions에 쓸 수 없는 폰 기능입니다: ${p?.name}`);
      else if (!word(p.reason, 60)) bad.push(`req_permissions의 ${p.name}에 reason(쓰는 까닭)을 60자 안으로 적어 주세요.`);
      if (min < 2) bad.push("폰 기능을 쓰는 앱은 platform_version.min_code를 2로 적어 주세요.");
    }
    const icon = Array.isArray(m.icons) ? m.icons[0]?.src : null;
    if (typeof icon !== "string" || !files.has(icon) || !/\.(svg|png|jpe?g|webp)$/.test(icon)) bad.push("icons에 적은 그림 파일이 없습니다.");
    for (const n of ["app.js", "app.css"]) if (!files.has(n)) bad.push(`${n}가 없습니다. 쓸 내용이 없으면 빈 파일로 넣어 주세요.`);
    if (!Array.isArray(m.pages) || !m.pages.length) bad.push("pages(화면 목록)가 비어 있습니다.");
    else for (const p of m.pages) if (typeof p !== "string" || !p.startsWith("pages/") || !files.has(p + ".html")) bad.push(`pages에 적은 화면 파일이 없습니다: ${p}.html`);

    const look = (name, rules, list) => { for (const [re, why] of rules) if (re.test(src)) list.push(`${name}: ${why}`); };
    let src;
    for (const [name, body] of files) {
      const kind = ext(name);
      if (!["html", "css", "js", "json"].includes(kind)) continue;
      try { src = text(body); } catch { bad.push(`${name}: 글자 저장 방식을 UTF-8로 바꿔 주세요.`); continue; }
      if (/\p{Emoji_Presentation}|\uFE0F/u.test(src)) warn.push(`${name}: 이모지는 폰마다 그림이 다릅니다. SVG 그림을 쓰세요.`);
      if (kind === "html") {
        look(name, [
          [/<\s*(script|style|link|meta|base|iframe|object|embed)\b/i, "script, style, link, meta, base, iframe, object, embed 태그는 쓸 수 없습니다. 코드는 .js, 모양은 .css 파일에 적어 주세요."],
          [/<[^>]+\son[a-z]+\s*=/i, "onclick 같은 속성은 쓸 수 없습니다. 같은 이름의 .js 파일에 적어 주세요."]], bad);
        look(name, [
          [/<\s*select\b/i, "select는 폰마다 고르는 창이 다릅니다."],
          [/type\s*=\s*["']?(date|time|datetime-local|month|week|color|file|range)\b/i, "날짜, 시간, 색, 파일, 범위 입력 칸은 폰마다 모양이 다릅니다."],
          [/<\s*(audio|video|progress|meter|details)\b/i, "audio, video, progress, meter, details는 폰마다 모양이 다릅니다."]], warn);
      }
      if (kind === "css") look(name, [
        [/@import/i, "@import는 동작하지 않습니다."],
        [/font-family\s*:(?!\s*inherit)|@font-face/i, "글꼴을 바꾸면 폰마다 다르게 보일 수 있습니다."],
        [/prefers-color-scheme/i, "폰의 어두운 화면 설정에 따라 색이 달라집니다."],
        [/url\((?!\s*["']?(common\/|#|data:))/i, "그림은 common/ 폴더의 파일만 쓸 수 있습니다."]], warn);
      if (kind === "js") look(name, [
        [/(^|[^.\w$])(window\.)?(alert|confirm|prompt)\s*\(/m, "alert, confirm, prompt는 동작하지 않습니다. capp.toast, capp.confirm을 쓰세요."],
        [/\b(fetch\s*\(|XMLHttpRequest|WebSocket|EventSource)/, "이 규격에서는 인터넷에 연결할 수 없습니다."],
        [/\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/, "저장은 capp.save를 쓰세요."],
        [/navigator\.(userAgent|platform|vendor)/, "폰 종류에 따라 다르게 동작하면 안 됩니다."],
        [/\btoLocale\w*String\s*\(|\bIntl\./, "날짜와 숫자 표기가 폰마다 다를 수 있습니다."],
        ...(Array.isArray(asks) && asks.some(p => p?.name === "remind") ? [] : [[/\bcapp\.remind\s*\(/, "알림을 쓰려면 manifest.json의 req_permissions에 remind를 적어 주세요."]])], warn);
    }
    if (bad.length) throw new Problem(bad);
    return { manifest: m, warnings: warn, icon };
  }

  async function read(bytes) {
    const files = await unzip(bytes), { manifest, warnings, icon } = check(files), hash = sha256(bytes);
    const url = name => { let s = ""; const b = files.get(name); for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return `data:${TYPES[ext(name)]};base64,${btoa(s)}`; };
    return { files, manifest, warnings, size: bytes.length, hash, print: `${hash.slice(0, 4)}-${hash.slice(4, 8)}`.toUpperCase(), icon: url(icon), url, text: name => files.has(name) ? text(files.get(name)) : "" };
  }
  return { pack, read, sha256, Problem, FEATURES };
})();
