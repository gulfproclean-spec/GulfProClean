// admin-quotes.js — the "Quote requests" section of admin.html.
//
// People who used "Get My Free Quote" on the quote pages, newest first,
// saved by functions/api/quote-requests.js. Only the admin token can read
// them. Everything shown is visitor-typed text, so it is escaped, and
// email and phone links are built only from values that pass a strict check.
(function () {
  var token = null;
  var oldest = null;

  function esc(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function when(d) {
    try {
      return new Date(d).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return esc(d); }
  }
  function mailLink(email) {
    return /^[^\s@<>"'&]+@[^\s@<>"'&]+\.[^\s@<>"'&]+$/.test(email || '')
      ? '<a href="mailto:' + esc(email) + '" style="color:#8a6221">' + esc(email) + '</a>' : esc(email);
  }
  function telLink(phone) {
    var digits = String(phone || '').replace(/[^0-9+]/g, '');
    return digits.length >= 10 ? '<a href="tel:' + esc(digits) + '" style="color:#8a6221">' + esc(phone) + '</a>' : esc(phone);
  }
  function api(path) {
    return fetch(path, { headers: { 'Authorization': 'Bearer ' + token } }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || res.statusText);
        return data;
      });
    });
  }

  function rowHtml(q) {
    return '<div style="border:1px solid #d8d3c8;border-radius:6px;padding:12px 14px;margin:0 0 10px;background:#fff">' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:baseline">' +
      '<strong style="font-size:14px">' + esc(q.name) + '</strong>' +
      '<span style="font-size:12px;color:#7a746a">' + (q.side === 'commercial' ? 'Business' : 'Home') + ' · ' + esc(q.service) +
      ' · ' + when(q.created_at) + ' Central</span></div>' +
      '<div style="font-size:13.5px;line-height:1.6;margin-top:4px">' + telLink(q.phone) + ' · ' + mailLink(q.email) + '<br>' + esc(q.address) + '</div>' +
      '</div>';
  }

  function load(more) {
    var el = document.getElementById('quotes-list');
    var moreBtn = document.getElementById('quotes-more');
    if (!more) { oldest = null; el.innerHTML = 'Loading…'; }
    var q = more && oldest ? '?before=' + encodeURIComponent(oldest) : '';
    api('/api/quote-requests' + q).then(function (data) {
      var list = data.requests || [];
      if (!more) el.innerHTML = list.length ? '' : '<p style="color:#7a746a">No quote requests yet.</p>';
      el.insertAdjacentHTML('beforeend', list.map(rowHtml).join(''));
      if (list.length) oldest = list[list.length - 1].created_at;
      moreBtn.style.display = list.length === 50 ? 'inline-block' : 'none';
    }).catch(function (err) {
      el.innerHTML = '<p class="status err">' + esc(err.message) +
        (/relation|does not exist/i.test(err.message) ? ' (run migrations/040_quote_requests.sql in Neon)' : '') + '</p>';
    });
  }

  window.GPC_QUOTES = {
    init: function (adminToken) {
      token = adminToken;
      document.getElementById('quotes-refresh').addEventListener('click', function () { load(false); });
      document.getElementById('quotes-more').addEventListener('click', function () { load(true); });
      load(false);
    },
  };
})();
