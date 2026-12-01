// site-chrome.js
// ---------------------------------------------------------------------------
// Nav, promo bar and footer for the plain-HTML pages (careers, vendors).
// The React marketing pages get the same chrome from gulfproclean-shared.jsx —
// keep the two in step when links change.
// ---------------------------------------------------------------------------

(function () {
  var NAVY = '#153238', GOLD = '#b68235', GOLD_DARK = '#8a6221', CREAM = '#f5f2ec', RULE = '#d8d3c8';

  var LINKS = [
    ['Residential', 'residential.html'],
    ['Commercial', 'commercial.html'],
    ['Careers', 'careers.html'],
    ['Vendors', 'vendors.html'],
    ['Contact Us', 'contact.html'],
    ['My Account', 'account.html'],
  ];

  var LOGO =
    '<svg width="24" height="24" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" style="flex-shrink:0;">' +
    '<circle cx="14" cy="14" r="12.5" stroke="' + GOLD + '" stroke-width="1.3"/>' +
    '<circle cx="14" cy="7.4" r="1.7" stroke="' + GOLD + '" stroke-width="1.4"/>' +
    '<path d="M14 9.1V20.5" stroke="' + GOLD + '" stroke-width="1.6" stroke-linecap="round"/>' +
    '<path d="M9.4 11.6h9.2" stroke="' + GOLD + '" stroke-width="1.6" stroke-linecap="round"/>' +
    '<path d="M6.8 15.2c0 3.9 3.2 6.5 7.2 6.5s7.2-2.6 7.2-6.5" stroke="' + GOLD + '" stroke-width="1.6" stroke-linecap="round"/>' +
    '</svg>';

  function navHtml(active) {
    var items = LINKS.map(function (l) {
      var on = l[1] === active;
      return '<a href="' + l[1] + '" style="color:inherit;opacity:' + (on ? '1' : '0.92') +
        ';font-weight:' + (on ? '600' : '400') + ';border-bottom:2px solid ' + (on ? GOLD : 'transparent') +
        ';padding-bottom:2px;">' + l[0] + '</a>';
    }).join('');

    return '' +
      '<nav style="position:sticky;top:0;z-index:50;background:' + CREAM + ';border-bottom:1px solid ' + RULE +
      ';display:flex;align-items:center;gap:24px;padding:14px clamp(20px,5vw,56px);color:' + NAVY +
      ';font-size:14px;flex-wrap:wrap;row-gap:8px;">' +
      '<a href="index.html" style="margin-right:auto;color:inherit;display:flex;align-items:center;gap:10px;">' + LOGO +
      '<span>' +
      '<span style="display:block;font-weight:800;font-size:21px;letter-spacing:-0.01em;">' +
      '<span style="color:' + NAVY + ';">Gulf</span><span style="color:' + GOLD + ';">ProClean</span></span>' +
      '<span style="display:block;font-size:11px;font-weight:500;letter-spacing:0.02em;color:#7a746a;margin-top:2px;">One Company. Everything Your Property Needs.</span>' +
      '<span style="display:block;font-size:9.5px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:' + GOLD_DARK + ';margin-top:2px;">★ Veteran Owned &amp; Family Operated</span>' +
      '</span></a>' + items + '</nav>' +
      // New customer offer: a sale starburst in the gold plans bar, in the page flow so it never covers text.
      '<style>.gpc-offer{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px 22px;padding:10px 20px;background:linear-gradient(135deg,#b68235,#d9a94a);color:#153238;}.gpc-burst{position:relative;flex:none;width:116px;height:116px;transform:rotate(-10deg);filter:drop-shadow(0 6px 10px rgba(0,0,0,0.28));}.gpc-burst-edge,.gpc-burst-core{position:absolute;clip-path:polygon(50.0% 0.0%,56.4% 9.5%,65.5% 2.4%,68.6% 13.5%,79.4% 9.5%,79.0% 21.0%,90.5% 20.6%,86.5% 31.4%,97.6% 34.5%,90.5% 43.6%,100.0% 50.0%,90.5% 56.4%,97.6% 65.5%,86.5% 68.6%,90.5% 79.4%,79.0% 79.0%,79.4% 90.5%,68.6% 86.5%,65.5% 97.6%,56.4% 90.5%,50.0% 100.0%,43.6% 90.5%,34.5% 97.6%,31.4% 86.5%,20.6% 90.5%,21.0% 79.0%,9.5% 79.4%,13.5% 68.6%,2.4% 65.5%,9.5% 56.4%,0.0% 50.0%,9.5% 43.6%,2.4% 34.5%,13.5% 31.4%,9.5% 20.6%,21.0% 21.0%,20.6% 9.5%,31.4% 13.5%,34.5% 2.4%,43.6% 9.5%);}.gpc-burst-edge{inset:0;background:#fde047;}.gpc-burst-core{inset:5px;background:#b91c1c;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:0.95;}.gpc-burst-pct{color:#fde047;font-weight:900;font-size:34px;letter-spacing:-0.03em;}.gpc-burst-off{color:#fff;font-weight:900;font-size:19px;letter-spacing:0.04em;}.gpc-offer-txt{display:flex;flex-direction:column;gap:2px;text-align:left;}.gpc-offer-k{font-size:11.5px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#7f1d1d;}.gpc-offer-big{font-size:21px;font-weight:800;line-height:1.2;}.gpc-offer-sm{font-size:13.5px;font-weight:700;}.gpc-offer-btn{background:#b91c1c;color:#fff;font-weight:800;font-size:15px;padding:10px 26px;border-radius:999px;text-decoration:none;white-space:nowrap;box-shadow:0 4px 12px rgba(127,29,29,0.3);}@media (max-width:720px){.gpc-offer{gap:8px 14px;padding:8px 14px;}.gpc-burst{width:90px;height:90px;}.gpc-burst-pct{font-size:27px;}.gpc-burst-off{font-size:15px;}.gpc-offer-big{font-size:17px;}.gpc-offer-sm{font-size:12px;}.gpc-offer-txt{max-width:230px;}}</style><div role="region" aria-label="New customer offer" class="gpc-offer"><div class="gpc-burst"><div class="gpc-burst-edge"></div><div class="gpc-burst-core"><span class="gpc-burst-pct">50%</span><span class="gpc-burst-off">OFF</span></div></div><div class="gpc-offer-txt"><span class="gpc-offer-k">New customers</span><span class="gpc-offer-big">50% off your first service</span><span class="gpc-offer-sm">Biweekly &amp; monthly plans only. No contract, cancel anytime.</span></div><a class="gpc-offer-btn" href="index.html#get-started">Price →</a></div>';
  }

  function footerHtml() {
    return '' +
      '<footer style="padding:48px clamp(20px,5vw,56px) 48px;max-width:1100px;margin:60px auto 0;font-size:13px;color:#7a746a;border-top:1px solid ' + RULE + ';">' +
      '<div style="display:flex;gap:22px;flex-wrap:wrap;margin-bottom:14px;">' +
      ['index.html|Home', 'residential.html|Residential', 'commercial.html|Commercial', 'careers.html|Careers',
       'vendors.html|Vendors &amp; Subcontractors', 'service-areas.html|Service Areas', 'contact.html|Contact', 'account.html|My Account']
        .map(function (p) { var x = p.split('|'); return '<a href="' + x[0] + '" style="color:' + GOLD_DARK + ';">' + x[1] + '</a>'; })
        .join('') +
      '</div>' +
      // Social and review profiles: one list, kept in social-links.js.
      (window.GPC_SOCIAL ? window.GPC_SOCIAL.sectionHtml() : '') +
      'Gulf ProClean — a veteran-owned, family-operated business serving homes and businesses from Pensacola to Panama City Beach, including 30A.' +
      '<div style="margin-top:10px;">Gulf ProClean is an equal opportunity employer. ' +
      '<a href="careers-process.html" style="color:' + GOLD_DARK + ';">Hiring process &amp; applicant notices →</a></div>' +
      '</footer>';
  }

  // Mounts chrome into <div id="site-nav"> and <div id="site-footer"> if present.
  function mountChrome(active) {
    var n = document.getElementById('site-nav');
    if (n) n.innerHTML = navHtml(active);
    var f = document.getElementById('site-footer');
    if (f) f.innerHTML = footerHtml();
  }

  window.GPC_CHROME = { navHtml: navHtml, footerHtml: footerHtml, mount: mountChrome,
                        NAVY: NAVY, GOLD: GOLD, GOLD_DARK: GOLD_DARK, CREAM: CREAM, RULE: RULE };
})();
