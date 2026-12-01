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
      // New customer offer: the big red bar, then the gold plans bar.
      '<style>.gpc-offer-star{position:fixed;right:14px;top:50%;transform:translateY(-50%);z-index:900;}@media (max-width:1400px){.gpc-offer-star{right:8px;transform:translateY(-50%) scale(0.82);transform-origin:right center;}}@media (max-width:720px){.gpc-offer-star{top:auto;bottom:12px;right:auto;left:8px;transform:scale(0.6);transform-origin:bottom left;}.gpc-offer-star>span:nth-child(2){display:none !important;}}@media print{.gpc-offer-star{display:none;}}</style><div role="region" aria-label="New customer offer" class="gpc-offer-star" style="display:flex;flex-direction:column;align-items:center;gap:6px;width:170px;text-align:center;"><span style="position:relative;display:block;width:170px;height:162px;filter:drop-shadow(0 6px 14px rgba(0,0,0,0.22));"><span aria-hidden="true" style="position:absolute;inset:0;background:#b91c1c;clip-path:polygon(50% 0%,61.2% 34.5%,97.6% 34.5%,68.2% 55.9%,79.4% 90.5%,50% 69.1%,20.6% 90.5%,31.8% 55.9%,2.4% 34.5%,38.8% 34.5%);"></span><span style="position:absolute;inset:11px;background:#fde047;clip-path:polygon(50% 0%,61.2% 34.5%,97.6% 34.5%,68.2% 55.9%,79.4% 90.5%,50% 69.1%,20.6% 90.5%,31.8% 55.9%,2.4% 34.5%,38.8% 34.5%);display:flex;flex-direction:column;align-items:center;justify-content:center;padding-top:20px;color:#b91c1c;font-weight:900;line-height:0.95;"><span style="font-size:25px;letter-spacing:-0.03em;">50%</span><span style="font-size:14px;letter-spacing:0.06em;">OFF</span></span></span><span style="background:#fff;border:2px solid #b91c1c;border-radius:10px;padding:7px 10px;box-shadow:0 6px 16px rgba(0,0,0,0.15);display:flex;flex-direction:column;gap:2px;"><span style="color:#b91c1c;font-weight:800;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;">New customers</span><span style="color:#b91c1c;font-weight:800;font-size:15px;line-height:1.15;">your first service</span><span style="color:#153238;font-weight:700;font-size:11.5px;line-height:1.3;">Biweekly &amp; monthly plans only</span></span><a href="index.html#get-started" style="background:#b91c1c;color:#fff;font-weight:800;font-size:15px;padding:9px 22px;border-radius:999px;text-decoration:none;white-space:nowrap;box-shadow:0 6px 16px rgba(185,28,28,0.35);">Price →</a></div>' +
      '<div style="background:linear-gradient(135deg,' + GOLD + ',#d9a94a);color:' + NAVY +
      ';text-align:center;padding:13px 20px;font-weight:700;font-size:14.5px;letter-spacing:0.02em;">✦ No-contract monthly plans. Cancel anytime. ✦</div>';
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
