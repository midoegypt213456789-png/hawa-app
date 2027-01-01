// 🐞 تسجيل أخطاء الصفحات (للتاجر والموظف): خطأ جافاسكريبت، أو رد سيرفر برسالة تقنية. ← page_errors فى الداتابيز
// مش بيبعت اللى المستخدم كتبه ولا بيانات الطلب: اسم الصفحة + نص الخطأ + مكانه بس. بحد أقصى 8 فى الفتحة الواحدة، وعمره ما يوقف الصفحة.
(function () {
  var U = 'https://oqsowwtjutpjdypjpcum.supabase.co', f0 = window.fetch, n = 0, seen = {}, AR = /[\u0600-\u06FF]/;
  var SKIP = /^Script error\.?$|ResizeObserver|AbortError|aborted|cancelled|NotAllowedError|Failed to fetch|NetworkError|Load failed|^session$/i;
  function log(kind, msg, src) {
    try {
      msg = String(msg || '').slice(0, 300); src = String(src || '').slice(0, 160); if (!msg || SKIP.test(msg) || n >= 8) return;
      var k = kind + msg + src; if (seen[k]) return; seen[k] = 1; n++;
      if (typeof KEY === 'undefined' || !f0) return; var uid = null; try { uid = (typeof user !== 'undefined' && user && user.id) || (typeof emp !== 'undefined' && emp && emp.id) || null; } catch (_) {}
      f0.call(window, U + '/rest/v1/rpc/log_page_error', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ p: { page: location.pathname.split('/').pop() || 'index', kind: kind, msg: msg, src: src, uid: uid, ua: navigator.userAgent.slice(0, 160) } }) }).catch(function () {});
    } catch (_) {}
  }
  window.hwLogErr = log;
  window.addEventListener('error', function (e) { if (e && e.message) log('js', e.message, String(e.filename || '').split('/').pop().split('?')[0] + ':' + (e.lineno || 0)); });
  window.addEventListener('unhandledrejection', function (e) { var r = e && e.reason; var m = String((r && r.message) || r || ''); if (!AR.test(m)) log('promise', m, String((r && r.stack) || '').split('\n')[1] || ''); });
  if (f0) window.fetch = function (u, o) {
    var p = f0.apply(this, arguments);
    try { var url = typeof u === 'string' ? u : ((u && u.url) || '');
      if (/supabase\.co\/(rest|functions)\//.test(url) && url.indexOf('log_page_error') < 0) p.then(function (r) { if (r.ok) return;
        r.clone().text().then(function (t) { var m = t; try { var j = JSON.parse(t); m = j.message || j.error || t; } catch (_) {} m = String(m || ''); if (AR.test(m)) return;   // رسالة عربى = رفض عادى من القواعد، مش عطل
          log('http', r.status + ' ' + m, url.split('?')[0].split('/v1/')[1]); }).catch(function () {}); }).catch(function () {}); } catch (_) {}
    return p; };
})();
