// social-links.js
// ---------------------------------------------------------------------------
// The one list of Gulf ProClean's social and review profiles, plus the
// "Follow Gulf ProClean" block that shows them. Every page footer (site-chrome.js
// for the plain-HTML pages, SiteFooter in gulfproclean-shared.jsx for the React
// pages), the home page and the contact page all render from this list, so a
// changed or new profile only needs editing here.
//
// Rules for this list: business profiles only (never a personal account), full
// https URLs on the platform's own domain, and no street address anywhere.
// ---------------------------------------------------------------------------

(function () {
  var NAVY = '#153238', GOLD_DARK = '#8a6221', CREAM = '#f5f2ec', RULE = '#d8d3c8';

  var PROFILES = [
    { id: 'facebook',  name: 'Facebook',  blurb: 'Updates & offers',     url: 'https://www.facebook.com/profile.php?id=61596687972105', icon: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z' },
    { id: 'instagram', name: 'Instagram', blurb: 'Before & afters',      url: 'https://www.instagram.com/gulfproclean/',                icon: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z' },
    { id: 'tiktok',    name: 'TikTok',    blurb: 'Cleaning tips',        url: 'https://www.tiktok.com/@gulfproclean',                   icon: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z' },
    { id: 'youtube',   name: 'YouTube',   blurb: 'Cleaning videos',      url: 'https://www.youtube.com/@gulfproclean',                  icon: 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z' },
    { id: 'google',    name: 'Google',    blurb: 'Reviews & hours',      url: 'https://g.page/r/CcS69nb8JRiqEBM',                       icon: 'M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z' },
    { id: 'yelp',      name: 'Yelp',      blurb: 'Reviews & photos',     url: 'https://www.yelp.com/biz/gulf-pro-clean-fort-walton-beach', icon: 'M14.36 10.38L13.61 1.82A2.6 2.6 0 0 0 8.43 2.27L9.18 10.84A2.6 2.6 0 0 0 14.36 10.38ZM9 10.73L2.63 10.17A2.2 2.2 0 0 0 2.24 14.55L8.62 15.11A2.2 2.2 0 0 0 9 10.73ZM8.18 13.91L3.8 18.29A2.2 2.2 0 0 0 6.91 21.4L11.29 17.02A2.2 2.2 0 0 0 8.18 13.91ZM11.69 17.07L14.79 22.44A2.2 2.2 0 0 0 18.61 20.24L15.51 14.87A2.2 2.2 0 0 0 11.69 17.07ZM15.66 14.5L21.84 12.84A2.2 2.2 0 0 0 20.7 8.59L14.52 10.25A2.2 2.2 0 0 0 15.66 14.5Z' },
    { id: 'nextdoor',  name: 'Nextdoor',  blurb: 'Neighbor reviews', url: 'https://nextdoor.com/page/gulf-proclean-fort-walton-beach-fl/', icon: 'M12 2.5 1.5 11.2h2.9V21h6v-6.2h3.2V21h6v-9.8h2.9z' }
  ];

  // Each platform's own colors and mark, so visitors recognize it at a glance.
  // bg: badge background. round: circle instead of rounded square.
  // svg(path): the inside of the badge, built only from the constant paths above.
  var IG_GRADIENT = 'radial-gradient(circle at 30% 107%,#fdf497 0%,#fdf497 5%,#fd5949 45%,#d6249f 60%,#285aeb 90%)';
  function glyph(d, fill, size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" focusable="false"><path fill="' + fill + '" d="' + esc(d) + '"/></svg>';
  }
  var BADGES = {
    facebook:  { bg: '#ffffff', round: true, border: false, svg: function (d) { return glyph(d, '#1877F2', 34); } },
    instagram: { bg: IG_GRADIENT, svg: function (d) { return glyph(d, '#ffffff', 19); } },
    tiktok:    { bg: '#000000', svg: function (d) {
      return '<svg width="19" height="19" viewBox="0 0 24 24" focusable="false">' +
        '<path fill="#25F4EE" transform="translate(-0.9 -0.7)" d="' + esc(d) + '"/>' +
        '<path fill="#FE2C55" transform="translate(0.9 0.7)" d="' + esc(d) + '"/>' +
        '<path fill="#ffffff" d="' + esc(d) + '"/></svg>'; } },
    youtube:   { bg: '#ffffff', border: true, svg: function (d) { return glyph(d, '#FF0000', 26); } },
    google:    { bg: '#ffffff', round: true, border: true, svg: function () {
      return '<svg width="20" height="20" viewBox="0 0 48 48" focusable="false">' +
        '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>' +
        '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>' +
        '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>' +
        '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>'; } },
    yelp:      { bg: '#D32323', svg: function (d) { return glyph(d, '#ffffff', 19); } },
    nextdoor:  { bg: '#8ED500', svg: function (d) { return glyph(d, '#ffffff', 20); } }
  };
  function badgeHtml(p) {
    var b = BADGES[p.id] || { bg: NAVY, svg: function (d) { return glyph(d, CREAM, 17); } };
    var style = 'background:' + b.bg + ';border-radius:' + (b.round ? '50%' : '9px') + ';' +
      (b.border ? 'box-shadow:inset 0 0 0 1px #e3ded4;' : '');
    return '<span class="gpc-social-icon" aria-hidden="true" style="' + style + '">' + b.svg(p.icon) + '</span>';
  }

  // Opens Google's "write a review" box for the business profile.
  var GOOGLE_REVIEW_URL = 'https://g.page/r/CcS69nb8JRiqEBM/review';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Only https links on a known host ever get rendered, so a bad edit to the
  // list can't put a javascript: link or a look-alike domain on the site.
  var ALLOWED_HOSTS = /^(www\.)?(facebook\.com|instagram\.com|tiktok\.com|youtube\.com|g\.page|yelp\.com|nextdoor\.com)$/;
  function safeUrl(u) {
    try {
      var p = new URL(u);
      return p.protocol === 'https:' && ALLOWED_HOSTS.test(p.hostname) ? p.href : null;
    } catch (e) { return null; }
  }

  var STYLE_ID = 'gpc-social-style';
  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    var css =
      '.gpc-social{background:#fff;border:1px solid ' + RULE + ';border-radius:10px;padding:22px clamp(16px,3vw,26px);margin:0 0 22px;color:' + NAVY + ';}' +
      '.gpc-social h2{font-family:inherit;font-weight:500;font-size:19px;letter-spacing:-0.01em;margin:0;color:' + NAVY + ';}' +
      '.gpc-social p.gpc-social-sub{margin:6px 0 16px;font-size:13.5px;line-height:1.5;color:#3d4a4d;}' +
      '.gpc-social ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(138px,1fr));gap:10px;}' +
      '.gpc-social a.gpc-social-link{box-sizing:border-box;height:100%;display:flex;align-items:center;gap:10px;min-height:48px;padding:9px 11px;border:1px solid ' + RULE + ';border-radius:8px;background:' + CREAM + ';color:' + NAVY + ';text-decoration:none;transition:border-color .15s,background .15s,transform .15s;}' +
      '.gpc-social a.gpc-social-link:hover{border-color:' + GOLD_DARK + ';background:#fff;transform:translateY(-1px);}' +
      '.gpc-social a.gpc-social-link:focus-visible,.gpc-social a.gpc-social-review:focus-visible{outline:3px solid ' + GOLD_DARK + ';outline-offset:2px;}' +
      '.gpc-social .gpc-social-icon{flex:0 0 34px;width:34px;height:34px;border-radius:9px;background:' + NAVY + ';display:inline-flex;align-items:center;justify-content:center;overflow:hidden;}' +
      '.gpc-social .gpc-social-name{display:block;font-weight:600;font-size:14px;line-height:1.2;}' +
      '.gpc-social .gpc-social-blurb{display:block;font-size:12px;line-height:1.3;color:#7a746a;margin-top:2px;}' +
      '.gpc-social a.gpc-social-review{display:inline-block;margin-top:14px;font-size:13px;font-weight:600;color:' + GOLD_DARK + ';}' +
      '@media (max-width:420px){.gpc-social ul{grid-template-columns:1fr 1fr;}.gpc-social .gpc-social-blurb{display:none;}}' +
      '@media (prefers-reduced-motion:reduce){.gpc-social a.gpc-social-link{transition:none;}.gpc-social a.gpc-social-link:hover{transform:none;}}';
    var el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
  }

  // Returns the block as an HTML string. opts.heading / opts.sub override the text.
  function sectionHtml(opts) {
    opts = opts || {};
    ensureStyles();
    var items = PROFILES.map(function (p) {
      var url = safeUrl(p.url);
      if (!url) return '';
      return '<li><a class="gpc-social-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" ' +
        'data-gpc-social="' + esc(p.id) + '" aria-label="Gulf ProClean on ' + esc(p.name) + ' (opens in a new tab)">' +
        badgeHtml(p) +
        '<span><span class="gpc-social-name">' + esc(p.name) + '</span><span class="gpc-social-blurb">' + esc(p.blurb) + '</span></span>' +
        '</a></li>';
    }).join('');
    var review = safeUrl(GOOGLE_REVIEW_URL);
    return '<section class="gpc-social" aria-labelledby="gpc-social-h">' +
      '<h2 id="gpc-social-h">' + esc(opts.heading || 'Follow Gulf ProClean') + '</h2>' +
      '<p class="gpc-social-sub">' + esc(opts.sub || 'See our latest before-and-afters, cleaning tips and customer reviews.') + '</p>' +
      '<ul>' + items + '</ul>' +
      (review ? '<a class="gpc-social-review" href="' + esc(review) + '" target="_blank" rel="noopener noreferrer" data-gpc-social="google_review">Had a great clean? Leave us a Google review →</a>' : '') +
      '</section>';
  }

  // Counts profile clicks in Google Analytics (already on every page) so we can
  // see which platforms send visitors. Does nothing if analytics isn't loaded.
  function onClick(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[data-gpc-social]') : null;
    if (a && typeof window.gtag === 'function') {
      try { window.gtag('event', 'social_profile_click', { platform: a.getAttribute('data-gpc-social') }); } catch (err) {}
    }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', onClick, true);

  // Fills every <div data-gpc-social-mount></div> on the page.
  function mountAll() {
    var nodes = document.querySelectorAll('[data-gpc-social-mount]');
    for (var i = 0; i < nodes.length; i++) nodes[i].innerHTML = sectionHtml();
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll);
    else mountAll();
  }

  window.GPC_SOCIAL = { profiles: PROFILES, sectionHtml: sectionHtml, mountAll: mountAll };
})();
