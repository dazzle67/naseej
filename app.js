'use strict';
const $ = id => document.getElementById(id);
const MAX = 6e6, CAP = 20000, SAVE = 400000, GHOST = 14, ROW = 1.3; // ROW: ارتفاع الغرزة إلى عرضها
const num = n => n.toLocaleString('en-US');
const count = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n % 100 > 2 && n % 100 < 11 ? num(n) + ' ' + few : num(n) + ' ' + many;
const letters = n => count(n, 'حرف واحد', 'حرفان', 'أحرف', n % 100 > 10 ? 'حرفًا' : 'حرف');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- قراءة التسلسل ---------- */
const IUPAC = {A:'A',C:'C',G:'G',T:'T',R:'AG',Y:'CT',S:'CG',W:'AT',K:'GT',M:'AC',B:'CGT',D:'AGT',H:'ACT',V:'ACG',N:'ACGT'};
const PAIR = {A:'T',C:'G',G:'C',T:'A',R:'Y',Y:'R',S:'S',W:'W',K:'M',M:'K',B:'V',V:'B',D:'H',H:'D',N:'N'};
const flip = s => { let o = ''; for (let i = s.length - 1; i >= 0; i--) o += PAIR[s[i]] || 'N'; return o; };

// أول سجل في النص. يرجع null إذا لم توجد حروف.
function parse(text) {
  const lines = text.split(/\r?\n/); let head = '', body = [], more = false;
  for (const l of lines) {
    if (l.trim()[0] === '>') { if (body.length) { more = true; break; } head = l.trim().slice(1); }
    else if (l.trim()) body.push(l);
  }
  let s = body.join('').toUpperCase().replace(/[^A-Z*]/g, '');
  if (!s) return null;
  const probe = s.slice(0, 5000), dna = (probe.match(/[ACGTUN]/g) || []).length / probe.length > .9;
  if (dna) s = s.replace(/U/g, 'T').replace(/[^ACGTRYSWKMBDHVN]/g, 'N');
  const m = head.match(/^\S+?:c?(\d+)-(\d+)/);
  const off = m && Math.abs(m[2] - m[1]) + 1 === s.length ? Math.min(m[1], m[2]) - 1 : 0;
  return {head, s, dna, off, more};
}

/* ---------- الحالة ---------- */
let S = {head:'', s:'', dna:true, off:0}, cls = new Uint8Array(0), W = 100, rows = 1, tex = null;
let hits = [], cur = -1, note = '', view = {x:50, y:50, s:5}, anim = 0, dirty = 0;
const cv = $('map'), g = cv.getContext('2d');
let vw = 0, vh = 0, box = {x:0, y:0, w:1, h:1}, C = {};

// أربعة خيوط: للـ DNA حسب الحرف، وللبروتين حسب طبيعة الحمض (كاره للماء، قطبي، قاعدي، حامضي)
const threadOf = (c, dna) => { const i = dna ? 'ACGT'.indexOf(c) : ['DE','STNQCYGH','AVLIMFWP','KR'].findIndex(x => x.includes(c)); return i < 0 ? 4 : i; };
const colors = () => { const st = getComputedStyle(document.documentElement), v = n => st.getPropertyValue('--' + n).trim();
  C = {bg:v('bg'), hit:v('hit'), ink:v('ink'), card:v('card'), t:[v('red'), v('wool'), v('brown'), v('orange'), '#8b8078'], l:['#fff', '#1d1310', '#fff', '#1d1310', '#fff']}; };

/* ---------- الرسم ---------- */
function weave() { // عرض السجادة يناسب الشاشة، وكل حرف بكسل واحد في صورة النظرة العامة
  const n = S.s.length;
  W = Math.max(10, Math.round(Math.sqrt(n * ROW * box.w / box.h) / 10) * 10);
  rows = Math.max(1, Math.ceil(n / W));
  tex = document.createElement('canvas'); tex.width = W; tex.height = rows;
  const t = tex.getContext('2d'), im = t.createImageData(W, rows), px = new Uint32Array(im.data.buffer);
  const rgb = C.t.map(h => { const v = parseInt(h.slice(1), 16); return (255 << 24 | (v & 255) << 16 | (v >> 8 & 255) << 8 | v >> 16) >>> 0; });
  for (let i = 0; i < n; i++) px[i] = rgb[cls[i]];
  t.putImageData(im, 0, 0);
}
const sx = x => box.x + box.w / 2 + (x - view.x) * view.s;
const sy = y => box.y + box.h / 2 + (y - view.y) * view.s;
const wx = x => (x - box.x - box.w / 2) / view.s + view.x;
const wy = y => (y - box.y - box.h / 2) / view.s + view.y;
const firstHit = pos => { let a = 0, b = hits.length; while (a < b) { const m = a + b >> 1; if (hits[m].e <= pos) a = m + 1; else b = m; } return a; };

// مستطيلات الموضع على السجادة، صفًا صفًا
function* pieces(h) {
  for (let r = Math.floor(h.s / W); r * W < h.e; r++) { const a = Math.max(h.s, r * W), b = Math.min(h.e, r * W + W); yield [a - r * W, r, b - a]; }
}
function draw() {
  dirty = 0; const s = view.s, rh = s * ROW, n = S.s.length;
  g.fillStyle = C.bg; g.fillRect(0, 0, vw, vh);
  if (!n) return;
  const r0 = Math.max(0, Math.floor(wy(0) / ROW)), r1 = Math.min(rows - 1, Math.floor(wy(vh) / ROW));
  const far = s < 7, ghost = s >= 13 ? GHOST : 0;
  const c0 = Math.max(0, Math.floor(wx(0))), c1 = Math.min(W + ghost - 1, Math.floor(wx(vw)));
  const lit = new Set();
  if (far) { g.imageSmoothingEnabled = s < 1; g.drawImage(tex, sx(0), sy(0), W * s, rows * rh); }
  else {
    const gap = Math.max(.6, s * .05), paths = C.t.map(() => new Path2D());
    if (hits.length) for (let r = r0; r <= r1; r++) { const a = r * W + c0, b = Math.min(n, r * W + c1 + 1);
      for (let k = firstHit(a); k < hits.length && hits[k].s < b; k++) for (let i = Math.max(a, hits[k].s); i < Math.min(b, hits[k].e); i++) lit.add(i); }
    const cells = (keep, path) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * W + c; if (i >= n) break; if (keep(i, c)) path(i, c, r); } };
    const cell = (i, c, r) => paths[cls[i]].rect(sx(c) + gap / 2, sy(r * ROW) + gap, s - gap, rh - gap * 2);
    const paint = () => paths.forEach((p, k) => { g.fillStyle = C.t[k]; g.fill(p); paths[k] = new Path2D(); });
    const type = (i, c, r) => { g.fillStyle = C.l[cls[i]]; g.fillText(S.s[i], sx(c + .5), sy((r + .53) * ROW)); };
    g.font = '700 ' + s * .62 + 'px "Martian Mono",Consolas,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    // غير المطابق وبداية السطر التالي (المكررة عند الحافة) باهتان
    const dim = (i, c) => c >= W || hits.length && !lit.has(i);
    g.globalAlpha = .3; cells(dim, cell); paint(); if (s >= 13) { g.globalAlpha = .6; cells(dim, type); }
    g.globalAlpha = 1; cells((i, c) => !dim(i, c), cell); paint(); if (s >= 13) cells((i, c) => !dim(i, c), type);
  }
  if (hits.length && far) {
    g.globalAlpha = .42; g.fillStyle = C.bg; g.fillRect(sx(0), sy(0), W * s, rows * rh); g.globalAlpha = 1; g.fillStyle = C.hit;
    for (const h of hits) for (const [c, r, len] of pieces(h)) { const w = Math.max(3, len * s), t = Math.max(3, rh); g.fillRect(sx(c), sy(r * ROW), w, t); }
  }
  const h = hits[cur];
  if (h) {
    const t = Math.max(2.5, Math.min(5, s * .16)); g.lineWidth = t; g.strokeStyle = far ? C.ink : C.hit;
    const c = h.s % W, r = Math.floor(h.s / W), over = c + h.e - h.s - W, frame = (c, r, len) => g.strokeRect(sx(c) - t / 2, sy(r * ROW) - t / 2, Math.max(4, len * s) + t, Math.max(4, rh) + t);
    if (over > 0 && over <= ghost) frame(c, r, h.e - h.s); else for (const p of pieces(h)) frame(...p);
  }
  if (rh >= 16) { // رقم أول حرف ظاهر في كل سطر
    g.font = '500 14px "Martian Mono",Consolas,monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
    const w = num(n + S.off).length * 10 + 14, x = Math.max(0, sx(0) - w);
    for (let r = r0; r <= r1; r++) { const p = r * W + Math.max(0, Math.ceil(wx(x + w) - .01)); if (p >= n || p >= r * W + W) continue;
      g.globalAlpha = .88; g.fillStyle = C.bg; g.fillRect(x, sy(r * ROW), w, rh + 1); g.globalAlpha = 1; g.fillStyle = C.ink; g.fillText(num(p + 1 + S.off), x + 6, sy((r + .53) * ROW)); }
  }
  const mark = $('track').lastElementChild; // الجزء الظاهر من التسلسل
  if (mark) { const a = Math.max(0, r0 * W), b = Math.min(n, (r1 + 1) * W); mark.style.left = a / n * 100 + '%'; mark.style.width = Math.max(0, b - a) / n * 100 + '%'; }
}
const redraw = () => { if (!dirty) dirty = requestAnimationFrame(draw); };

/* ---------- الكاميرا ---------- */
const whole = () => ({x: W / 2, y: rows * ROW / 2, s: Math.min(40, box.w / W, box.h / (rows * ROW))});
const clamp = () => { view.s = Math.min(64, Math.max(whole().s * .7, view.s)); view.x = Math.min(W, Math.max(0, view.x)); view.y = Math.min(rows * ROW, Math.max(0, view.y)); };
// مسار van Wijk: يبتعد ثم يقترب، فترى أين كنت وإلى أين وصلت
function fly(to) {
  cancelAnimationFrame(anim); if (calm.matches || document.hidden) { view = to; redraw(); return; }
  const from = {...view}, rho = 1.35, w0 = box.w / from.s, w1 = box.w / to.s, dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy);
  let len, at;
  if (d < 1e-3) { const k = Math.log(w1 / w0); len = Math.abs(k) / rho; at = t => [0, w0 * Math.exp(k * t)]; }
  else {
    const r2 = rho * rho, q = r2 * r2 * d * d, b0 = (w1 * w1 - w0 * w0 + q) / (2 * w0 * r2 * d), b1 = (w1 * w1 - w0 * w0 - q) / (2 * w1 * r2 * d);
    const a0 = -Math.asinh(b0), a1 = -Math.asinh(b1); len = (a1 - a0) / rho;
    at = t => { const z = rho * t * len + a0; return [w0 / (r2 * d) * (Math.cosh(a0) * Math.tanh(z) - Math.sinh(a0)) / d, w0 * Math.cosh(a0) / Math.cosh(z)]; };
  }
  const ms = Math.min(1700, Math.max(350, len * 420)), t0 = performance.now();
  const step = now => { const p = Math.min(1, Math.max(0, (now - t0) / ms)), e = p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2, [u, w] = at(e);
    view = p === 1 ? to : {x: from.x + dx * u, y: from.y + dy * u, s: box.w / w}; draw(); if (p < 1) anim = requestAnimationFrame(step); };
  anim = requestAnimationFrame(step);
}
function visit(h) {
  const len = h.e - h.s, c = h.s % W, r = Math.floor(h.s / W), oneRow = c + len <= W + GHOST;
  const w = oneRow ? len : W, k = oneRow ? 1 : Math.ceil((c + len) / W);
  const side = Math.max(0, num(S.s.length + S.off).length * 10 + 24 - box.x), free = box.w - side; // side: عرض أرقام الأسطر
  const s = Math.min(44, Math.max(whole().s, Math.min(free * .92 / w, box.h * .8 / (k * ROW))));
  fly({x: (oneRow ? c + len / 2 : W / 2) - side / 2 / s, y: (r + k / 2) * ROW, s});
}
const zoom = (f, x = box.x + box.w / 2, y = box.y + box.h / 2) => { cancelAnimationFrame(anim); const a = wx(x), b = wy(y); view.s *= f; clamp(); view.x += a - wx(x); view.y += b - wy(y); clamp(); redraw(); };

/* ---------- البحث ---------- */
function scan(q, miss) {
  const out = [], s = S.s, L = q.length, pats = [[q, 1]];
  if (S.dna && $('both').checked && flip(q) !== q) pats.push([flip(q), -1]);
  const plain = !miss && (S.dna ? /^[ACGT]+$/ : /^/).test(q);
  for (const [p, dir] of pats) { let left = CAP;
    if (plain) { for (let i = s.indexOf(p); i >= 0 && left--; i = s.indexOf(p, i + 1)) out.push({s:i, e:i + L, dir, d:0}); continue; }
    const ok = [...p].map(c => S.dna ? IUPAC[c] : c);
    for (let i = 0; i + L <= s.length && left; i++) { let d = 0, j = 0; for (; j < L; j++) if (!ok[j].includes(s[i + j]) && ++d > miss) break; if (j === L) { out.push({s:i, e:i + L, dir, d}); left--; } } }
  return out.sort((a, b) => a.s - b.s).slice(0, CAP);
}
function search() {
  hits = []; cur = -1; note = '';
  const raw = $('q').value.trim().replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660), n = raw.replace(/,/g, '').match(/^(\d+)(?:\s*(?:-|–|\.\.|:)\s*(\d+))?$/);
  const lo = S.off + 1, hi = S.off + S.s.length;
  if (!raw) note = 'اكتب جزءًا من التسلسل، أو رقمًا مثل 800-860.';
  else if (n) { const a = Math.min(n[1], n[2] || n[1]), b = Math.max(n[1], n[2] || n[1]);
    if (a < lo || b > hi) note = 'المواقع هنا من ' + num(lo) + ' إلى ' + num(hi) + '.';
    else { hits = [{s:a - lo, e:b - lo + 1, dir:1, d:0}]; note = 'اضغط إنتر للانتقال إلى الموقع.'; } }
  else {
    let q = raw.toUpperCase().replace(/[\s\d]/g, ''); if (S.dna) q = q.replace(/U/g, 'T');
    if (S.dna ? /[^ACGTRYSWKMBDHVN]/.test(q) : /[^A-Z*]/.test(q)) note = S.dna ? 'هذا تسلسل DNA، فاكتب حروفًا مثل ACGT أو رقم موقع.' : 'اكتب حروف الأحماض الأمينية أو رقم موقع.';
    else if (q.length < 2) note = 'أكمل الكتابة…';
    else {
      hits = scan(q, 0); let miss = 0;
      while (!hits.length && miss < 2 && q.length >= 8 + miss * 4) hits = scan(q, ++miss);
      const many = hits.length >= CAP ? 'أول ' + num(CAP) + ' موضع' : count(hits.length, 'موضع واحد', 'موضعان', 'مواضع', hits.length % 100 > 10 ? 'موضعًا' : 'موضع');
      note = !hits.length ? 'غير موجود في هذا التسلسل.' : miss ? 'لا يوجد تطابق تام. الأقرب: ' + many + ' باختلاف ' + (miss === 1 ? 'حرف واحد.' : 'حرفين.') : many + '. اضغط إنتر للانتقال.';
    }
  }
  const total = S.s.length || 1, step = Math.ceil(hits.length / 1500) || 1;
  $('track').replaceChildren(...hits.filter((h, i) => i % step === 0).map(h => { const i = document.createElement('i'); i.style.left = h.s / total * 100 + '%'; i.style.width = (h.e - h.s) / total * 100 + '%'; i.dataset.s = h.s; return i; }), document.createElement('u'));
  report(); redraw();
}
const text = h => { const p = S.s.slice(h.s, h.e); return h.dir < 0 ? flip(p) : p; };
function report() {
  const h = hits[cur]; $('found').hidden = !h; $('prev').disabled = $('go').disabled = !hits.length;
  $('go').textContent = h && hits.length > 1 ? 'التالي' : 'انتقل';
  $('msg').textContent = h && hits.length > 1 ? 'الموضع ' + num(cur + 1) + ' من ' + num(hits.length) + (h.d ? '، باختلاف ' + (h.d === 1 ? 'حرف واحد' : 'حرفين') : '') : h && !h.d ? 'وصلت.' : note;
  for (const i of $('track').querySelectorAll('i')) i.classList.toggle('on', !!h && +i.dataset.s === h.s);
  if (!h) return;
  const near = innerWidth < 560 ? 5 : 12, p = S.s.slice(h.s, h.e), b = document.createElement('b'); b.textContent = p.length > 44 ? p.slice(0, 20) + '…' + p.slice(-20) : p;
  $('ctx').replaceChildren((h.s > near ? '…' : '') + S.s.slice(Math.max(0, h.s - near), h.s), b, S.s.slice(h.e, h.e + near) + (h.e + near < S.s.length ? '…' : ''));
  const a = num(h.s + 1 + S.off), z = num(h.e + S.off);
  $('facts').textContent = 'الموقع \u2066' + (a === z ? a : a + '-' + z) + '\u2069، ' + letters(p.length) + (S.dna ? '، GC ‏' + Math.round((p.match(/[GC]/g) || []).length / p.length * 100) + '%' : '') + (h.dir < 0 ? '، على الشريط المقابل' : '');
}
const go = d => { if (!hits.length) return; cur = cur < 0 ? (d > 0 ? 0 : hits.length - 1) : (cur + d + hits.length) % hits.length; report(); measure(); visit(hits[cur]); };

/* ---------- التحميل ---------- */
function show(rec, query) {
  S = rec; cls = new Uint8Array(S.s.length); const map = {}; for (let i = 0; i < cls.length; i++) { const c = S.s[i]; cls[i] = map[c] ?? (map[c] = threadOf(c, S.dna)); }
  const [id, ...rest] = S.head.split(/\s+/), full = document.createElement('span'); full.textContent = ' ' + rest.join(' ');
  const who = document.createElement('bdi'); who.dir = 'ltr'; who.append(id, full);
  $('name').replaceChildren(letters(S.s.length), id ? '، ' : '', who); $('bothl').hidden = !S.dna;
  $('q').value = query || ''; measure(); weave(); search(); if (rec.more) $('msg').textContent = 'في النص أكثر من تسلسل، وهذا أولها. ' + note;
  cancelAnimationFrame(anim); view = whole(); redraw();
}
function take(raw) { // نص FASTA أو حروف فقط. يرجع رسالة الخطأ أو نصًا فارغًا
  if (raw.length > MAX * 1.1) return 'التسلسل أطول من ' + num(MAX) + ' حرف. جرّب جزءًا منه.';
  const rec = parse(raw); if (!rec) return 'لم أجد حروف تسلسل في هذا النص.';
  show(rec); try { if (raw.length <= SAVE) localStorage.setItem('naseej-seq', raw); else localStorage.removeItem('naseej-seq'); } catch (e) {}
  return '';
}
let job = null;
async function ncbi(id) {
  job?.abort(); const me = job = new AbortController(), db = /^([ANXYW]P_|[A-Z]{3}\d{5,7}(\.|$))/i.test(id) ? 'protein' : 'nuccore';
  const r = await fetch('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=' + db + '&rettype=fasta&retmode=text&id=' + encodeURIComponent(id), {signal: me.signal});
  if (!r.ok) throw Error('missing');
  const rd = r.body.getReader(), dec = new TextDecoder(); let out = '';
  for (;;) { const {done, value} = await rd.read(); if (done) break; out += dec.decode(value, {stream:true}); $('err').textContent = 'وصل ' + num(out.length) + ' حرف…'; if (out.length > MAX * 1.1) { me.abort(); return out; } }
  if (out.trim()[0] !== '>') throw Error('missing');
  return out;
}
const done = e => { $('err').textContent = e; if (!e) { $('dlg').close(); $('src').value = ''; $('q').focus(); } };
$('lf').onsubmit = async e => { e.preventDefault(); const v = $('src').value.trim();
  if (!/^[A-Z]{1,6}_?\d{5,}(\.\d+)?$/i.test(v)) return done(take(v));
  $('use').disabled = true; $('err').textContent = 'أجلبه من NCBI…';
  try { done(take(await ncbi(v))); } catch (x) { if (x.name !== 'AbortError') $('err').textContent = x.message === 'missing' ? 'لم يجد NCBI هذا الرقم. تأكد منه.' : 'تعذر الاتصال بـ NCBI. حاول مرة أخرى.'; }
  $('use').disabled = false; };
const readFile = async f => { if (!f) return; if (f.size > MAX * 1.1) return done('الملف أكبر من الحد، وهو ' + num(MAX) + ' حرف.'); try { done(take(await f.text())); } catch (e) { done('تعذرت قراءة الملف.'); } };
$('file').onclick = () => $('fi').click();
$('fi').onchange = e => { readFile(e.target.files[0]); e.target.value = ''; };
$('dlg').onclick = e => { const b = e.target.closest('[data-s]'); if (b) done(take(SAMPLES[b.dataset.s])); };
$('dlg').onclose = () => job?.abort();
$('close').onclick = () => $('dlg').close();
$('open').onclick = () => { $('err').textContent = ''; $('dlg').showModal(); };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { if (!$('dlg').open) $('dlg').showModal(); readFile(f); } });

/* ---------- التفاعل ---------- */
let wait = 0;
$('q').oninput = () => { clearTimeout(wait); wait = setTimeout(() => { wait = 0; search(); }, S.s.length > 3e5 ? 250 : 60); };
$('q').onpaste = e => { const t = e.clipboardData.getData('text'); if (t.includes('>') || t.length > 400) { e.preventDefault(); const m = take(t); if (m) $('msg').textContent = m; } };
const submit = d => { if (wait) { clearTimeout(wait); wait = 0; search(); } go(d); };
$('f').onsubmit = e => { e.preventDefault(); submit(1); if (matchMedia('(pointer: coarse)').matches) $('q').blur(); };
$('q').onkeydown = e => { if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); submit(-1); } else if (e.key === 'Escape') fly(whole()); };
$('prev').onclick = () => submit(-1);
$('both').onchange = search;
$('track').onclick = e => { const r = $('track').getBoundingClientRect(), p = (e.clientX - r.left) / r.width * S.s.length; if (hits.length) { let k = 0; hits.forEach((h, i) => { if (Math.abs(h.s - p) < Math.abs(hits[k].s - p)) k = i; }); cur = k - 1; if (k === 0) cur = -1; go(1); } };
$('copy').onclick = () => navigator.clipboard.writeText(text(hits[cur])).then(() => 'تم النسخ', () => 'تعذر النسخ').then(m => { $('copy').textContent = m; setTimeout(() => $('copy').textContent = 'نسخ', 1500); });
$('in').onclick = () => zoom(1.6); $('out').onclick = () => zoom(1 / 1.6); $('all').onclick = () => { measure(); fly(whole()); };
$('theme').onclick = () => { const r = document.documentElement, dark = getComputedStyle(r).colorScheme === 'dark', t = dark ? 'light' : 'dark'; r.dataset.theme = t; try { localStorage.setItem('naseej-theme', t); } catch (e) {} colors(); redraw(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { colors(); redraw(); });

const pts = new Map(); let span = 0;
const tip = e => { const c = Math.floor(wx(e.clientX)), r = Math.floor(wy(e.clientY) / ROW), i = r * W + c, ok = e.pointerType === 'mouse' && c >= 0 && c < W && r >= 0 && i < S.s.length; $('tip').hidden = !ok; if (ok) { $('tip').textContent = S.s[i] + ' ' + num(i + 1 + S.off); const w = $('tip').offsetWidth; $('tip').style.translate = Math.min(vw - w - 4, e.clientX + 14) + 'px ' + (e.clientY - 36) + 'px'; } };
cv.onpointerdown = e => { cancelAnimationFrame(anim); cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); span = 0; $('tip').hidden = true; };
cv.onpointermove = e => { const o = pts.get(e.pointerId); if (!o) return tip(e);
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 1) { view.x -= (e.clientX - o[0]) / view.s; view.y -= (e.clientY - o[1]) / view.s; clamp(); redraw(); }
  else if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (span) zoom(d / span, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); span = d; } };
cv.onpointerup = cv.onpointercancel = e => { pts.delete(e.pointerId); span = 0; };
cv.onpointerleave = () => $('tip').hidden = true;
cv.addEventListener('wheel', e => { e.preventDefault(); $('tip').hidden = true; zoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0016)), e.clientX, e.clientY); }, {passive:false});
cv.ondblclick = e => zoom(2.2, e.clientX, e.clientY);
cv.onkeydown = e => { const k = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[e.key];
  if (k) { view.x += k[0] * box.w * .15 / view.s; view.y += k[1] * box.h * .15 / view.s; clamp(); redraw(); }
  else if (e.key === '+' || e.key === '=') zoom(1.5); else if (e.key === '-') zoom(1 / 1.5); else if (e.key === '0') fly(whole()); else return; e.preventDefault(); };

/* ---------- البداية ---------- */
function measure() { // المساحة الحرة بين الشريط العلوي وصندوق البحث
  const d = Math.min(3, devicePixelRatio || 1); vw = innerWidth; vh = innerHeight;
  if (cv.width !== Math.round(vw * d) || cv.height !== Math.round(vh * d)) { cv.width = Math.round(vw * d); cv.height = Math.round(vh * d); } g.setTransform(d, 0, 0, d, 0, 0);
  const top = document.querySelector('header').getBoundingClientRect().bottom + 16, bot = document.querySelector('.dock').getBoundingClientRect().top - 16, m = vw < 560 ? 12 : 76;
  box = {x: m, y: top, w: vw - m * 2, h: Math.max(80, bot - top)};
}
let lastW = 0;
addEventListener('resize', () => { measure(); if (innerWidth !== lastW) { lastW = innerWidth; weave(); if (hits[cur]) visit(hits[cur]); else view = whole(); } redraw(); });
colors(); lastW = innerWidth;
let saved = null; try { saved = localStorage.getItem('naseej-seq'); } catch (e) {}
const first = saved && parse(saved); show(first || parse(SAMPLES[0]), first && saved !== SAMPLES[0] ? '' : 'AGACATCAG');
document.fonts?.load('700 20px "Martian Mono"').then(redraw, () => {});
