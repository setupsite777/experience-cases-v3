// W1000: сервис-воркер сайта под паролями по компаниям (на основе W927/W999).
// Ключ кладёт страница пароля в IndexedDB на сутки: общий ключ содержимого, номер общего индекса, код и секрет
// пароля. Запросы внутри /experience-cases-v3/ (кроме sw.js, d/, stats/ и страниц пароля) берутся из зашифрованного d/<id>.bin.
//   кадры slides/NN.html — со скриптом метки (код пароля у номера страницы) и счётчиком; плеер — со счётчиком
//   и кнопками «Скачать» (PDF и PPTX с кодом пароля, W1001) и «Выйти» (W1002: ключ стирается, снова пароль);
//   files/<имя>.pdf и .pptx — перенаправление на <имя>-<КОД>.<ext>: файл собирается из шаблона, код вписывается
//   в те же байты (у PPTX пересчитывается CRC-32 частей), открытие PDF и скачивание PPTX — событие;
//   события страниц копятся в очереди (Cache API) и уходят комментарием к задаче закрытого репозитория,
//   зашифрованные открытым ключом дашборда (ECDH P-256 + AES-GCM): прочитать их можно только в дашборде.
// Нет ключа или ключ не подходит — запрос уходит на сервер, а там на любой адрес отвечает страница пароля.
// W1005: выход к паролю обновляет показ. Файлы d/<id>.bin лежат под постоянными именами, Pages отдаёт их
//   с max-age=600, и браузер держит прежнюю версию в своём кэше. Выход стирает ключ, ставит в IndexedDB метку
//   fresh и проверяет новую версию сервис-воркера; после входа файлы d/ берутся с cache: "no-cache" (браузер
//   сверяет их с сервером) — до конца суток этого входа. Cache Storage не трогается: адрес github.io общий
//   у всех сайтов владельца, а у этого сайта там только очередь событий w1k.
// W1010: события идут под код страницы (pc от счётчика), а не под код текущего ключа: вход под другим паролем
//   в соседней вкладке не переписывает чужие показы. У каждого браузера — постоянный номер vid (IndexedDB),
//   у браузера владельца — метка own (ставит дашборд): пакет несёт d и o, дашборд считает визиты по браузеру
//   и умеет скрыть просмотры владельца.
const BASE = "/experience-cases-v3/", DB = "lock-experience-cases-v3-";
const LABEL = "(function(){var C=\"__CODE__\";function f(){if(document.querySelector(\".w1k\"))return;var s=document.querySelector(\".slide\");if(!s)return;var st=document.createElement(\"style\");st.textContent=\".w1k{font-size:15px;line-height:1;opacity:.45;margin-right:14px;letter-spacing:.06em;font-weight:400;pointer-events:none;-webkit-user-select:none;user-select:none}.w1k-solo .w1k{margin-right:0}\";document.head.appendChild(st);var p=s.querySelector(\".pageno\");if(!p){p=document.createElement(\"div\");p.className=\"pageno w1k-solo\";s.appendChild(p)}var e=document.createElement(\"span\");e.className=\"w1k\";e.textContent=C;p.insertBefore(e,p.firstChild)}if(document.readyState===\"loading\")document.addEventListener(\"DOMContentLoaded\",f);else f()})();\n", TRACK = "(function(){\r\n// W1000: счётчик просмотра. Ставит его сервис-воркер в плеер (index.html) и в кадры slides/NN.html; внутри рамки\r\n// плеера не считает — считает сам плеер. Время копится, только пока вкладка видна; один показ слайда — не больше\r\n// 300 с (вкладка, забытая открытой, больше не набирает), показ\r\n// короче 0,8 с (листание) во время не идёт: уходит событием «sk» — слайд открыт, для глубины (W1001).\r\n// События уходят сервис-воркеру, он шифрует их и отправляет.\r\n// W1010: PC — код и номер пароля, под которым страница открыта (вписывает сервис-воркер). Если в другой вкладке\r\n// вошли под другим паролем, события этой страницы всё равно уходят под её код, а не под новый.\r\nvar PC = \"__CODE__\";\r\nif (window.top !== window) return;\r\nvar sw = navigator.serviceWorker && navigator.serviceWorker.controller;\r\nif (!sw) return;\r\nvar CAP = 300000, MIN = 800;\r\nvar sid = Math.random().toString(36).slice(2, 10);\r\nvar direct = /\\/slides\\/(\\d\\d)\\.html$/.exec(location.pathname);\r\nfunction slide() {\r\n  if (direct) return +direct[1];\r\n  var m = /^#s?(\\d+)/.exec(location.hash);\r\n  return m ? +m[1] : 1;\r\n}\r\nvar q = [];\r\nfunction post(flush) {\r\n  if (!q.length && !flush) return;\r\n  try { sw.postMessage({ w1k: q, flush: !!flush, pc: PC }); } catch (e) {}\r\n  q = [];\r\n}\r\nvar mq = window.matchMedia ? matchMedia(\"(pointer:coarse)\").matches : false;\r\nvar tz = \"\";\r\ntry { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || \"\"; } catch (e) {}\r\n// W1010: браузер и система — словами, без строки User-Agent целиком\r\nfunction ua() {\r\n  var s = navigator.userAgent || \"\";\r\n  var b = /YaBrowser\\//.test(s) ? \"Яндекс Браузер\" : /Edg\\//.test(s) ? \"Edge\" : /OPR\\/|Opera/.test(s) ? \"Opera\"\r\n    : /Firefox\\//.test(s) ? \"Firefox\" : /Chrome\\//.test(s) ? \"Chrome\" : /Safari\\//.test(s) ? \"Safari\" : \"другой браузер\";\r\n  var o = /Windows/.test(s) ? \"Windows\" : /iPhone|iPad|iPod/.test(s) ? \"iOS\" : /Android/.test(s) ? \"Android\"\r\n    : /Mac OS X/.test(s) ? (mq ? \"iPadOS\" : \"macOS\") : /CrOS/.test(s) ? \"ChromeOS\" : /Linux/.test(s) ? \"Linux\" : \"\";\r\n  return o ? b + \" · \" + o : b;\r\n}\r\nq.push([\"open\", Date.now(), sid, { m: mq ? 1 : 0, w: screen.width, h: screen.height, l: navigator.language || \"\", z: tz,\r\n  p: direct ? \"slide\" : \"deck\", u: ua() }]);\r\n// показ слайда: acc — сколько видимого времени уже набрано (не больше CAP); fresh — показ ещё не отправлен\r\n// skd — листание этого показа уже отправлено\r\nvar cur = slide(), fresh = 1, acc = 0, skd = 0, t0 = document.visibilityState === \"visible\" ? performance.now() : 0;\r\nfunction skim() {\r\n  if (fresh && !skd && acc > 0) { q.push([\"sk\", Date.now(), sid, cur]); skd = 1; }\r\n}\r\nfunction close() {\r\n  if (!t0) return;\r\n  var ms = Math.round(performance.now() - t0);\r\n  t0 = 0;\r\n  var add = Math.max(0, Math.min(ms, CAP - acc));\r\n  acc += add;\r\n  if (fresh && acc < MIN) return;\r\n  if (!fresh && !add) return;\r\n  q.push([\"sv\", Date.now(), sid, cur, fresh ? acc : add, fresh]);\r\n  fresh = 0;\r\n}\r\nfunction check() {\r\n  var s = slide();\r\n  if (s === cur) return;\r\n  close(); skim();\r\n  cur = s; fresh = 1; acc = 0; skd = 0;\r\n  if (document.visibilityState === \"visible\") t0 = performance.now();\r\n  post(false);\r\n}\r\ndocument.addEventListener(\"visibilitychange\", function () {\r\n  if (document.visibilityState === \"hidden\") { close(); skim(); post(true); }\r\n  else if (!t0) t0 = performance.now();\r\n});\r\naddEventListener(\"pagehide\", function () { close(); skim(); post(true); });\r\n// кнопка «Выйти» (W1002): показ закрывается и уходит до того, как сервис-воркер сотрёт ключ\r\naddEventListener(\"w1k-out\", function () { close(); skim(); post(true); });\r\naddEventListener(\"hashchange\", check);\r\ntry {\r\n  var rs = history.replaceState;\r\n  history.replaceState = function () { var r = rs.apply(this, arguments); setTimeout(check, 0); return r; };\r\n} catch (e) {}\r\nsetInterval(check, 1000);\r\n// раз в 30 с — текущий показ закрывается и открывается заново: долгий показ одного слайда не теряется при обрыве\r\nsetInterval(function () {\r\n  if (!t0 || performance.now() - t0 < 30000) { post(false); return; }\r\n  close(); t0 = performance.now(); post(false);\r\n}, 30000);\r\npost(false);\r\n})();\r\n", DL = "(function(){\n// W1001: кнопка «Скачать» в панели плеера — PDF открывается в браузере, PPTX скачивается. Ссылки ведут на файлы\n// с кодом пароля; файл собирает и считает сервис-воркер. Вставляет её сервис-воркер только в плеер (index.html),\n// C сервис-воркер заменяет объектом {code, name, pdf, pptx, base, db}: код пароля, имя файлов, размеры шаблонов\n// в байтах, адрес сайта и имя базы ключа.\n// W1002: кнопка «Выйти» в конце панели — счётчик досылает показ, сервис-воркер стирает ключ, открывается пароль.\nvar C = \"__CODE__\";\nif (window.top !== window || !C || !C.code) return;\nvar bar = document.getElementById(\"bar\"), after = document.getElementById(\"bGrid\");\nif (!bar || !after || document.getElementById(\"bDl\")) return;\nvar NB = \" \";\nfunction mb(n) { return n ? NB + \"·\" + NB + (n / 1048576).toFixed(1).replace(\".\", \",\") + NB + \"МБ\" : \"\"; }\nvar st = document.createElement(\"style\");\nst.textContent = \"#dlm{position:absolute;right:6px;bottom:calc(100% + 8px);z-index:11;min-width:248px;padding:6px;\"\n  + \"background:var(--panel,rgba(24,24,24,.94));border:1px solid var(--line,rgba(255,255,255,.14));border-radius:12px;\"\n  + \"-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}\"\n  + \"#dlm[hidden]{display:none}#dlm.down{bottom:auto;top:calc(100% + 8px)}\"\n  + \"#dlm a{display:flex;flex-direction:column;gap:3px;padding:9px 12px;border-radius:8px;color:var(--fg,#fff);text-decoration:none}\"\n  + \"#dlm a:hover,#dlm a:focus-visible{background:rgba(255,255,255,.08);outline:none}\"\n  + \"#dlm b{font-weight:600;font-size:15px;line-height:1.2}#dlm small{font-size:13px;line-height:1.2;color:var(--mut,#9a9a9a)}\"\n  // W1002: с кнопкой «Выйти» панель на телефоне шире на 49 px — кнопки и разделители уже, счётчик «1 / 22» не сжимается\n  + \"@media (max-width:640px){#bar .ib{min-width:34px;padding:0 7px}#bar .sep{margin:0 2px}}\";\ndocument.head.appendChild(st);\nvar b = document.createElement(\"button\");\nb.className = \"ib\"; b.id = \"bDl\"; b.type = \"button\"; b.title = C.pptx ? \"Скачать PDF или PPTX\" : \"Скачать PDF\";\nb.setAttribute(\"aria-label\", \"Скачать файлы\");\nb.setAttribute(\"aria-haspopup\", \"menu\"); b.setAttribute(\"aria-expanded\", \"false\");\nb.innerHTML = '<svg viewBox=\"0 0 24 24\"><path d=\"M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14\"/></svg>';\nafter.insertAdjacentElement(\"afterend\", b);\nvar m = document.createElement(\"div\");\nm.id = \"dlm\"; m.setAttribute(\"role\", \"menu\"); m.setAttribute(\"aria-label\", \"Файлы колоды\"); m.hidden = true;\nfunction hide() { m.hidden = true; b.setAttribute(\"aria-expanded\", \"false\"); }\nfunction show() {\n  m.hidden = false; b.setAttribute(\"aria-expanded\", \"true\");\n  m.classList.toggle(\"down\", bar.getBoundingClientRect().top < m.offsetHeight + 16);\n  var a = m.querySelector(\"a\"); if (a) a.focus({ preventScroll: true });\n}\nfunction item(ext, what, len, save) {\n  var f = C.name + \"-\" + C.code + \".\" + ext, a = document.createElement(\"a\");\n  a.href = \"files/\" + f; a.setAttribute(\"role\", \"menuitem\");\n  if (save) a.setAttribute(\"download\", f); else { a.target = \"_blank\"; a.rel = \"noopener\"; }\n  var t = document.createElement(\"b\"), s = document.createElement(\"small\");\n  t.textContent = ext.toUpperCase(); s.textContent = what + mb(len);\n  a.appendChild(t); a.appendChild(s);\n  a.addEventListener(\"click\", function () { setTimeout(hide, 0); });\n  m.appendChild(a);\n}\nitem(\"pdf\", \"открыть в\" + NB + \"браузере\", C.pdf, 0);\nif (C.pptx) item(\"pptx\", \"скачать для PowerPoint\", C.pptx, 1);   // W1014: у версии без PPTX — только PDF\nbar.appendChild(m);\nb.addEventListener(\"click\", function () { if (m.hidden) show(); else hide(); });\nvar last = document.getElementById(\"bHelp\") || b, sep = document.createElement(\"span\");\nsep.className = \"sep\";\nvar x = document.createElement(\"button\");\nx.className = \"ib\"; x.id = \"bOut\"; x.type = \"button\"; x.title = \"Выйти\" + NB + \"— снова ввести пароль\";\nx.setAttribute(\"aria-label\", \"Выйти\");\nx.innerHTML = '<svg viewBox=\"0 0 24 24\"><path d=\"M10 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H10M14.5 8l4 4-4 4M18.5 12H9.5\"/></svg>';\nlast.insertAdjacentElement(\"afterend\", sep);\nsep.insertAdjacentElement(\"afterend\", x);\nfunction wipe(then) {          // запасной путь: сервис-воркер не ответил — ключ стирает сама страница\n  try {\n    var r = indexedDB.open(C.db, 1);\n    r.onupgradeneeded = function () { r.result.createObjectStore(\"k\"); };\n    r.onerror = then;\n    r.onsuccess = function () {\n      var tx = r.result.transaction(\"k\", \"readwrite\");\n      tx.objectStore(\"k\").delete(\"key\");\n      tx.oncomplete = tx.onerror = tx.onabort = then;\n    };\n  } catch (e) { then(); }\n}\nx.addEventListener(\"click\", function () {\n  if (x.disabled) return;\n  x.disabled = true;\n  var done = 0;\n  function go() { if (done) return; done = 1; wipe(function () { location.replace(C.base || \"./\"); }); }\n  try { dispatchEvent(new Event(\"w1k-out\")); } catch (e) {}\n  var sw = navigator.serviceWorker && navigator.serviceWorker.controller;\n  if (!sw || !window.MessageChannel) return go();\n  var ch = new MessageChannel();\n  ch.port1.onmessage = go;\n  try { sw.postMessage(\"out\", [ch.port2]); } catch (e) { return go(); }\n  setTimeout(go, 3000);\n});\ndocument.addEventListener(\"click\", function (e) {\n  if (!m.hidden && !m.contains(e.target) && !b.contains(e.target)) hide();\n}, true);\ndocument.addEventListener(\"keydown\", function (e) {\n  if (e.key === \"Escape\" && !m.hidden) { e.stopPropagation(); hide(); b.focus(); }\n}, true);\n})();\n";
const OWN = new Set([BASE + "sw.js", BASE + "404.html"]);
const Q_URL = BASE + "__w1k_queue";
const td = new TextDecoder(), te = new TextEncoder();
let st = null, index = null, stamped = {};
// gone — человек вышел (W1002): до нового пароля (сообщение reset) запросы идут мимо ключа, на страницу пароля;
// keyRead — чтение ключа для последних событий: выход ждёт его, чтобы события перед выходом не потерялись
let gone = false, keyRead = Promise.resolve();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  const d = e.data;
  if (d === "reset") {
    st = null; index = null; stamped = {}; gone = false;
    if (e.ports[0]) e.ports[0].postMessage("ok");
    return;
  }
  if (d === "out") {
    gone = true;
    e.waitUntil(keyRead.then(() => idbDel("key")).then(() => idbPut("fresh", Date.now())).then(() => {
      st = null; index = null; stamped = {};
      if (e.ports[0]) e.ports[0].postMessage("ok");
      return self.registration.update().catch(() => {});   // W1005: новая версия сервис-воркера — сразу
    }));
    return;
  }
  if (d && Array.isArray(d.w1k)) {
    const k = getKey();
    keyRead = k.catch(() => null);
    e.waitUntil(onEvents(d.w1k, !!d.flush, k, d.pc));
  }
});

function idbGet(name) {
  return new Promise((res) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onerror = () => res(null);
    r.onsuccess = () => {
      const q = r.result.transaction("k").objectStore("k").get(name);
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => res(null);
    };
  });
}

function idbSet(name, val) {          // val === undefined — удалить запись
  return new Promise((res) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onerror = () => res();
    r.onsuccess = () => {
      const tx = r.result.transaction("k", "readwrite");
      if (val === undefined) tx.objectStore("k").delete(name); else tx.objectStore("k").put(val, name);
      tx.oncomplete = tx.onerror = tx.onabort = () => res();
    };
  });
}
const idbDel = (name) => idbSet(name), idbPut = (name, val) => idbSet(name, val);

async function getKey() {
  if (st && Date.now() < st.exp) return st;
  st = null; index = null; stamped = {};
  const v = await idbGet("key");
  if (v && v.exp && Date.now() > v.exp) await idbDel("fresh");   // W1005: сутки входа после выхода прошли
  if (!v || !v.ck || !v.code || Date.now() > v.exp) return null;
  st = { key: await crypto.subtle.importKey("raw", v.ck, "AES-GCM", false, ["decrypt"]), idx: v.idx, code: v.code,
         tid: v.tid, exp: v.exp, fresh: !!(await idbGet("fresh")) };
  return st;
}

// W1005: после выхода — файл сверяется с сервером, а не берётся из кэша браузера
const getD = (id, s) => fetch(BASE + "d/" + id + ".bin", s.fresh ? { cache: "no-cache" } : undefined);

async function dec(buf, k) {
  const b = new Uint8Array(buf);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, k, b.subarray(12));
}

async function getIndex(s) {
  if (index) return index;
  const r = await fetch(BASE + "d/" + s.idx + ".bin", { cache: "no-cache" });
  if (!r.ok) throw new Error("index " + r.status);
  index = JSON.parse(td.decode(await dec(await r.arrayBuffer(), s.key)));
  await saveQ(index.track);
  return index;
}

const text = (s, code) => new Response(s, { status: code, headers: { "content-type": "text/plain; charset=utf-8" } });

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;
  if (!u.pathname.startsWith(BASE) || OWN.has(u.pathname) || u.pathname.startsWith(BASE + "d/")
      || u.pathname.startsWith(BASE + "stats/")) return;
  e.respondWith(serve(e.request, u, e));
});

async function serve(req, u, ev) {
  if (gone) return fetch(req);
  const s = await getKey();
  if (!s) return fetch(req);
  let ix;
  try { ix = await getIndex(s); } catch (err) { st = null; index = null; return fetch(req); }
  ev.waitUntil(flushSoon(false));
  let rel = decodeURIComponent(u.pathname.slice(BASE.length));
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  const fm = new RegExp("^files/" + ix.name.replace(/[.-]/g, "\\$&") + "(?:-([0-9A-Z]{6}))?\\.(pdf|pptx)$").exec(rel);
  if (fm) return file(fm, s, ix, ev);
  const f = ix.files[rel];
  if (!f) return text("Не найдено", 404);
  const r = await getD(f[0], s);
  if (!r.ok) return text("Не загрузилось, обновите страницу", 502);
  let body = await dec(await r.arrayBuffer(), s.key);
  if (rel === "index.html" || /^slides\/\d\d\.html$/.test(rel)) body = inject(body, rel, s, ix);
  const h = { "content-type": f[1], "cache-control": "no-store" };
  if (f[3]) h["content-disposition"] = f[3];
  return new Response(body, { status: 200, headers: h });
}

function inject(buf, rel, s, ix) {
  const code = s.code;
  let t = td.decode(buf);
  // плеер — кнопка «Скачать» (W1001): ссылки на файлы с кодом пароля и их размеры
  // W1014: у версии без PPTX размер 0 — кнопка «Скачать» показывает только PDF
  const dl = () => JSON.stringify({ code, name: ix.name, pdf: ix.tpl.pdf.len, pptx: ix.tpl.pptx ? ix.tpl.pptx.len : 0,
                                    base: BASE, db: DB });
  const add = (rel === "index.html" ? "<script>" + DL.replace('"__CODE__"', dl) + "</script>"
               : "<script>" + LABEL.replace("__CODE__", code) + "</script>")
    + "<script>" + TRACK.replace('"__CODE__"', JSON.stringify({ c: code, t: s.tid })) + "</script>";
  const i = t.lastIndexOf("</body>");
  t = i >= 0 ? t.slice(0, i) + add + t.slice(i) : t + add;
  return te.encode(t);
}

// ---- PDF и PPTX с кодом пароля

const put = (b, at, s) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); };
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function stampPdf(b, t, code) {
  const w = [...code].reduce((a, c) => a + t.helv[c], 0) * t.size / 1000 + t.tc * code.length;
  for (const s of t.stamps) {
    put(b, s.x, (s.right - w).toFixed(2).padStart(7, "0"));
    put(b, s.c, code);
  }
  for (const o of t.kw) put(b, o, code);
  return b;
}

function stampPptx(b, t, code) {
  for (const o of t.code) put(b, o, code);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (const c of t.crc) {
    const v = crc32(b.subarray(c.s, c.s + c.n));
    for (const a of c.at) dv.setUint32(a, v, true);
  }
  return b;
}

async function file(m, s, ix, ev) {
  const ext = m[2], want = ix.name + "-" + s.code + "." + ext;
  if (!ix.tpl[ext]) return text("Не найдено", 404);
  if (m[1] !== s.code) return Response.redirect(BASE + "files/" + want, 302);
  let body = stamped[ext];
  if (!body) {
    const t = ix.tpl[ext];
    const r = await getD(t.id, s);
    if (!r.ok) return text("Не загрузилось, обновите страницу", 502);
    const b = new Uint8Array(await dec(await r.arrayBuffer(), s.key));
    body = ext === "pdf" ? stampPdf(b, t, s.code) : stampPptx(b, t, s.code);
    stamped[ext] = body;
  }
  ev.waitUntil(onEvents([[ext, Date.now()]], false));
  const h = { "content-type": ext === "pdf" ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.presentationml.presentation",
              "cache-control": "no-store",
              "content-disposition": (ext === "pdf" ? "inline" : "attachment") + '; filename="' + want + '"' };
  return new Response(body.slice(0), { status: 200, headers: h });
}

// ---- события: очередь, шифр, отправка

let queue = null, track = null, lastFlush = 0, flushing = null, vid = null;
const lastFile = {};

// W1010: постоянный номер браузера — 8 случайных знаков, без данных о человеке
async function getVid() {
  if (vid) return vid;
  vid = await idbGet("vid");
  if (!vid) {
    vid = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 8);
    await idbPut("vid", vid);
  }
  return vid;
}

async function loadQ() {
  if (queue) return queue;
  try {
    const r = await (await caches.open("w1k")).match(Q_URL);
    const v = r ? await r.json() : {};
    queue = Array.isArray(v.q) ? v.q : [];
    track = track || v.track || null;
  } catch (e) { queue = []; }
  return queue;
}
async function saveQ(tr) {
  if (tr) track = tr;
  await loadQ();
  try {
    await (await caches.open("w1k")).put(Q_URL, new Response(JSON.stringify({ q: queue, track })));
  } catch (e) {}
}

async function onEvents(list, flush, k, pc) {
  const s = await (k || getKey());
  if (!s) return;
  try { await getIndex(s); } catch (e) { return; }
  // код страницы — от счётчика; старый счётчик без pc и события самого воркера (PDF, PPTX) — под код ключа
  const own = pc && typeof pc.c === "string" && /^[0-9A-Z]{6}$/.test(pc.c);
  const c = own ? pc.c : s.code, t = own ? String(pc.t || "") : s.tid;
  const d = await getVid(), o = (await idbGet("own")) ? 1 : 0;
  const q = await loadQ();
  for (const e of list) {
    if (!Array.isArray(e) || typeof e[0] !== "string") continue;
    if (e[0] === "pdf" || e[0] === "pptx") {
      if (Date.now() - (lastFile[e[0]] || 0) < 10000) continue;
      lastFile[e[0]] = Date.now();
    }
    q.push({ c, t, d, o, e });
  }
  if (q.length > 3000) q.splice(0, q.length - 3000);
  await saveQ();
  await flushSoon(flush);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function flushSoon(force) {
  const q = await loadQ();
  if (!q.length) return;
  const now = Date.now();
  if (!force && now - lastFlush < 60000) return;     // обычные события — пакетом раз в минуту, уход со страницы — сразу
  const wait = Math.max(0, lastFlush + 15000 - now);   // не чаще раза в 15 с: лимит GitHub на запись общий
  if (wait) await sleep(wait);
  if (flushing) return flushing;
  flushing = doFlush().finally(() => { flushing = null; });
  return flushing;
}

function b64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

async function seal(pubJwk, str) {
  const pub = await crypto.subtle.importKey("jwk", pubJwk, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, eph.privateKey, 256);
  const k = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", bits), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, te.encode(str)));
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const out = new Uint8Array(raw.length + 12 + ct.length);
  out.set(raw, 0); out.set(iv, raw.length); out.set(ct, raw.length + 12);
  return b64(out);
}

async function doFlush() {
  const q = await loadQ();
  if (!q.length || !track) return;
  lastFlush = Date.now();
  const take = q.slice(0, 400), groups = new Map(), sent = new Set();
  for (const it of take) {
    const k = it.c + "|" + it.t + "|" + (it.d || "") + "|" + (it.o || 0);
    if (!groups.has(k)) groups.set(k, { c: it.c, t: it.t, d: it.d || "", o: it.o || 0, items: [] });
    groups.get(k).items.push(it);
  }
  for (const g of groups.values()) {
    // номер пакета — от содержимого: ответ GitHub потерялся, пакет ушёл повторно — дашборд посчитает его один раз
    const e = g.items.map((x) => x.e);
    const b = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(g.c + g.d + JSON.stringify(e))))).slice(0, 16);
    const pk = { v: 1, c: g.c, t: g.t, b, e };
    if (track.ver) pk.s = track.ver;     // W1014: метка версии колоды; без неё — версия 3
    if (g.d) pk.d = g.d;
    if (g.o) pk.o = 1;
    const body = "w1k:" + await seal(track.pub, JSON.stringify(pk));
    let r = null;
    try {
      r = await fetch("https://api.github.com/repos/" + track.repo + "/issues/" + track.issue + "/comments", {
        method: "POST", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { "Authorization": "Bearer " + track.token, "Accept": "application/vnd.github+json",
                   "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
    } catch (e) { r = null; }
    if (!r || !r.ok) break;          // сеть или лимит: очередь остаётся, повтор при следующем событии
    for (const it of g.items) sent.add(it);
  }
  if (sent.size) {
    queue = q.filter((it) => !sent.has(it));
    await saveQ();
  }
}
