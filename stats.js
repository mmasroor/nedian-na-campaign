// Stats dashboard logic (kept out of the HTML so the page can use a strict Content-Security-Policy)
if (window.top !== window.self) { try { window.top.location = window.self.location.href; } catch (e) { document.documentElement.style.display = 'none'; } }
(function () {
  var API = (window.STATS_API || '').replace(/\/$/, '');
  var KEY = 'stats_key';
  var last = null;
  var $ = function (id) { return document.getElementById(id); };
  var mem = {};
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] || null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
  };
  var fmt = function (n) { return (n || 0).toLocaleString(); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var regionNames; try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) {}
  var langNames; try { langNames = new Intl.DisplayNames(['en'], { type: 'language' }); } catch (e) {}
  function flag(cc) { return /^[A-Z]{2}$/.test(cc || '') ? String.fromCodePoint.apply(null, cc.split('').map(function (c) { return 127397 + c.charCodeAt(0); })) : '🌐'; }
  function country(cc) { if (!cc) return '(unknown)'; try { return regionNames ? regionNames.of(cc) : cc; } catch (e) { return cc; } }
  function lang(l) { if (!l) return '(unknown)'; try { return langNames ? langNames.of(l) + ' (' + l + ')' : l; } catch (e) { return l; } }
  var BUTTONS = { 'click-call': '📞 Call button', 'click-email': '✉️ Email button', 'click-download': '⬇️ Download flyer', 'click-flyer-image': '🖼️ Flyer image tap' };

  function table(el, rows, cols) {
    var box = $(el);
    if (!rows || !rows.length) { box.innerHTML = '<p class="muted">No data yet.</p>'; return; }
    var max = Math.max.apply(null, rows.map(function (r) { return r[cols[1].key] || 0; })) || 1;
    var h = '<table><thead><tr>' + cols.map(function (c, i) { return '<th' + (i ? ' class="n"' : '') + '>' + c.label + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr>' + cols.map(function (c, i) {
        var v = c.fmt ? c.fmt(r) : r[c.key];
        if (i === 0) return '<td class="barcell"><i style="width:' + Math.round(100 * (r[cols[1].key] || 0) / max) + '%"></i><span>' + v + '</span></td>';
        return '<td class="n">' + v + '</td>';
      }).join('') + '</tr>';
    });
    box.innerHTML = h + '</tbody></table>';
  }
  var VIEWS = { key: 'views', label: 'Views', fmt: function (r) { return fmt(r.views); } };
  var VISITORS = { key: 'visitors', label: 'Visitors', fmt: function (r) { return fmt(r.visitors); } };
  function dim(el, rows, labelFn) {
    table(el, rows, [{ key: 'k', label: '', fmt: function (r) { return labelFn ? labelFn(r.k) : esc(r.k || '(unknown)'); } }, VIEWS, VISITORS]);
  }

  async function load() {
    var days = $('range').value;
    var r = await fetch(API + '/stats?days=' + days, { headers: { Authorization: 'Bearer ' + store.get(KEY) } });
    if (r.status === 401) throw new Error('auth');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var s = await r.json(); last = s;
    var t = s.totals;

    $('kViews').textContent = fmt(t.pageviews);
    $('kVisitors').textContent = fmt(t.visitors);
    $('kNewRet').textContent = fmt(t.new_visitors) + ' new · ' + fmt(t.returning_visitors) + ' returning';
    $('kSessions').textContent = fmt(t.sessions);
    $('kClicks').textContent = fmt(t.clicks);
    $('kClickers').textContent = 'by ' + fmt(t.clickers) + ' visitors';
    $('kCtr').textContent = t.visitors ? (100 * t.click_through_rate).toFixed(1) + '%' : '–';
    var sec = t.avg_engaged_seconds || 0;
    $('kTime').textContent = sec ? (sec >= 60 ? Math.floor(sec / 60) + 'm ' + (sec % 60) + 's' : sec + 's') : '–';
    var cset = {}; (s.countries || []).forEach(function (c) { if (c.k) cset[c.k] = 1; });
    $('kCountries').textContent = fmt(Object.keys(cset).length);
    var nc = (s.cities || []).filter(function (c) { return c.city; }).length; $('kCities').textContent = fmt(nc) + (nc === 1 ? ' city' : ' cities');
    $('tzLabel').textContent = '(' + s.timezone + ')';

    // Daily chart (fill empty days)
    var byDay = {}; (s.daily || []).forEach(function (d) { byDay[d.day] = d; });
    var n = Math.min(+days, 120), list = [];
    if (+days > 120 && s.daily.length) { list = s.daily.map(function (d) { return d.day; }); }
    else { for (var i = n - 1; i >= 0; i--) { var dt = new Date(Date.now() - i * 86400000); list.push(dt.toLocaleDateString('en-CA', { timeZone: s.timezone })); } }
    var maxV = Math.max(1, Math.max.apply(null, list.map(function (d) { return byDay[d] ? byDay[d].pageviews : 0; })));
    $('daily').innerHTML = list.map(function (d) {
      var x = byDay[d] || { pageviews: 0, visitors: 0, clicks: 0 };
      return '<div class="col" data-t="' + d + '\n' + x.pageviews + ' views · ' + x.visitors + ' visitors\n' + x.clicks + ' clicks">' +
        '<div class="pv" style="height:' + (100 * x.pageviews / maxV) + '%"></div>' + (x.clicks ? '<div class="ck"></div>' : '') + '</div>';
    }).join('');
    $('ax0').textContent = list[0] || ''; $('ax1').textContent = list[list.length - 1] || '';

    var hrs = new Array(24).fill(0); (s.hourly || []).forEach(function (h) { hrs[h.hour] = h.views; });
    var maxH = Math.max.apply(null, hrs.concat([1]));
    $('hourly').innerHTML = hrs.map(function (v, h) {
      var lbl = (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
      return '<div class="col" data-t="' + lbl + ': ' + v + ' views"><div class="pv" style="height:' + (100 * v / maxH) + '%"></div></div>';
    }).join('');

    // Map
    var cities = (s.cities || []).filter(function (c) { return c.lat != null && c.lon != null; });
    var maxC = Math.max.apply(null, cities.map(function (c) { return c.views; }).concat([1]));
    $('dots').innerHTML = cities.map(function (c) {
      var x = (c.lon + 180) / 360 * 1000, y = (90 - c.lat) / 180 * 500, r = 3 + 12 * Math.sqrt(c.views / maxC);
      var label = [c.city, c.region, country(c.country)].filter(Boolean).join(', ');
      return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(1) + '"><title>' + esc(label) + ' — ' + c.views + ' views, ' + c.visitors + ' visitors</title></circle>';
    }).join('');

    table('clicks', s.clicks, [
      { key: 'name', label: 'Button', fmt: function (r) { return esc(BUTTONS[r.name] || r.name); } },
      { key: 'clicks', label: 'Clicks', fmt: function (r) { return fmt(r.clicks); } },
      { key: 'visitors', label: 'Visitors', fmt: function (r) { return fmt(r.visitors); } }]);
    dim('countries', s.countries, function (k) { return flag(k) + ' ' + esc(country(k)); });
    table('regions', s.regions, [{ key: 'region', label: '', fmt: function (r) { return flag(r.country) + ' ' + esc((r.region || '(unknown)') + ', ' + country(r.country)); } }, VIEWS, VISITORS]);
    table('cities', (s.cities || []).slice(0, 60), [{ key: 'city', label: '', fmt: function (r) { return flag(r.country) + ' ' + esc([r.city || '(unknown)', r.region].filter(Boolean).join(', ')); } }, VIEWS, VISITORS]);
    dim('referrers', s.referrers, function (k) { return esc(k || 'Direct / QR code / typed link'); });
    dim('utm_sources', s.utm_sources, function (k) { return esc(k || '(none)'); });
    dim('utm_campaigns', s.utm_campaigns, function (k) { return esc(k || '(none)'); });
    dim('devices', s.devices, function (k) { return ({ mobile: '📱 Mobile', tablet: '📟 Tablet', desktop: '💻 Desktop' })[k] || '(unknown)'; });
    dim('browsers', s.browsers); dim('systems', s.systems);
    dim('languages', s.languages, function (k) { return esc(lang(k)); });
    dim('screens', s.screens); dim('paths', s.paths);

    var rec = s.recent || [];
    $('recent').innerHTML = rec.length ? '<table><thead><tr><th>When</th><th>Event</th><th>Location</th><th>Device</th><th>Source</th></tr></thead><tbody>' +
      rec.map(function (e) {
        return '<tr><td>' + esc(new Date(e.ts).toLocaleString()) + '</td>' +
          '<td>' + (e.type === 'click' ? '<span class="pill click">' + esc(BUTTONS[e.name] || e.name) + '</span>' : '<span class="pill">Page view</span>') + '</td>' +
          '<td>' + flag(e.country) + ' ' + esc([e.city, e.region, e.country].filter(Boolean).join(', ') || '(unknown)') + '</td>' +
          '<td>' + esc([e.device, e.os, e.browser].filter(Boolean).join(' · ')) + '</td>' +
          '<td>' + esc(e.utm_source || e.ref || 'Direct') + '</td></tr>';
      }).join('') + '</tbody></table>' : '<p class="muted">No activity yet.</p>';

    $('updated').textContent = 'Updated ' + new Date().toLocaleString();
  }

  function csv() {
    if (!last) return;
    var lines = [['Section', 'Item', 'Views/Clicks', 'Visitors']];
    var add = function (sec, rows, lab, val) { (rows || []).forEach(function (r) { lines.push([sec, lab(r), val(r), r.visitors]); }); };
    add('Button clicks', last.clicks, function (r) { return BUTTONS[r.name] || r.name; }, function (r) { return r.clicks; });
    add('Country', last.countries, function (r) { return country(r.k); }, function (r) { return r.views; });
    add('Region', last.regions, function (r) { return (r.region || '') + ', ' + country(r.country); }, function (r) { return r.views; });
    add('City', last.cities, function (r) { return [r.city, r.region, r.country].filter(Boolean).join(', '); }, function (r) { return r.views; });
    add('Referrer', last.referrers, function (r) { return r.k || 'Direct'; }, function (r) { return r.views; });
    add('Daily', last.daily, function (r) { return r.day; }, function (r) { return r.pageviews; });
    var text = lines.map(function (l) { return l.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = 'masroor-stats-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
  }

  async function start() {
    if (!API || /__STATS_API__/.test(API)) { $('login').classList.remove('hidden'); $('err').textContent = 'The stats service is not connected yet.'; $('go').disabled = true; return; }
    if (!store.get(KEY)) { $('login').classList.remove('hidden'); $('dash').classList.add('hidden'); return; }
    $('login').classList.add('hidden'); $('dash').classList.remove('hidden');
    try { await load(); }
    catch (e) {
      if (e.message === 'auth') { store.del(KEY); $('err').textContent = 'Wrong password. Please try again.'; }
      else { $('err').textContent = 'Could not load stats (' + e.message + '). Please try again.'; }
      $('dash').classList.add('hidden'); $('login').classList.remove('hidden');
    }
  }

  $('go').onclick = function () { var v = $('keyInput').value.trim(); if (!v) return; store.set(KEY, v); store.set('_notrack', '1'); $('err').textContent = ''; start(); };
  $('keyInput').onkeydown = function (e) { if (e.key === 'Enter') $('go').click(); };
  $('refresh').onclick = start; $('range').onchange = start; $('csv').onclick = csv;
  $('signout').onclick = function () { store.del(KEY); start(); };
  start();
})();
