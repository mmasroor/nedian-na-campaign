/* masroor.info – invisible visit & click tracker (self-hosted, no third parties).
   Sends: page view on load, a click for any element with data-track="name",
   and engaged time when the visitor leaves / switches tabs. */
(function () {
  var API = window.STATS_API;
  if (!API || /__STATS_API__/.test(API)) return;
  var ls = null, ss = null;
  try { ls = window.localStorage; ss = window.sessionStorage; } catch (e) {}
  try { if (ls && ls.getItem('_notrack') === '1') return; } catch (e) {}   // owner's own browser

  function rid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  function keep(store, key) {
    try { var v = store.getItem(key); if (!v) { v = rid(); store.setItem(key, v); } return v; }
    catch (e) { return rid(); }
  }
  var vid = keep(ls, '_vid'), sid = keep(ss, '_sid');
  var q = new URLSearchParams(location.search);

  function send(type, extra) {
    var d = {
      t: type, p: location.pathname, r: document.referrer,
      us: q.get('utm_source') || q.get('ref') || q.get('src') || '',
      um: q.get('utm_medium') || '', uc: q.get('utm_campaign') || '',
      l: navigator.language || '', s: screen.width + 'x' + screen.height, v: vid, ss: sid
    };
    for (var k in extra) d[k] = extra[k];
    var body = JSON.stringify(d), url = API.replace(/\/$/, '') + '/t';
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(url, body)) return;
    } catch (e) {}
    try { fetch(url, { method: 'POST', body: body, keepalive: true, mode: 'no-cors' }); } catch (e) {}
  }

  send('pageview');

  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-track]') : null;
    if (el) send('click', { n: el.getAttribute('data-track') });
  }, true);

  // Engaged time: counts only while the page is visible
  var active = 0, since = Date.now();
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      active += Date.now() - since;
      send('engage', { d: active });
    } else {
      since = Date.now();
    }
  });
})();
