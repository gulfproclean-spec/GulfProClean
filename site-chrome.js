// site-chrome.js
// ---------------------------------------------------------------------------
// Nav, promo bar and footer for the plain-HTML pages (careers, vendors).
// The React marketing pages get the same chrome from gulfproclean-shared.jsx —
// keep the two in step when links change.
// ---------------------------------------------------------------------------

(function () {
  // The new-customer offer ends Dec 7 2026, 11:59 PM Central (pricing-model.js NEW_CUSTOMER_OFFER.endsAt).
  var OFFER_RUNNING = Date.now() < Date.parse('2026-12-08T06:00:00Z');
  var NAVY = '#153238', GOLD = '#b68235', GOLD_DARK = '#8a6221', CREAM = '#f5f2ec', RULE = '#d8d3c8';

  // The bar under the nav. While the offer runs it is the 50% OFF bar. After
  // that it is a standing free-quote bar on the pages customers read, and
  // nothing on the careers, application, onboarding and vendor pages, whose
  // readers are not shopping for a cleaning. gulfproclean-shared.jsx
  // (PromoBanner), index.html and contact.html carry the same bar: keep the
  // wording in step.
  var STAFF_PAGE = /\/(careers|apply|onboarding|vendors)/.test(location.pathname);
  var PROMO_STYLE = '<style>.gpc-offer{background:#153238;color:#fff;border-bottom:3px solid #d9a94a;}.gpc-offer-in{max-width:1200px;margin:0 auto;padding:10px clamp(20px,5vw,56px);display:flex;align-items:center;gap:16px;}.gpc-burst{position:relative;flex:none;width:66px;height:66px;transform:rotate(-8deg);filter:drop-shadow(0 3px 6px rgba(0,0,0,0.35));}.gpc-burst-edge,.gpc-burst-core{position:absolute;clip-path:polygon(50.0% 0.0%,57.3% 8.6%,67.1% 3.0%,71.0% 13.6%,82.1% 11.7%,82.2% 23.0%,93.3% 25.0%,89.5% 35.6%,99.2% 41.3%,92.0% 50.0%,99.2% 58.7%,89.5% 64.4%,93.3% 75.0%,82.2% 77.0%,82.1% 88.3%,71.0% 86.4%,67.1% 97.0%,57.3% 91.4%,50.0% 100.0%,42.7% 91.4%,32.9% 97.0%,29.0% 86.4%,17.9% 88.3%,17.8% 77.0%,6.7% 75.0%,10.5% 64.4%,0.8% 58.7%,8.0% 50.0%,0.8% 41.3%,10.5% 35.6%,6.7% 25.0%,17.8% 23.0%,17.9% 11.7%,29.0% 13.6%,32.9% 3.0%,42.7% 8.6%);}.gpc-burst-edge{inset:0;background:#fde047;}.gpc-burst-core{inset:3px;background:#b91c1c;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:0.95;}.gpc-burst-pct{color:#fde047;font-weight:900;font-size:19px;letter-spacing:-0.02em;}.gpc-burst-off{color:#fff;font-weight:900;font-size:11px;letter-spacing:0.08em;}.gpc-offer-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;}.gpc-offer-k{font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#e9c46a;}.gpc-offer-main{font-size:16px;font-weight:700;line-height:1.3;}.gpc-offer-sm{font-weight:500;color:rgba(255,255,255,0.78);}.gpc-offer-btn{flex:none;background:#d9a94a;color:#153238;font-weight:800;font-size:14.5px;padding:11px 22px;border-radius:8px;text-decoration:none;white-space:nowrap;transition:background .15s;}.gpc-offer-btn:hover,.gpc-offer-btn:focus-visible{background:#e9c46a;}@media (max-width:720px){.gpc-offer-in{flex-wrap:wrap;gap:8px 12px;padding:10px 16px;}.gpc-burst{width:54px;height:54px;}.gpc-burst-pct{font-size:16px;}.gpc-burst-off{font-size:9.5px;}.gpc-offer-main{font-size:14px;}.gpc-offer-sm{display:block;font-size:12.5px;}.gpc-offer-btn{width:100%;text-align:center;padding:10px 16px;}}</style>';
  var OFFER_BAR = '<div role="region" aria-label="New customer offer" class="gpc-offer"><div class="gpc-offer-in"><div class="gpc-burst"><div class="gpc-burst-edge"></div><div class="gpc-burst-core"><span class="gpc-burst-pct">50%</span><span class="gpc-burst-off">OFF</span></div></div><div class="gpc-offer-txt"><span class="gpc-offer-k">New customer offer · Ends Dec 7</span><span class="gpc-offer-main">Your first service on any biweekly or monthly plan. <span class="gpc-offer-sm">No contract, cancel anytime.</span></span></div><a class="gpc-offer-btn" href="residential-quote.html">Get My Free Quote →</a></div></div>';
  var QUOTE_BAR = '<div role="region" aria-label="Free quote" class="gpc-offer gpc-quote-bar"><div class="gpc-offer-in"><div class="gpc-offer-txt"><span class="gpc-offer-k">Free quote · No account needed</span><span class="gpc-offer-main">Get your exact price online in under a minute. <span class="gpc-offer-sm">No obligation to book.</span></span></div><a class="gpc-offer-btn" href="residential-quote.html">Get My Free Quote →</a></div></div>';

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
      // New customer offer: a slim navy bar with a 50% OFF seal, in the page flow so it never covers text.
      (OFFER_RUNNING ? PROMO_STYLE + OFFER_BAR : (STAFF_PAGE ? '' : PROMO_STYLE + QUOTE_BAR));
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
