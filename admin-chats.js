// admin-chats.js — the "Website chats" section of admin.html.
//
// Read-only list of conversations visitors had with the site's virtual
// assistant (chat-assistant.js), saved by functions/api/chat.js. Only the
// admin token can read them. Chats delete themselves 12 months after their
// last message. Everything shown is visitor-typed text, so it is escaped.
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
      return new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return esc(d); }
  }
  function api(path) {
    return fetch(path, { headers: { 'Authorization': 'Bearer ' + token } }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || res.statusText);
        return data;
      });
    });
  }

  function rowHtml(c) {
    return '<div class="rev-card" style="border:1px solid #d8d3c8;border-radius:6px;padding:12px 14px;margin:0 0 10px;background:#fff">' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:baseline">' +
      '<strong style="font-size:14px">' + esc(c.first_question || '(no question)') + '</strong>' +
      '<span style="font-size:12px;color:#7a746a">' + when(c.last_message_at) + ' · ' + esc(c.message_count) + ' messages' +
      (c.first_page ? ' · started on ' + esc(c.first_page) : '') + '</span>' +
      '<button type="button" class="secondary" data-chat-open="' + esc(c.id) + '" style="margin-left:auto;background:#e3ded2;padding:6px 12px;font-size:12.5px">Read chat</button>' +
      '</div><div class="rev-body" id="chat-body-' + esc(c.id) + '"></div></div>';
  }

  function transcriptHtml(messages) {
    if (!messages.length) return '<p style="color:#7a746a">No messages.</p>';
    return messages.map(function (m) {
      var visitor = m.role === 'visitor';
      return '<div style="margin:0 0 10px;' + (visitor ? '' : 'padding-left:14px;border-left:3px solid #b68235;') + '">' +
        '<div style="font-size:11px;color:#7a746a;text-transform:uppercase;letter-spacing:.04em">' +
        (visitor ? 'Visitor' : 'Assistant' + (m.topic ? ' · ' + esc(m.topic) : '')) + ' · ' + when(m.created_at) +
        (m.page ? ' · ' + esc(m.page) : '') + '</div>' +
        '<div style="white-space:pre-wrap;font-size:13.5px;line-height:1.55">' + esc(m.body) + '</div></div>';
    }).join('');
  }

  function load(more) {
    var el = document.getElementById('chats-list');
    var moreBtn = document.getElementById('chats-more');
    if (!more) { oldest = null; el.innerHTML = 'Loading…'; }
    var q = more && oldest ? '?before=' + encodeURIComponent(oldest) : '';
    api('/api/chat' + q).then(function (data) {
      var list = data.conversations || [];
      if (!more) el.innerHTML = list.length ? '' : '<p style="color:#7a746a">No chats yet.</p>';
      el.insertAdjacentHTML('beforeend', list.map(rowHtml).join(''));
      if (list.length) oldest = list[list.length - 1].last_message_at;
      moreBtn.style.display = list.length === 50 ? 'inline-block' : 'none';
    }).catch(function (err) {
      el.innerHTML = '<p class="status err">' + esc(err.message) +
        (/relation|does not exist/i.test(err.message) ? ' (run migrations/039_chat_conversations.sql in Neon)' : '') + '</p>';
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-chat-open]');
    if (!b || !token) return;
    var id = b.getAttribute('data-chat-open');
    var body = document.getElementById('chat-body-' + id);
    if (!body) return;
    if (body.classList.contains('open')) { body.classList.remove('open'); b.textContent = 'Read chat'; return; }
    body.classList.add('open');
    b.textContent = 'Hide chat';
    body.innerHTML = 'Loading…';
    api('/api/chat?id=' + encodeURIComponent(id)).then(function (data) {
      body.innerHTML = transcriptHtml(data.messages || []);
    }).catch(function (err) { body.innerHTML = '<p class="status err">' + esc(err.message) + '</p>'; });
  });

  window.GPC_CHATS = {
    init: function (adminToken) {
      token = adminToken;
      document.getElementById('chats-refresh').addEventListener('click', function () { load(false); });
      document.getElementById('chats-more').addEventListener('click', function () { load(true); });
      load(false);
    },
  };
})();
