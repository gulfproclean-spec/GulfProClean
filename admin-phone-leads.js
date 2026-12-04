// admin-phone-leads.js — the "Phone leads" section of admin.html.
//
// Calls the AI phone assistant answered (customers and job applicants), newest first, saved by
// functions/api/voice/lead.js and read through functions/api/phone-leads.js.
// Each one shows where the lead came from: how the caller heard about the
// business and which line they called. Everything shown is what a speech
// model wrote down from the caller, so it is escaped, and phone and email
// links are built only from values that pass a strict check.
(function () {
  var token = null;
  var oldest = null;
  var source = '';
  var type = '';
  var TYPE_LABELS = { residential: 'Residential', commercial: 'Commercial', job_applicant: 'Job applicant', unknown: 'Not given' };

  var SOURCE_LABELS = {
    google: 'Google', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube',
    nextdoor: 'Nextdoor', yelp: 'Yelp', website: 'Website', referral: 'Referral', flyer: 'Flyer or card',
    repeat_customer: 'Existing customer', other: 'Other', unknown: 'Not given',
  };
  var LINE_LABELS = { business_line: 'Business line (850)', assistant_line: 'Assistant line (904)' };
  var PROPERTY = { home: 'Home', business: 'Business', vacation_rental: 'Vacation rental', other: 'Other' };
  var FREQ = { one_time: 'One time', weekly: 'Weekly', biweekly: 'Every two weeks', monthly: 'Monthly', not_sure: 'Not sure yet' };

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
  function phone(e164) {
    var m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164 || '');
    if (!m) return esc(e164);
    return '<a href="tel:+1' + m[1] + m[2] + m[3] + '" style="color:#8a6221">(' + m[1] + ') ' + m[2] + '-' + m[3] + '</a>';
  }
  function mailLink(email) {
    return /^[^\s@<>"'&]+@[^\s@<>"'&]+\.[^\s@<>"'&]+$/.test(email || '')
      ? '<a href="mailto:' + esc(email) + '" style="color:#8a6221">' + esc(email) + '</a>' : esc(email);
  }
  function api(path) {
    return fetch(path, { headers: { 'Authorization': 'Bearer ' + token } }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || res.statusText);
        return data;
      });
    });
  }

  function sourceText(l) {
    var label = SOURCE_LABELS[l.lead_source || 'unknown'] || 'Other';
    if (l.source_detail && l.source_detail.toLowerCase() !== label.toLowerCase()) label += ' (' + l.source_detail + ')';
    return label;
  }

  function applicantHtml(l) {
    var details = [l.service ? 'Work wanted: ' + l.service : '', l.size ? 'Experience: ' + l.size : '', l.timing ? 'Can start: ' + l.timing : '']
      .filter(Boolean).map(esc).join(' · ');
    return '<div style="border:1px solid #d8d3c8;border-radius:6px;padding:12px 14px;margin:0 0 10px;background:#fff">' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:baseline">' +
      '<strong style="font-size:14px">' + (esc(l.name) || 'No name given') + '</strong>' +
      '<span style="font-size:12px;font-weight:600;border-radius:4px;padding:1px 7px;background:#efe4f5;color:#5b2a73">Job applicant</span>' +
      '<span style="font-size:12px;color:#7a746a">' + when(l.created_at) + ' Central</span></div>' +
      '<div style="font-size:13.5px;line-height:1.6;margin-top:4px">' + phone(l.callback_number) +
      (l.caller_id && l.caller_id !== l.callback_number ? ' · caller ID ' + phone(l.caller_id) : '') +
      (l.email ? ' · ' + mailLink(l.email) : '') +
      (l.city ? '<br>Lives in ' + esc(l.city) : '') + (details ? '<br>' + details : '') +
      (l.notes ? '<br><em>' + esc(l.notes) + '</em>' : '') + '</div>' +
      '</div>';
  }

  function rowHtml(l) {
    if (l.caller_type === 'job_applicant') return applicantHtml(l);
    var details = [PROPERTY[l.property_type], l.service, l.size, FREQ[l.frequency], l.timing ? 'Start: ' + l.timing : '']
      .filter(Boolean).map(esc).join(' · ');
    var area = [l.city, l.address].filter(Boolean).map(esc).join(', ');
    return '<div style="border:1px solid #d8d3c8;border-radius:6px;padding:12px 14px;margin:0 0 10px;background:#fff">' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:baseline">' +
      '<strong style="font-size:14px">' + (esc(l.name) || 'No name given') + '</strong>' +
      (l.service_type ? '<span style="font-size:12px;font-weight:600;border-radius:4px;padding:1px 7px;' +
        (l.service_type === 'commercial' ? 'background:#e1ebf5;color:#1f4a73' : 'background:#e5f1e6;color:#25592b') + '">' +
        esc(TYPE_LABELS[l.service_type] || l.service_type) + '</span>' : '') +
      '<span style="font-size:12px;color:#7a746a">' + when(l.created_at) + ' Central</span></div>' +
      '<div style="font-size:13px;margin-top:4px"><span style="background:#f3ead8;color:#6b4a14;border-radius:4px;padding:1px 7px">Heard about us: ' +
      esc(sourceText(l)) + '</span>' +
      (l.line ? ' <span style="color:#7a746a">· Called the ' + esc(LINE_LABELS[l.line] || l.line) + '</span>' : '') + '</div>' +
      '<div style="font-size:13.5px;line-height:1.6;margin-top:4px">' + phone(l.callback_number) +
      (l.caller_id && l.caller_id !== l.callback_number ? ' · caller ID ' + phone(l.caller_id) : '') +
      (l.email ? ' · ' + mailLink(l.email) : '') +
      (area ? '<br>' + area : '') + (details ? '<br>' + details : '') +
      (l.notes ? '<br><em>' + esc(l.notes) + '</em>' : '') + '</div>' +
      '</div>';
  }

  function countsHtml(counts, types) {
    if (!counts || !counts.length) return '';
    var total = counts.reduce(function (a, c) { return a + c.calls; }, 0);
    return '<p style="font-size:13px;color:#7a746a;margin:0 0 10px">Last 90 days, ' + total + ' call' + (total === 1 ? '' : 's') + ': ' +
      (types || []).map(function (t) { return esc(TYPE_LABELS[t.type] || t.type) + ' ' + t.calls; }).join(' · ') +
      '<br>Heard about us: ' +
      counts.map(function (c) { return esc(SOURCE_LABELS[c.source] || c.source) + ' ' + c.calls; }).join(' · ') + '</p>';
  }

  function load(more) {
    var el = document.getElementById('phone-leads-list');
    var moreBtn = document.getElementById('phone-leads-more');
    var countsEl = document.getElementById('phone-leads-counts');
    if (!more) { oldest = null; el.innerHTML = 'Loading…'; }
    var params = [];
    if (more && oldest) params.push('before=' + encodeURIComponent(oldest));
    if (source) params.push('source=' + encodeURIComponent(source));
    if (type) params.push('type=' + encodeURIComponent(type));
    api('/api/phone-leads' + (params.length ? '?' + params.join('&') : '')).then(function (data) {
      var list = data.leads || [];
      if (!more) {
        countsEl.innerHTML = countsHtml(data.counts, data.types);
        el.innerHTML = list.length ? '' : '<p style="color:#7a746a">No phone leads yet.</p>';
      }
      el.insertAdjacentHTML('beforeend', list.map(rowHtml).join(''));
      if (list.length) oldest = list[list.length - 1].created_at;
      moreBtn.style.display = list.length === 50 ? 'inline-block' : 'none';
    }).catch(function (err) {
      el.innerHTML = '<p class="status err">' + esc(err.message) +
        (/relation|does not exist|column/i.test(err.message) ? ' (run migrations 041, 042 and 043 in Neon)' : '') + '</p>';
    });
  }

  window.GPC_PHONE_LEADS = {
    init: function (adminToken) {
      token = adminToken;
      var sel = document.getElementById('phone-leads-source');
      Object.keys(SOURCE_LABELS).forEach(function (k) {
        var o = document.createElement('option');
        o.value = k; o.textContent = SOURCE_LABELS[k];
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { source = sel.value; load(false); });
      var typeSel = document.getElementById('phone-leads-type');
      typeSel.addEventListener('change', function () { type = typeSel.value; load(false); });
      document.getElementById('phone-leads-refresh').addEventListener('click', function () { load(false); });
      document.getElementById('phone-leads-more').addEventListener('click', function () { load(true); });
      load(false);
    },
  };
})();
