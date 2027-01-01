// اختبارات هوا التلقائية — بتشتغل على كل PR.
// مفيش أى طلب بيوصل للسيرفر الحقيقى: كل النداءات متقلّدة هنا، والبيانات وهمية.
//   تشغيل محلى:  cd tests && npm i && npx playwright install chromium && npm test
const fs = require('fs'), path = require('path'), http = require('http'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const PAGES = fs.readdirSync(ROOT).filter(f => f.endsWith('.html'));
const tests = []; const test = (name, fn) => tests.push({ name, fn });

// ───── 1) فحص ثابت ─────
test('الكود: كل السكريبتات سليمة نحوياً', () => {
  for (const f of PAGES) { const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of s.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (!m[2].trim() || /application\/(ld\+)?json|importmap|type=["']module/.test(m[1])) continue;
      try { new vm.Script(m[2]); } catch (e) { throw new Error(f + ': ' + e.message); } } }
});
test('الكود: مفيش مفاتيح سرية فى الصفحات', () => {
  const bad = [/\bsk-[A-Za-z0-9_-]{20,}/, /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}/, /\bsb_secret_[A-Za-z0-9_-]{10,}/, /\bghp_[A-Za-z0-9]{30,}/, /\bEAA[A-Za-z0-9]{60,}/];
  for (const f of fs.readdirSync(ROOT).filter(x => /\.(html|js|md|json|webmanifest)$/.test(x))) { const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    bad.forEach(r => assert(!r.test(s), 'مفتاح سرى محتمل فى ' + f));
    for (const j of s.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) || []) { let role = ''; try { role = JSON.parse(Buffer.from(j.split('.')[1], 'base64url')).role; } catch (_) {}
      assert(role !== 'service_role', 'مفتاح service_role فى ' + f); } }
});

// ───── أدوات المتصفح ─────
let browser, base;
const day = n => { const d = new Date(Date.now() + n * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const CLIENT = { id: 1, name: 'تاجر تجربة', company_code: 'T001', username: 't1', phone: '0', approval_status: 'approved', is_blocked: false, is_active: true, session_token: '00000000-0000-0000-0000-000000000001' };
const BOOKING = { id: 77, seq_number: 7, client_id: 1, warehouse: 'السادات', vehicle_type: 'موتسيكل', count: 2, loading_date: day(3), time_slot: '10:00 - 11:00', status: 'قيد الانتظار', permit_number: null };
async function open(file, { user, mock = {} } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'ar-EG', timezoneId: 'Africa/Cairo' }), p = await ctx.newPage(), calls = [], errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await ctx.route('**/*', async r => { const u = r.request().url(); if (u.startsWith(base)) return r.continue();
    if (!/supabase\.co|n8n\./.test(u)) return r.abort();
    const key = decodeURIComponent(u.split('/rest/v1/')[1] || u.replace(/^https?:\/\/[^/]+\//, '')); let body = null; try { body = r.request().postDataJSON(); } catch (_) {}
    calls.push({ key, method: r.request().method(), body });
    const k = Object.keys(mock).find(x => key.startsWith(x)); const v = k ? (typeof mock[k] === 'function' ? mock[k](body, key) : mock[k]) : (key.startsWith('rpc/') ? null : []);
    return r.fulfill({ status: v && v.__status || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(v && v.__status ? v.body : v) }); });
  if (user) await p.addInitScript(u => { localStorage.setItem('hawa_user', JSON.stringify(u)); sessionStorage.setItem('hw_unlocked_at', String(Date.now())); }, user);
  await p.goto(base + '/' + file, { waitUntil: 'load' }); await p.waitForTimeout(600);
  if (user) await p.evaluate(u => { Object.assign(window.eval('user'), u); const l = document.getElementById('bioLockScreen'); if (l) l.style.display = 'none'; }, user);
  return { p, calls, errs, done: () => ctx.close(), sent: k => calls.filter(c => c.key.startsWith(k)) };
}
const txt = (p, id) => p.evaluate(i => (document.getElementById(i) || {}).innerText || '', id);
const body = p => p.evaluate(() => document.body.innerText);
const until = async (fn, msg) => { for (let i = 0; i < 50; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)); } throw new Error(msg); };

// ───── 2) الصفحات بتفتح ─────
for (const f of ['hawa_booking.html', 'hawa_login.html', 'hawa_admin.html', 'hawa_employee.html', 'hawa_wh.html']) test('بتفتح من غير أخطاء: ' + f, async () => {
  const o = await open(f); assert.deepStrictEqual(o.errs, []); await o.done(); });

// ───── 3) الدخول ─────
for (const f of ['hawa_booking.html', 'hawa_login.html']) {
  const login = async mock => { const o = await open(f, { mock }); await o.p.evaluate(() => { document.getElementById('lockUsername').value = 't1'; document.getElementById('lockPassword').value = 'x1'; return passwordLogin(); }).catch(() => {}); await o.p.waitForTimeout(150); return o; };
  test(`دخول التاجر صح (${f})`, async () => { const o = await login({ 'rpc/login_client': CLIENT });
    assert.deepStrictEqual(o.sent('rpc/login_client')[0].body, { p_username: 't1', p_password: 'x1' });
    assert.strictEqual(await o.p.evaluate(() => (JSON.parse(localStorage.getItem('hawa_user')) || {}).id), 1); await o.done(); });
  test(`باسورد غلط بيترفض (${f})`, async () => { const o = await login({ 'rpc/login_client': null });
    assert(/غير صحيحة/.test(await body(o.p)), 'رسالة الرفض مظهرتش'); assert(!await o.p.evaluate(() => (JSON.parse(localStorage.getItem('hawa_user') || '{}') || {}).id)); await o.done(); });
  test(`تاجر محظور ميدخلش (${f})`, async () => { const o = await login({ 'rpc/login_client': { ...CLIENT, is_blocked: true } });
    assert(/محظور/.test(await body(o.p))); assert(!await o.p.evaluate(() => (JSON.parse(localStorage.getItem('hawa_user') || '{}') || {}).id)); await o.done(); });
}
test('دخول الأدمن: باسورد غلط بيترفض', async () => { const o = await open('hawa_admin.html');
  await o.p.evaluate(() => { document.getElementById('aUser').value = 'a'; document.getElementById('aPass').value = 'b'; return doAdminLogin(); });
  assert(/غلط/.test(await body(o.p))); assert.strictEqual(await o.p.evaluate(() => sessionStorage.getItem('hawa_admin')), null); await o.done(); });

// ───── 4) الحجز من الإذن ─────
const PERMIT = { 'rpc/permit_quantities': { ok: true, per_booking_max: 10, rows: [{ vehicle_type: 'موتسيكل', qty_net: 120, units_booked: 20, units_per_vehicle: 50 }], items: [] },
  'rpc/suggest_slot': { ok: true, together: { date: day(2), hour: 10 }, split: [] } };
const toSuggest = async o => { await o.p.evaluate(() => { bk.warehouse = 'السادات'; bk.permit = '555'; bk.permitId = 9; return qtyLoad(); });
  await o.p.evaluate(() => { qtyInput(0, '٨٠'); return qtySuggest(); }); };
test('حجز من إذن: الكمية ← الميعاد ← تأكيد', async () => { const o = await open('hawa_booking.html', { user: CLIENT, mock: { ...PERMIT, 'rpc/book_from_permit': { ok: true, bookings: [{ ...BOOKING, units: 80 }] } } });
  await toSuggest(o); assert.strictEqual(await o.p.evaluate(() => qtyPlan()[0].vehicles), 2, '80 قطعة = عربيتين');
  await o.p.evaluate(() => qtyBook(0)); const b = o.sent('rpc/book_from_permit'); assert.strictEqual(b.length, 1);
  assert.deepStrictEqual(b[0].body.p_requests, [{ vehicle_type: 'موتسيكل', units: 80, date: day(2), hour: 10, items: [] }]); assert.strictEqual(b[0].body.p_permit_id, 9);
  assert(/تم الحجز بنجاح! #7/.test(await txt(o.p, 'successScreen'))); await o.done(); });
test('حجز: مينفعش أكتر من رصيد الإذن', async () => { const o = await open('hawa_booking.html', { user: CLIENT, mock: PERMIT });
  await toSuggest(o); await o.p.evaluate(() => qtyInput(0, '500')); assert.strictEqual(await o.p.evaluate(() => qtyPlan()[0].units), 100); await o.done(); });
test('حجز: رفض السيرفر بيظهر للتاجر ومفيش شاشة نجاح', async () => { const o = await open('hawa_booking.html', { user: CLIENT, mock: { ...PERMIT, 'rpc/book_from_permit': { ok: false, error: 'CAPACITY_FULL: الميعاد اتملى' } } });
  await toSuggest(o); await o.p.evaluate(() => qtyBook(0)); assert(/الميعاد اتملى/.test(await body(o.p))); assert(!/تم الحجز بنجاح/.test(await txt(o.p, 'successScreen'))); await o.done(); });

// ───── 5) حجوزاتى: تعديل وإلغاء ─────
const MINE = (_, key) => /قيد الانتظار/.test(key) ? [BOOKING] : [];
const list = async o => { await o.p.evaluate(() => { switchTab('my'); return loadMyBookings(); }); };
test('إلغاء حجز بالزرار والتأكيد', async () => { const o = await open('hawa_booking.html', { user: CLIENT, mock: { bookings: MINE, 'rpc/client_cancel_booking': { ok: true } } });
  await list(o); await o.p.click('button[data-action="cancel"]'); assert.strictEqual(o.sent('rpc/client_cancel_booking').length, 0, 'لغى قبل التأكيد'); await o.p.click('#cancelYes');
  await until(() => o.sent('rpc/client_cancel_booking').length === 1, 'طلب الإلغاء متبعتش'); assert.strictEqual(o.sent('rpc/client_cancel_booking')[0].body.p_id, 77);
  await until(async () => /تم إلغاء الحجز/.test(await body(o.p)), 'رسالة النجاح مظهرتش'); await o.done(); });
test('إلغاء مرفوض: ميقولش إنه اتلغى', async () => { const o = await open('hawa_booking.html', { user: CLIENT, mock: { bookings: MINE, 'rpc/client_cancel_booking': { ok: false, error: 'late' } } });
  await list(o); await o.p.evaluate(() => doCancelBooking(77)); assert(!/تم إلغاء الحجز/.test(await body(o.p))); await o.done(); });
test('تعديل حجز: الفورم بيتملى والتعديل بيتبعت صح', async () => { const o = await open('hawa_booking.html', { user: CLIENT, mock: { bookings: MINE, 'rpc/client_booking_edit': { ok: true } } });
  await list(o); await o.p.click('button[data-action="edit"]');
  assert.deepStrictEqual(await o.p.evaluate(() => [editMode.id, bk.warehouse, bk.vehicle, bk.count, bk.dateStr, bk.slot]), [77, 'السادات', 'موتسيكل', 2, BOOKING.loading_date, '10:00 - 11:00']);
  await o.p.evaluate(() => { getActiveLimits = async () => ({ per_booking_vehicles: 10, daily_vehicles: 20, weekly_vehicles: 50, permit_max_vehicles: 50, open_bookings_max: 5, open_bookings_period: 'week' }); bk.count = 3; return confirm_booking(); });
  const e = o.sent('rpc/client_booking_edit'); assert.strictEqual(e.length, 1, 'التعديل متبعتش: ' + (await body(o.p)).slice(0, 200)); assert.strictEqual(e[0].body.p_id, 77); assert.strictEqual(e[0].body.p.count, 3); assert.strictEqual(e[0].body.p.loading_date, BOOKING.loading_date);
  const s = await txt(o.p, 'successScreen'); assert(/تم تعديل الحجز #7/.test(s)); assert(!/undefined|null|Invalid/.test(s)); await o.done(); });

// ───── الأخطاء: رسالة مفهومة + تسجيل ─────
test('خطأ تقنى: التاجر يشوف رسالة مفهومة والتفاصيل تتسجل', async () => { const o = await open('hawa_booking.html', { user: CLIENT, mock: { bookings: MINE, 'rpc/client_cancel_booking': { __status: 500, body: { message: 'relation "x" does not exist' } } } });
  assert(!/relation/.test(await o.p.evaluate(() => clErr('relation "x" does not exist')))); assert(/النت/.test(await o.p.evaluate(() => hwMsg(new TypeError('Failed to fetch'))))); assert.strictEqual(await o.p.evaluate(() => hwMsg(new Error('الميعاد اتملى'))), 'الميعاد اتملى');
  await o.p.evaluate(() => doCancelBooking(77)); await until(() => o.sent('rpc/log_page_error').some(c => c.body.p.kind === 'http' && /relation/.test(c.body.p.msg)), 'الخطأ متسجلش'); await o.done(); });
test('رفض عادى بالعربى مش بيتسجل كعطل، وخطأ الجافاسكريبت بيتسجل مرة واحدة', async () => { const o = await open('hawa_booking.html', { user: CLIENT, mock: { 'rpc/zz': { __status: 400, body: { message: 'الحجز مغلق' } } } });
  await o.p.evaluate(async () => { await fetch(SB + '/rest/v1/rpc/zz', { method: 'POST' }); for (let i = 0; i < 3; i++) setTimeout(() => { throw new Error('boom'); }, 0); }); await o.p.waitForTimeout(400);
  const s = o.sent('rpc/log_page_error').map(c => c.body.p); assert(!s.some(x => /zz/.test(x.src))); assert.strictEqual(s.filter(x => /boom/.test(x.msg)).length, 1); await o.done(); });

// ───── 6) تسوية الحسابات ─────
const sheet = async () => { const o = await open('hawa_admin.html'); await o.p.evaluate(() => { window.__save = null;
  const open1 = { id: 3, status: 'open', rev: 0, extras: [], rows: [{ d: '2026-12-01', in: '1000', out: '300', note: 'أ' }, { out: '=10*20', note: 'ب' }, { in: '500', out: '50', note: 'ج', x1: '5' }, { out: '7', note: 'د' }] };
  rpcSecure = async (fn, a) => { if (fn === 'acs_state') return JSON.parse(JSON.stringify({ can_edit: true, books: [{ id: 1, name: 'تجربة', opening: 0, opening_raw: null, carried: 100, closed_n: 0, hidden_rows: 0, names: [], report: { cols: [{ k: 'x1', name: 'عمولة', t: 'num' }] }, open: open1 }] }));
    if (fn === 'acs_period_save') { window.__save = a.p; return { ok: true, rev: 1, rows: a.p.rows, extras: [], opening: 100 }; } return { ok: true }; };
  document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').style.display = 'flex';
  document.querySelectorAll('.section').forEach(x => x.classList.remove('active')); document.getElementById('sec-settle').classList.add('active'); return acsLoad(true); }); await o.p.waitForTimeout(200); return o; };
test('تسوية: الوارد والمنصرف والرصيد بيتحسبوا صح', async () => { const o = await sheet(); const n = async i => Number((await txt(o.p, i)).replace(/,/g, ''));
  assert.strictEqual(await n('acs-tin'), 1500); assert.strictEqual(await n('acs-tout'), 557); assert(/1,043/.test(await txt(o.p, 'sec-settle')), 'الرصيد = 100 + 1500 − 557'); await o.done(); });
test('تسوية: Ctrl بيجمع الخانات المختارة بس', async () => { const o = await sheet(); const c = r => o.p.locator(`#acs-tb tr[data-r="${r}"] td[data-k="out"]`);
  await c(0).click(); await c(1).click({ modifiers: ['Control'] }); await c(3).click({ modifiers: ['Control'] }); assert(/507/.test(await txt(o.p, 'acs-csinfo'))); await o.done(); });
test('تسوية: الحفظ مبيضيعش الأعمدة المضافة', async () => { const o = await sheet(); await o.p.evaluate(() => { acsTouch(); return acsSave(true); });
  const s = await o.p.evaluate(() => window.__save); assert.strictEqual(s.rows.length, 4); assert.strictEqual(s.rows[2].x1, '5'); assert.strictEqual(s.rows[1].out, '=10*20'); await o.done(); });

(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + srv.address().port;
  browser = await require('playwright').chromium.launch(); let bad = 0;
  for (const t of tests) { const s = Date.now(); try { await t.fn(); console.log('✅', t.name, `(${Date.now() - s}ms)`); } catch (e) { bad++; console.log('❌', t.name, '\n   ', String(e.message).slice(0, 600)); } }
  await browser.close(); srv.close(); console.log(`\n${tests.length - bad} من ${tests.length} نجحوا`); process.exit(bad ? 1 : 0);
})();
