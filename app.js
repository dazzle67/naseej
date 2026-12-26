'use strict';
const $ = id => document.getElementById(id);
const KEY = 'naseej-set', RH = 68, HR = 30, LONG = 2e6, TOTAL = 3e7;
const num = n => n.toLocaleString('en-US');
const plural = (n, one, two, few, many, hundred) => n === 1 ? one : n === 2 ? two : num(n) + ' ' + (n % 100 > 2 && n % 100 < 11 ? few : n % 100 > 10 ? many : hundred);
const letters = n => plural(n, 'حرف واحد', 'حرفان', 'أحرف', 'حرفًا', 'حرف');
const seqs = n => plural(n, 'تسلسل واحد', 'تسلسلان', 'تسلسلات', 'تسلسلًا', 'تسلسل');
const esc = t => t.replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
const IUPAC = {A:'A',C:'C',G:'G',T:'T',R:'AG',Y:'CT',S:'CG',W:'AT',K:'GT',M:'AC',B:'CGT',D:'AGT',H:'ACT',V:'ACG',N:'ACGT'};

/* ---------- القراءة ---------- */
let nextId = 1;
const yearOf = h => { const [first, ...rest] = h.split(/\s+/), re = /(?<!\d)(19[3-9]\d|20[0-4]\d)(?!\d)/g; return +((rest.join(' ').match(re) || first.replace(/:c?\d+-\d+/, '').match(re) || []).pop() || 0); };
const brief = h => (h.match(/\(([^()]*\/[^()]*(?:\([^()]*\))?)\s*\)/) || [])[1] || h; // A/Hong Kong/.../2002(H3N2)
const make = (head, s) => { const p = s.slice(0, 4000), dna = (p.match(/[ACGTUN]/g) || []).length > p.length * .85;
  return {id: nextId++, head, s, n: dna ? s.replace(/U/g, 'T') : s, dna, year: yearOf(head)}; };
function parse(text) {
  const out = []; let head = null, body = [];
  const push = () => { const s = body.join('').toUpperCase().replace(/[^A-Z*]/g, ''); if (s) out.push(make(head ?? '', s)); body = []; };
  const fasta = />/.test(text);
  for (const line of text.split(/\r?\n/)) { const l = line.trim().replace(/^\\>/, '>');
    if (l[0] === '>') { push(); head = l.slice(1).trim() || null; }
    else if (!l && !fasta) push(); // بلا أسماء: سطر فارغ يفصل بين التسلسلات
    else body.push(l); }
  push(); return out;
}

// أسماء لا تتكرر: بلا اسم يأخذ الرقم التالي، والاسم المكرر يضاف له (2)
const named = (r, head) => ({...r, head, year: yearOf(head)});
function unique(list, old = []) {
  const used = new Set(old.map(r => r.head)), auto = /^تسلسل (\d+)$/; let n = Math.max(0, ...[...old, ...list].map(r => +(r.head.match(auto) || [])[1] || 0));
  if (!old.length && list.every(r => !r.head)) n = 0;
  return list.map(r => { let h = r.head; if (!h || used.has(h) && auto.test(h)) h = 'تسلسل ' + ++n; else if (used.has(h)) { const [id, ...rest] = h.split(' '); let k = 2; const v = () => [id + '_' + k, ...rest].join(' '); while (used.has(v())) k++; h = v(); }
    used.add(h); return h === r.head ? r : named(r, h); });
}
const tag = r => r.year || '\u2068' + brief(r.head).slice(0, 24) + '\u2069'; // الاسم المختصر في الرسائل

/* ---------- الحالة ---------- */
let recs = [], q = '', past = [], next = [], refId = 0, pick = new Map(); // pick: أي موضع مختار إذا تكرر المقطع
let rows = [], maxB = 0, maxA = 0, diffs = [], cw = 10.8;
const keep = what => { past.push({recs, refId, q, what}); if (past.length > 100) past.shift(); next = []; };
// خطوة للخلف أو للأمام: from هي القائمة التي نأخذ منها، و to التي نحفظ فيها الحالة الحالية
function travel(from, to, word) {
  const p = from.pop(); if (!p) return; to.push({recs, refId, q, what: p.what}); ({recs, refId, q} = p); $('q').value = q; pick.clear(); say(''); refresh(true);
  if (recs.length) $('msg').textContent = word + ' ' + p.what + '. ' + $('msg').textContent;
}
const undo = () => travel(past, next, 'تراجعت عن'), redo = () => travel(next, past, 'أعدت');
const store = () => { try { const t = JSON.stringify({q, refId: recs.findIndex(r => r.id === refId), recs: recs.map(r => [r.head, r.s])}); if (t.length < 2.2e6) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch (e) {} };

// كل المواضع المطابقة، وإن لم توجد فأقربها بعدد قليل من الاختلافات
function find(r) {
  const p = r.dna ? q.replace(/U/g, 'T') : q, L = p.length, s = r.n, at = []; if (L > s.length) return {at, d: 0};
  for (let i = s.indexOf(p); i >= 0 && at.length < 500; i = s.indexOf(p, i + 1)) at.push(i);
  if (at.length) return {at, d: 0};
  const ok = [...p].map(c => r.dna && IUPAC[c] || c); let best = L < 8 ? 0 : L < 14 ? 1 : L < 20 ? 2 : Math.floor(L * .12), hits = [];
  for (let i = 0; i + L <= s.length; i++) { let d = 0, j = 0; for (; j < L; j++) if (!ok[j].includes(s[i + j]) && ++d > best) break;
    if (j === L) { if (d < best) { best = d; hits = []; } if (hits.length < 500) hits.push(i); } }
  return {at: hits, d: hits.length ? best : 0};
}
function compute() {
  rows = recs.map(r => { if (!q) return {r, a: 0, at: [0], k: 0, d: 0, miss: false}; const {at, d} = find(r), k = Math.min(pick.get(r.id) || 0, Math.max(0, at.length - 1)); return {r, a: at[k] ?? 0, at, k, d, miss: !at.length}; });
  const ref = rows.find(x => x.r.id === refId && !x.miss) || rows.find(x => !x.miss); compute.ref = ref;
  maxB = maxA = 0; for (const x of rows) { maxB = Math.max(maxB, x.a); maxA = Math.max(maxA, x.r.s.length - x.a); }
  const seen = new Uint8Array(maxA); // مواضع الاختلاف محسوبة من بداية المقطع
  if (ref) for (const x of rows) { x.diff = 0; if (x.miss || x === ref) continue; const s = x.r.n, t = ref.r.n, m = Math.min(s.length - x.a, t.length - ref.a); for (let i = 0; i < m; i++) if (s.charCodeAt(x.a + i) !== t.charCodeAt(ref.a + i)) { x.diff++; seen[i] = 1; } }
  diffs = []; for (let i = 0; i < maxA; i++) if (seen[i]) diffs.push(i);
}
function refresh(jump) { step.at = step.mark = undefined;
  compute(); const has = recs.length > 0, found = rows.filter(x => !x.miss), miss = rows.filter(x => x.miss), near = found.filter(x => x.d), before = q ? found.filter(x => x.a > 0) : [];
  $('start').hidden = has; $('work').hidden = !has; $('resume').hidden = true; if (!has) { $('back').hidden = true; store(); return; }
  const list = xs => xs.slice(0, 8).map(x => tag(x.r)).join('، ') + (xs.length > 8 ? '…' : '');
  $('msg').textContent = !q ? seqs(recs.length) + '. ابحث عن المقطع الذي تريد أن تبدأ منه.' :
    !found.length ? 'المقطع غير موجود في أي تسلسل. جرّب جزءًا أقصر منه.' :
    (miss.length ? 'موجود في ' + num(found.length) + ' من ' + num(rows.length) + '. غير موجود في: ' + list(miss) + '.' : 'موجود في كل التسلسلات، وعددها ' + num(rows.length) + '.') +
    (near.length ? ' منها ' + num(near.length) + ' بتطابق تقريبي: ' + list(near) + '.' : '') + (before.length ? '' : ' وكلها تبدأ منه الآن.');
  $('cutall').textContent = before.length > 1 ? 'احذف ما قبله في ' + seqs(before.length).replace('تسلسلان', 'تسلسلين') : 'احذف ما قبله';
  $('cutall').disabled = !before.length; $('undo').disabled = !past.length; $('redo').disabled = !next.length;
  $('dropmiss').hidden = !miss.length || !found.length; $('dropmiss').textContent = 'استبعد غير الموجود (' + num(miss.length) + ')';
  $('sort').textContent = recs.some(r => r.year) ? 'رتّب حسب السنة' : 'رتّب حسب الاسم'; $('sort').disabled = recs.length < 2;
  $('ref').replaceChildren(...recs.map(r => new Option((r.year && brief(r.head) !== '' + r.year ? r.year + '، ' : '') + '\u2068' + brief(r.head).slice(0, 40) + '\u2069', r.id, false, compute.ref?.r.id === r.id)));
  $('dprev').disabled = $('dnext').disabled = !diffs.length;
  const what = q ? 'بداية المقطع' : 'أول حرف';
  $('diff').textContent = diffs.length ? 'أول اختلاف عند الحرف ' + num(diffs[0] + 1) + ' من ' + what + '، وعدد مواضع الاختلاف ' + num(diffs.length) + '. المقارنة حرفًا بحرف، بلا حساب للحروف الزائدة أو الناقصة.' : rows.length > 1 && found.length > 1 ? 'لا يوجد اختلاف بعد ' + what + '.' : '';
  layout(); if (jump) $('v').scrollLeft = Math.max(0, (maxB - Math.floor(room() * .25)) * cw); draw(); store();
}

/* ---------- العرض: تُرسم الأسطر والحروف الظاهرة فقط ---------- */
const nameW = () => innerWidth <= 640 ? 164 : 290, room = () => ($('v').clientWidth - nameW()) / cw;
function layout() {
  const p = document.createElement('span'); p.id = 'cw'; p.textContent = 'A'.repeat(50); document.body.append(p); cw = p.getBoundingClientRect().width / 50 || 10.8; p.remove();
  $('pad').style.width = nameW() + (maxB + maxA + 3) * cw + 'px'; $('pad').style.height = HR + rows.length * RH + 'px';
}
function draw() {
  const v = $('v'), w = v.clientWidth, h = v.clientHeight, nw = nameW(), lay = $('lay'); lay.style.width = w + 'px'; lay.style.height = Math.min(h, Math.max(h, 0)) + 'px';
  const c0 = Math.floor(v.scrollLeft / cw), c1 = c0 + Math.ceil(room()) + 1, dx = c0 * cw - v.scrollLeft, r0 = Math.max(0, Math.floor((v.scrollTop) / RH)), r1 = Math.min(rows.length, Math.ceil((v.scrollTop + h - HR) / RH));
  const ref = compute.ref, L = q.length; let o = '<div class="rule"><div class="nm" style="width:' + nw + 'px">' + (q ? 'العد من المقطع' : 'العد من البداية') + '</div><div class="sq">';
  for (let c = Math.max(c0, maxB); c <= c1 && c < maxB + maxA; c++) { const p = c - maxB + 1; if (p === 1 || p % 10 === 0) o += '<i style="left:' + (dx + (c - c0) * cw) + 'px">' + num(p) + '</i>'; }
  o += '</div></div>';
  for (let i = r0; i < r1; i++) { const x = rows[i], r = x.r, shift = maxB - x.a, from = Math.max(0, c0 - shift), to = Math.min(r.s.length, c1 - shift); let html = '', last = null, run = '';
    const flush = () => { if (run) html += last ? '<u class="' + last + '">' + run + '</u>' : run; run = ''; };
    for (let j = from; j < to; j++) { const k = j - x.a; let c = '';
      if (x.miss) c = 'n'; else if (k < 0) c = 'b';
      else if (q && k < L) { const p = r.dna ? q[k].replace('U', 'T') : q[k]; c = (r.dna && IUPAC[p] || p).includes(r.n[j]) ? 'm' : 'm x'; }
      else if (ref && x !== ref && ref.a + k < ref.r.n.length && ref.r.n[ref.a + k] !== r.n[j]) c = 'd' + (r.dna ? ' d' + r.n[j] : '');
      if (c !== last) { flush(); last = c; } run += r.s[j]; }
    flush();
    const st = x.miss ? '<span class="bad">غير موجود</span>' : q ? '<span>' + (x.a ? 'قبله ' + num(x.a) : 'يبدأ منه') + (x.d ? '، تقريبي' : '') + '</span>' : '<span>' + letters(r.s.length) + '</span>';
    o += '<div style="top:' + (HR + i * RH - v.scrollTop) + 'px;height:' + RH + 'px"><div class="nm" style="width:' + nw + 'px" title="' + esc(r.head) + '"><button class="who" data-do="name" data-id="' + r.id + '" title="عدّل الاسم أو الرقم"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19z"/></svg><b>' + (r.year || esc(brief(r.head))) + '</b>' + (r.year && brief(r.head) !== '' + r.year ? '<span>' + esc(brief(r.head)) + '</span>' : '') + '</button><div class="st">' + st +
      (x.at.length > 1 && q ? '<button data-do="next" data-id="' + r.id + '" title="المقطع مكرر، انتقل للموضع التالي">' + (x.k + 1) + '/' + x.at.length + '</button>' : '') +
      (q && x.a && !x.miss ? '<button class="c" data-do="cut" data-id="' + r.id + '" title="احذف ما قبل المقطع في هذا التسلسل فقط">قص</button>' : '') +
      '<button data-do="del" data-id="' + r.id + '" title="احذف هذا التسلسل كله" aria-label="احذف التسلسل ' + esc(r.head.slice(0, 40)) + '">' + (innerWidth <= 640 ? '\u00D7' : 'حذف') + '</button></div></div><div class="sq"><p style="left:' + (dx + Math.max(0, shift - c0) * cw) + 'px">' + html + '</p></div></div>'; }
  if (step.mark != null) { const x = nw + dx + (maxB + step.mark - c0) * cw; if (x >= nw - 1) o += '<b class="col" style="left:' + (x - 2) + 'px;width:' + (cw + 4) + 'px"></b>'; }
  lay.innerHTML = o;
}
let raf = 0; const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

/* ---------- الأوامر ---------- */
const trim = xs => { keep(xs.length > 1 ? 'حذف ما قبل المقطع' : 'قص تسلسل واحد'); const cut = new Map(xs.map(x => [x.r.id, x.a])); recs = recs.map(r => { const a = cut.get(r.id); if (!a) return r; pick.delete(r.id); return {...r, s: r.s.slice(a), n: r.n.slice(a)}; }); refresh(true); };
$('cutall').onclick = () => trim(rows.filter(x => !x.miss && x.a > 0));
$('dropmiss').onclick = () => { keep('استبعاد غير الموجود'); const gone = new Set(rows.filter(x => x.miss).map(x => x.r.id)); recs = recs.filter(r => !gone.has(r.id)); refresh(); };
$('undo').onclick = undo; $('redo').onclick = redo;
// Ctrl+Z أو Alt+Z للرجوع، وCtrl+Y أو Ctrl+Shift+Z للإعادة. code يعمل مع لوحة المفاتيح العربية.
addEventListener('keydown', e => {
  const z = e.code === 'KeyZ', y = e.code === 'KeyY', ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, alt = e.altKey && !e.ctrlKey && !e.metaKey; if (!(z && (ctrl || alt)) && !(y && ctrl) || $('ndlg').open) return;
  const t = e.target; if (ctrl && (t === $('src') && t.value || t === $('q') && t.value !== q)) return; // أثناء الكتابة: تراجع المتصفح عن الحروف
  e.preventDefault(); if (y || e.shiftKey) redo(); else undo(); });
$('sort').onclick = () => { keep('الترتيب'); recs = [...recs].sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.head.localeCompare(b.head, 'ar', {numeric: true})); refId = recs[0].id; refresh(); };
// تعديل الاسم والرقم. الرقم هو ترتيب التسلسل في القائمة.
let editing = 0;
const edit = id => { const i = recs.findIndex(r => r.id === id); editing = id; $('nname').value = recs[i].head; $('npos').value = i + 1; $('npos').max = recs.length; $('nof').textContent = 'من ' + num(recs.length); $('ndlg').showModal(); $('nname').select(); };
$('nf').onsubmit = e => { e.preventDefault(); const i = recs.findIndex(r => r.id === editing), head = $('nname').value.replace(/[\r\n>]+/g, ' ').trim() || recs[i].head, to = Math.min(recs.length, Math.max(1, Math.round(+$('npos').value) || i + 1)) - 1;
  $('ndlg').close(); if (head === recs[i].head && to === i) return; keep('تعديل الاسم أو الرقم'); const rest = recs.filter(r => r.id !== editing), [r] = head === recs[i].head ? [recs[i]] : unique([named(recs[i], head)], rest); rest.splice(to, 0, r); recs = rest; refresh(); };
$('ncancel').onclick = () => $('ndlg').close();
$('lay').onclick = e => { const b = e.target.closest('[data-do]'); if (!b) return; const id = +b.dataset.id, x = rows.find(x => x.r.id === id);
  if (b.dataset.do === 'name') edit(id); else if (b.dataset.do === 'cut') trim([x]); else if (b.dataset.do === 'next') { pick.set(id, (x.k + 1) % x.at.length); refresh(true); } else { keep('حذف تسلسل'); recs = recs.filter(r => r.id !== id); refresh(); if (!recs.length) { $('err').textContent = 'حذفت كل التسلسلات.'; $('back').hidden = false; } } };
$('f').onsubmit = e => { e.preventDefault(); const raw = $('q').value.replace(/^>.*$/gm, '').toUpperCase().replace(/[\s\d-]/g, '');
  if (/[^A-Z*]/.test(raw)) { $('msg').textContent = 'اكتب حروف المقطع فقط، مثل ATGAAGAC.'; return; } if (raw.length === 1) { $('msg').textContent = 'اكتب مقطعًا أطول من حرف.'; return; }
  if (raw !== q) keep('البحث'); q = raw; $('q').value = q; pick.clear(); refresh(true); };
$('ref').onchange = () => { keep('تغيير تسلسل المقارنة'); refId = +$('ref').value; refresh(); };
const step = d => { const col = $('v').scrollLeft / cw + room() * .5 - maxB, now = step.at ?? Math.round(col), to = d > 0 ? diffs.find(i => i > now) ?? diffs[0] : diffs.findLast(i => i < now) ?? diffs[diffs.length - 1]; step.go = true; step.at = step.mark = to;
  const ref = compute.ref, off = rows.filter(x => !x.miss && x.a + to < x.r.n.length && x.r.n[x.a + to] !== ref.r.n[ref.a + to]);
  $('diff').textContent = 'عند الحرف ' + num(to + 1) + ': يختلف عن تسلسل المقارنة ' + off.map(x => tag(x.r)).slice(0, 14).join('، ') + (off.length > 14 ? '\u2026' : '.');
  $('v').scrollLeft = (maxB + to - room() * .5) * cw; redraw(); };
$('dnext').onclick = () => step(1); $('dprev').onclick = () => step(-1);
$('v').onscroll = () => { if (step.go) step.go = false; else step.at = undefined; redraw(); };
new ResizeObserver(() => { if (recs.length) { layout(); draw(); } }).observe($('v'));

const fasta = () => recs.map(r => '>' + r.head + '\n' + r.s.replace(/.{70}(?=.)/g, '$&\n')).join('\n') + '\n';
const flash = (b, t) => { const o = b.dataset.o ||= b.textContent; b.textContent = t; clearTimeout(b.t); b.t = setTimeout(() => b.textContent = o, 1600); };
$('copy').onclick = () => navigator.clipboard.writeText(fasta()).then(() => flash($('copy'), 'تم النسخ'), () => flash($('copy'), 'تعذر النسخ'));
$('save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([fasta()], {type: 'text/plain'})); a.download = 'sequences-trimmed.fasta'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

/* ---------- الإدخال ---------- */
function take(...texts) { const got = unique(texts.flatMap(parse), recs);
  if (!got.length) return 'لم أجد حروف تسلسل في هذا النص.';
  if (got.some(r => r.s.length > LONG)) return 'أحد التسلسلات أطول من ' + num(LONG) + ' حرف.';
  if ([...recs, ...got].reduce((n, r) => n + r.s.length, 0) > TOTAL) return 'المجموع أكبر من ' + num(TOTAL) + ' حرف. قسّمها على دفعات.';
  if (recs.length) keep('إضافة ' + seqs(got.length)); recs = [...recs, ...got]; $('src').value = ''; $('err').textContent = ''; refresh(true); $('q').focus(); return ''; }
const say = m => $('err').textContent = m;
$('lf').onsubmit = async e => { e.preventDefault(); const t = $('src').value.trim(), ids = t.split(/[\s,،]+/);
  if (!ids.every(i => /^[A-Z]{1,6}_?\d{5,}(\.\d+)?$/i.test(i))) return say(take(t));
  $('use').disabled = true; say('أجلب ' + seqs(ids.length) + ' من NCBI…');
  try { const db = /^([ANXYW]P_|[A-Z]{3}\d{5,7}(\.|$))/i.test(ids[0]) ? 'protein' : 'nuccore', r = await fetch('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=' + db + '&rettype=fasta&retmode=text&id=' + ids.map(encodeURIComponent).join(',')), x = await r.text();
    if (!r.ok || x.trim()[0] !== '>') say('لم يجد NCBI هذه الأرقام. تأكد منها.'); else { const m = take(x), n = (x.match(/^>/gm) || []).length; say(m); if (!m && n < ids.length) $('msg').textContent = 'وصل ' + num(n) + ' من ' + num(ids.length) + '. الباقي غير موجود في NCBI.'; } }
  catch (x) { say('تعذر الاتصال بـ NCBI. حاول مرة أخرى.'); } $('use').disabled = false; };
const files = async fs => { try { say(take(...await Promise.all([...fs].map(f => f.text())))); } catch (e) { say('تعذرت قراءة الملف.'); } };
$('file').onclick = () => $('fi').click(); $('fi').onchange = async e => { await files(e.target.files); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); files(e.dataTransfer.files); } });
$('demo').onclick = () => { $('q').value = q = 'TGGGACCTTTTTGT'; say(take(EXAMPLE)); };
$('add').onclick = () => { $('work').hidden = true; $('start').hidden = false; $('back').hidden = false; $('src').focus(); };
$('back').onclick = () => { if (!recs.length) undo(); else { say(''); refresh(); } };
$('theme').onclick = () => { const r = document.documentElement, t = getComputedStyle(r).colorScheme === 'dark' ? 'light' : 'dark'; r.dataset.theme = t; try { localStorage.setItem('naseej-theme', t); } catch (e) {} };

// الصفحة تفتح فارغة دائمًا، وآخر عمل محفوظ يُسترجع بزر
let last = null; try { last = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
if (last?.recs?.length) { $('resume').hidden = false; $('resume').textContent = 'استرجع آخر عمل (' + seqs(last.recs.length) + ')'; }
$('resume').onclick = () => { recs = unique(last.recs.map(x => make(x[0], x[1]))); q = last.q || ''; $('q').value = q; refId = recs[last.refId]?.id || 0; refresh(true); };
$('q').value = ''; $('src').value = ''; $('src').focus();
document.fonts?.load('500 18px "JetBrains Mono"').then(() => { if (recs.length) refresh(true); }, () => {});
