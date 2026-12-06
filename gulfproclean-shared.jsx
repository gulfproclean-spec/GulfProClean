// gulfproclean-shared.jsx
// ---------------------------------------------------------------------------
// Components shared by every marketing page. Loaded the same way as
// tweaks-panel.jsx: fetched as text, Babel-transformed, then run through an
// indirect eval. All modules for a page are concatenated into ONE eval, so
// their top-level `const` declarations can see each other.
//
// Anything that differs between the residential and commercial sides lives in
// residential-sections.jsx / commercial-sections.jsx instead — this file must
// stay side-agnostic.
// ---------------------------------------------------------------------------

const CREAM = "#f5f2ec";
const NAVY = "#153238";
const GOLD = "#b68235";
const GOLD_DARK = "#8a6221";
const RULE = "#d8d3c8";

// The section pages each own one section of what used to be a single long
// page. SECTION_PAGES drives the nav, the section index cards on
// residential.html / commercial.html, and the prev/next pager at the foot of
// every section page — so adding a section means editing this one list.
const SECTION_PAGES = {
  residential: [
    { slug: "residential.html",          nav: "Overview",      title: "Residential cleaning",  blurb: "Who we are, what we clean, and how to reach the rest of it." },
    { slug: "residential-tiers.html",    nav: "Service Tiers", title: "Choose how deep we go", blurb: "Essential, Preferred and Premium compared line by line." },
    { slug: "residential-plans.html",    nav: "Plans",         title: "One-time or on repeat", blurb: "A single visit, or standing coverage billed monthly. Monthly plans have no contract." },
    { slug: "residential-addons.html",   nav: "Add-Ons",       title: "Add-on services",       blurb: "Ovens, windows, baseboards, carpets — added to any visit." },
    { slug: "residential-quote.html",    nav: "Pricing",       title: "Pricing & plans",  blurb: "General pricing and plans for everyone — create a free account for your exact price." },
    { slug: "residential-home-os.html",  nav: "Home Care",     title: "Home Operating System", blurb: "What we watch between visits, and how cleaning becomes home care." },
  ],
  commercial: [
    { slug: "commercial.html",        nav: "Overview",      title: "Commercial cleaning",   blurb: "Who we are, what we clean, and how to reach the rest of it." },
    { slug: "commercial-tiers.html",  nav: "Service Tiers", title: "Choose how deep we go", blurb: "Essential, Preferred and Premium compared line by line." },
    { slug: "commercial-plans.html",  nav: "Plans",         title: "One-time or on repeat", blurb: "A single service, or a standing schedule billed monthly." },
    { slug: "commercial-addons.html", nav: "Add-Ons",       title: "Add-on services",       blurb: "Post-construction, pressure washing, carpet extraction and more." },
    { slug: "commercial-quote.html",  nav: "Pricing",    title: "Pricing & plans", blurb: "General pricing and plans for everyone — create a free account for your exact price." },
  ],
};

function Nav({ navy = NAVY, gold = GOLD, side = "residential", active = "" }) {
  const other = side === "residential" ? ["Commercial →", "commercial.html"] : ["Residential →", "residential.html"];
  const pages = SECTION_PAGES[side];
  const overview = pages[0];
  // Everything past the side's own overview page (tiers, plans, add-ons,
  // pricing, home care) is grouped under one "Explore" dropdown instead of
  // sitting flat in the bar — the flat list was 12 links wide and wrapped
  // onto multiple rows on smaller screens.
  const exploreLinks = pages.slice(1).map(s => [s.nav, s.slug]);
  const isExploreActive = exploreLinks.some(([, href]) => href === active);
  const [exploreOpen, setExploreOpen] = React.useState(false);
  const exploreRef = React.useRef(null);
  React.useEffect(() => {
    if (!exploreOpen) return;
    const onDocClick = (e) => { if (exploreRef.current && !exploreRef.current.contains(e.target)) setExploreOpen(false); };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [exploreOpen]);
  const before = [["Home", "index.html"], [overview.nav, overview.slug]];
  const after = [["Careers", "careers.html"], ["Vendors", "vendors.html"], ["Contact Us", "contact.html"], ["My Account", "account.html"], other];
  const navLink = ([label, href]) => {
    const isActive = href === active;
    return (
      <a key={label + href} href={href} style={{ color: "inherit", opacity: isActive ? 1 : 0.92, fontWeight: isActive ? 600 : 400, borderBottom: isActive ? `2px solid ${gold}` : "2px solid transparent", paddingBottom: 2 }}>{label}</a>
    );
  };
  return (
    <nav style={{ position: "sticky", top: 0, zIndex: 50, display: "flex", alignItems: "center", gap: 22, padding: "18px clamp(20px,5vw,56px)", color: navy, fontSize: 14, background: CREAM, borderBottom: "1px solid #e3ded2", flexWrap: "wrap", rowGap: 8 }}>
      <a href="index.html" style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, fontSize: 15, letterSpacing: "0.06em", marginRight: "auto", color: navy }}>
        <svg width="20" height="20" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0 }}>
          <circle cx="14" cy="14" r="12.5" stroke={gold} strokeWidth="1.3" />
          <circle cx="14" cy="7.4" r="1.7" stroke={gold} strokeWidth="1.4" />
          <path d="M14 9.1V20.5" stroke={gold} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M9.4 11.6h9.2" stroke={gold} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M6.8 15.2c0 3.9 3.2 6.5 7.2 6.5s7.2-2.6 7.2-6.5" stroke={gold} strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        GULF PROCLEAN
      </a>
      {before.map(navLink)}
      <div ref={exploreRef} style={{ position: "relative" }}>
        <button type="button" onClick={() => setExploreOpen(o => !o)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit", color: "inherit", display: "flex", alignItems: "center", gap: 5, opacity: isExploreActive ? 1 : 0.92, fontWeight: isExploreActive ? 600 : 400, borderBottom: isExploreActive ? `2px solid ${gold}` : "2px solid transparent", paddingBottom: 2 }}>
          Explore <span style={{ fontSize: 9, marginTop: 1 }}>{exploreOpen ? "▲" : "▼"}</span>
        </button>
        {exploreOpen && (
          <div style={{ position: "absolute", top: "calc(100% + 12px)", left: 0, background: "#fff", border: "1px solid #e3ded2", borderRadius: 6, boxShadow: "0 10px 28px rgba(20,30,32,0.14)", minWidth: 200, zIndex: 60, padding: 6 }}>
            {exploreLinks.map(([label, href]) => {
              const isActive = href === active;
              return (
                <a key={href} href={href} onClick={() => setExploreOpen(false)} style={{ display: "block", padding: "9px 12px", borderRadius: 4, fontSize: 13.5, color: navy, fontWeight: isActive ? 600 : 400, background: isActive ? CREAM : "transparent" }}>{label}</a>
              );
            })}
          </div>
        )}
      </div>
      {after.map(navLink)}
    </nav>
  );
}

function Hero({ navy = NAVY, gold = GOLD, heroPhoto = true, hero, image = "assets/residential-hero.jpg", imageAlt = "", quoteHref = "residential-quote.html", tiersHref = "residential-tiers.html" }) {
  const headline = (
    <h1 style={{ fontFamily: "'Libre Franklin', sans-serif", fontWeight: 300, fontSize: "clamp(40px, 6vw, 74px)", lineHeight: 1.08, letterSpacing: "-0.01em", margin: 0, color: heroPhoto ? "#fff" : navy, maxWidth: 780 }}>
      {hero.headline}
    </h1>
  );
  const subhead = (
    <p style={{ display: "block", color: heroPhoto ? "#fff" : navy, fontWeight: 500, fontSize: 17, lineHeight: 1.5, marginTop: 28, maxWidth: 620, textShadow: heroPhoto ? "0 1px 3px rgba(0,0,0,0.35)" : "none" }}>
      {hero.subhead}
    </p>
  );
  const bookNow = (
    <a href={quoteHref} style={{ display: "inline-block", border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 15, fontWeight: 600, padding: "14px 30px", borderRadius: 3, marginTop: 28, background: gold, color: navy }}>{hero.ctaLabel}</a>
  );
  const ctaRow = (
    <div style={{ display: "flex", alignItems: "center", gap: 22, marginTop: 22, flexWrap: "wrap" }}>
      <a href={quoteHref} style={{ background: gold, color: navy, fontWeight: 600, fontSize: 16, padding: "14px 24px", borderRadius: 3, display: "inline-flex", alignItems: "center", gap: 8 }}>See pricing →</a>
      <a href={tiersHref} style={{ color: heroPhoto ? "#fff" : navy, fontWeight: 500, fontSize: 16, textDecoration: "underline" }}>Explore service tiers</a>
    </div>
  );
  if (!heroPhoto) {
    return (
      <header style={{ background: CREAM, padding: "0 clamp(20px,5vw,56px) 64px" }}>
        <div style={{ paddingTop: 48 }}>{headline}{subhead}<div>{bookNow}</div>{ctaRow}</div>
      </header>
    );
  }
  return (
    <header style={{ position: "relative", minHeight: "min(960px, 100vh)", overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <img src={image} alt={imageAlt} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(20,30,32,0.55) 0%, rgba(20,30,32,0.15) 40%, rgba(20,30,32,0.6) 100%)" }} />
      <div style={{ position: "relative", zIndex: 5, flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "40px clamp(20px,5vw,56px) 56px" }}>
        {headline}{subhead}<div>{bookNow}</div>{ctaRow}
      </div>
    </header>
  );
}

// -- Analytics events ------------------------------------------------------
// One named event to Google Analytics per step a visitor completes, so the
// owner can see which pages and channels lead to quotes and bookings:
//   quote_requested    Get My Free Quote sent              (AuthGate, here)
//   quote_price_shown  the calculator showed a full price  (both calculators)
//   booking_started    Book pressed with a complete quote  (both calculators)
//   payment_started    sent to Stripe Checkout             (book.html)
//   booking_paid       payment verified on return          (book.html)
//   contact_sent       contact form sent                   (contact.html)
// Parameters are limited to the side of the site, the checklist and the kind
// of booking. Never a name, email, phone, address, price or anything typed
// into a free-text box. A missing or blocked gtag is ignored: tracking must
// never stop a quote or a booking.
function gpcTrack(name, params) {
  try { if (typeof window !== "undefined" && typeof window.gtag === "function") window.gtag("event", name, params || {}); } catch (e) {}
}
// Sends an event the first time `ready` becomes true on this page view.
function useTrackOnce(name, ready, params) {
  const sent = React.useRef(false);
  React.useEffect(() => {
    if (ready && !sent.current) { sent.current = true; gpcTrack(name, params); }
  }, [ready]);
}

function Kicker({ children, gold }) {
  return <span style={{ display: "block", fontSize: 13, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: gold, marginBottom: 14 }}>{children}</span>;
}

// Gates a page's exact-price calculator behind a short quote form. General
// pricing (the Plans breakdown) is shown to every visitor; the calculator
// itself (children) renders once the visitor sends Get My Free Quote (name,
// phone, email, address, service; saved by /api/quote-requests, no password)
// or is already logged in (GET /api/auth/me). Neither navigates away: the
// calculator appears in place. An account is made only on book.html, when
// they go ahead and book.
// Saved in the browser after a visitor asks for a quote, so the quote page
// opens straight to their price next time. Not a login: it holds only their
// name, phone, email, address and side, and grants nothing on the server.
const QUOTE_LEAD_KEY = "gpc_quote_lead_v1";
const QUOTE_SERVICE_OPTIONS = {
  residential: ["Standard cleaning", "Deep cleaning", "Move-in / move-out", "Vacation rental turnover", "Not sure yet"],
  commercial: ["Office", "Retail", "Medical office", "Restaurant", "Other / not sure"],
};
function readQuoteLead() {
  try { const v = JSON.parse(localStorage.getItem(QUOTE_LEAD_KEY) || "null"); return v && v.email ? v : null; } catch (e) { return null; }
}
// Fills the calculator's name and phone from the quote form, so nobody
// types them twice. Plain strings only; the fields stay editable.
function quoteLeadField(key) {
  const lead = readQuoteLead();
  const v = lead && lead[key];
  return typeof v === "string" ? v.slice(0, 120) : "";
}

// Required-field check for the quick quote. Returns { field: message } for
// every field that is empty or not usable; an empty object means it can go.
// The server (functions/_lib/quote-request.js) checks the same things again.
const QUOTE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function quoteFormErrors(form, mode, password) {
  const e = {};
  const req = "This field is required.";
  const email = (form.email || "").trim();
  if (!email) e.email = req;
  else if (!QUOTE_EMAIL_RE.test(email)) e.email = "Please enter a valid email address.";
  if (mode === "login") {
    if (!password) e.password = req;
    return e;
  }
  if (!(form.side === "residential" || form.side === "commercial")) e.side = "Please choose Residential or Commercial.";
  if (!(form.name || "").trim()) e.name = req;
  const phone = (form.phone || "").trim();
  const digits = phone.replace(/\D/g, "");
  if (!phone) e.phone = req;
  else if (digits.length < 10 || digits.length > 15 || !/^[0-9+().\-\s]+$/.test(phone)) e.phone = "Please enter a valid phone number.";
  const address = (form.address || "").trim();
  if (!address) e.address = req;
  else if (address.length < 5) e.address = "Please enter the full property address.";
  return e;
}

// Wraps every marketing page. If anything throws while the page is drawn,
// the visitor sees a short message with a Refresh button instead of a blank
// screen.
class PageErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { try { console.error("page crashed:", error); } catch (e) {} }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#f5f2ec" }}>
        <div style={{ maxWidth: 440, textAlign: "center", color: NAVY, fontFamily: "inherit" }}>
          <div style={{ fontWeight: 700, letterSpacing: ".14em", fontSize: 15, marginBottom: 14 }}>GULF PROCLEAN</div>
          <p style={{ fontSize: 16, lineHeight: 1.6, margin: "0 0 18px" }}>Something went wrong loading this page. Please refresh to try again.</p>
          <button type="button" onClick={() => { try { window.location.reload(); } catch (e) {} }}
            style={{ background: GOLD, color: NAVY, fontWeight: 700, border: "none", borderRadius: 4, padding: "12px 22px", fontSize: 15, cursor: "pointer", fontFamily: "inherit" }}>Refresh</button>
          <p style={{ fontSize: 13.5, color: "#5a6466", marginTop: 16 }}>Still not working? <a href="contact.html" style={{ color: "#8a6221" }}>Contact us</a>.</p>
        </div>
      </div>
    );
  }
}

function AuthGate({ side, children }) {
  const navy = NAVY, gold = GOLD;
  const quoteSide = side === "commercial" ? "commercial" : "residential";
  const [status, setStatus] = React.useState("checking"); // checking | gated | authed
  const [mode, setMode] = React.useState("quote"); // quote | login
  const [booking, setBooking] = React.useState("Subscription");
  // A quote for a home doesn't open the business calculator (or the other
  // way round), so each side's request reaches the admin. The form is
  // filled from the earlier one, so it's one tap.
  const leadForSide = () => { const l = readQuoteLead(); return l && l.side === quoteSide ? l : null; };
  const [form, setForm] = React.useState(() => {
    const l = readQuoteLead();
    const str = (v) => (typeof v === "string" ? v : "");
    return l ? { side: quoteSide, name: str(l.firstName) + (str(l.lastName) ? " " + str(l.lastName) : ""), phone: str(l.phone), email: str(l.email), address: str(l.address), service: "" }
      : { side: quoteSide, name: "", phone: "", email: "", address: "", service: "" };
  });
  const [password, setPassword] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  // Field messages show once they press the button, then update as they type.
  const [showErrors, setShowErrors] = React.useState(false);

  React.useEffect(() => {
    // A slow sign-in check must never hold the page on "Loading…": after 5
    // seconds the form (or the calculator, for a saved quote) shows anyway.
    let done = false;
    const finish = (loggedIn) => { if (done) return; done = true; setStatus(loggedIn || leadForSide() ? "authed" : "gated"); };
    const timer = setTimeout(() => finish(false), 5000);
    fetch('/api/auth/me')
      .then(r => r.json())
      .then(data => finish(!!(data && data.loggedIn)))
      .catch(() => finish(false))
      .finally(() => clearTimeout(timer));
    return () => { done = true; clearTimeout(timer); };
  }, []);

  if (status === "checking") {
    return <div style={{ padding: "120px 24px", textAlign: "center", color: "#7a746a", fontSize: 14 }}>Loading…</div>;
  }
  if (status === "authed") {
    return children;
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setFormSide = (s) => setForm(f => (f.side === s ? f : { ...f, side: s }));
  const isQuote = mode !== "login";
  const errors = quoteFormErrors(form, isQuote ? "quote" : "login", password);
  const errorCount = Object.keys(errors).length;
  const fieldErr = (k) => (showErrors ? errors[k] : "");
  const FIELD_ORDER = ["side", "name", "phone", "email", "address", "password"];
  const submit = async () => {
    setErr("");
    if (errorCount) {
      setShowErrors(true);
      const first = FIELD_ORDER.find(k => errors[k]);
      const el = first && document.getElementById("gq-" + first);
      if (el) { try { el.focus({ preventScroll: true }); el.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {} }
      return;
    }
    setBusy(true);
    const chosenSide = form.side === "commercial" ? "commercial" : "residential";
    try {
      if (mode === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: form.email.trim(), password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Something went wrong");
      } else {
        const res = await fetch("/api/quote-requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: form.name, phone: form.phone, email: form.email, address: form.address, service: form.service, side: chosenSide, page: location.pathname, hp_field: (document.getElementById("gq-hp") || {}).value || "" }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Something went wrong");
        gpcTrack("quote_requested", { side: chosenSide });
        try {
          const parts = form.name.trim().split(/\s+/);
          localStorage.setItem(QUOTE_LEAD_KEY, JSON.stringify({
            name: parts[0], firstName: parts[0], lastName: parts.slice(1).join(" "), phone: form.phone.trim(),
            email: form.email.trim(), address: form.address.trim(), side: chosenSide, service: form.service, at: Date.now(),
          }));
        } catch (e) {}
        // They picked the other kind of property: open that calculator.
        if (chosenSide !== quoteSide) {
          window.location.href = chosenSide === "commercial" ? "commercial-quote.html" : "residential-quote.html";
          return;
        }
      }
      setStatus("authed");
      try { window.scrollTo({ top: 0 }); } catch (e) {}
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  const errColor = "#b3261e";
  const selStyle = { width: "100%", minHeight: 40, padding: "8px 12px", fontSize: 14, border: "1px solid #d8d3c8", borderRadius: 4, fontFamily: "inherit", marginBottom: 16, boxSizing: "border-box", background: "#fff" };
  const fieldStyle = (k) => (fieldErr(k) ? { ...selStyle, border: `1.5px solid ${errColor}`, marginBottom: 4 } : selStyle);
  const FieldMsg = ({ k }) => (fieldErr(k) ? <p id={"gq-" + k + "-err"} style={{ color: errColor, fontSize: 12.5, margin: "0 0 14px" }}>{fieldErr(k)}</p> : null);
  const aria = (k) => (fieldErr(k) ? { "aria-invalid": true, "aria-describedby": "gq-" + k + "-err" } : { "aria-required": true });
  const labelStyle = { display: "block", fontSize: 13, color: "#7a746a", marginBottom: 6 };
  const tabStyle = (active) => ({ flex: 1, padding: 10, textAlign: "center", border: `1px solid ${active ? navy : "#d8d3c8"}`, cursor: "pointer", fontSize: 13.5, fontWeight: 500, background: active ? navy : "#fff", color: active ? "#fff" : navy });
  const sideBtn = (active) => ({ flex: 1, padding: "12px 10px", textAlign: "center", borderRadius: 6, cursor: "pointer", fontSize: 14.5, fontWeight: 600, fontFamily: "inherit",
    border: `2px solid ${active ? gold : fieldErr("side") ? errColor : "#d8d3c8"}`, background: active ? "#fbf4e4" : "#fff", color: navy });
  const offerOn = typeof gpcOfferRunning === "function" ? gpcOfferRunning() : false;

  return (
    <div>
      <section id="quick-quote" style={{ padding: "48px clamp(20px,5vw,56px) 48px", maxWidth: 560, margin: "0 auto", scrollMarginTop: 90 }}>
        <Kicker gold="#8a6221">Free quick quote</Kicker>
        <h1 style={{ fontFamily: "inherit", fontWeight: 300, fontSize: 30, color: navy, margin: "0 0 8px" }}>Get your exact price</h1>
        <p style={{ fontSize: 14.5, color: "#3d4a4d", margin: "0 0 18px" }}>
          {isQuote ? "Fill in the short form and see your exact price right away. No password and no obligation to book." : "Log in to see your price and your bookings."}
        </p>
        {isQuote && offerOn && (
          <p style={{ fontSize: 14, fontWeight: 700, color: "#9a3b2e", background: "#fdf1ec", border: "1px solid #f1cbbd", borderRadius: 6, padding: "10px 14px", margin: "0 0 18px" }}>
            ⭐ New customers: 50% off your first visit on a biweekly or monthly plan, booked by Dec 7. Your quote shows it.
          </p>
        )}
        <div style={{ background: "#fff", border: "1px solid #d8d3c8", borderRadius: 8, padding: 28 }}>
          <div style={{ display: "flex", gap: 4, marginBottom: 20 }}>
            <div role="button" tabIndex={0} onClick={() => { setMode("quote"); setErr(""); setShowErrors(false); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMode("quote"); setErr(""); setShowErrors(false); } }} style={tabStyle(isQuote)}>Get My Free Quote</div>
            <div role="button" tabIndex={0} onClick={() => { setMode("login"); setErr(""); setShowErrors(false); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMode("login"); setErr(""); setShowErrors(false); } }} style={tabStyle(!isQuote)}>I have an account</div>
          </div>
          <form noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) submit(); }}>
            {/* Spam-bot trap: hidden from people, see functions/_lib/bot-guard.js */}
            <div aria-hidden="true" style={{ position: "absolute", left: -10000, top: "auto", width: 1, height: 1, overflow: "hidden" }}>
              <label>Leave this empty<input type="text" id="gq-hp" name="hp_field" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
            </div>
            {isQuote && <>
              <span style={labelStyle} id="gq-side-label">Type of property</span>
              <div id="gq-side" role="radiogroup" aria-labelledby="gq-side-label" tabIndex={-1} style={{ display: "flex", gap: 8, marginBottom: fieldErr("side") ? 4 : 16 }}>
                {[["residential", "Residential", "Home, condo or vacation rental"], ["commercial", "Commercial", "Office, store, clinic or restaurant"]].map(([v, label, sub]) => (
                  <button key={v} type="button" role="radio" aria-checked={form.side === v} onClick={() => setFormSide(v)} style={sideBtn(form.side === v)}>
                    {label}<span style={{ display: "block", fontSize: 11.5, fontWeight: 400, color: "#7a746a", marginTop: 2 }}>{sub}</span>
                  </button>
                ))}
              </div>
              <FieldMsg k="side" />
              <label style={labelStyle} htmlFor="gq-name">Name</label>
              <input id="gq-name" autoComplete="name" maxLength={120} value={form.name} onChange={set("name")} style={fieldStyle("name")} {...aria("name")} />
              <FieldMsg k="name" />
              <label style={labelStyle} htmlFor="gq-phone">Phone</label>
              <input id="gq-phone" type="tel" autoComplete="tel" maxLength={40} value={form.phone} onChange={set("phone")} placeholder="(850) 555-0123" style={fieldStyle("phone")} {...aria("phone")} />
              <FieldMsg k="phone" />
            </>}
            <label style={labelStyle} htmlFor="gq-email">Email</label>
            <input id="gq-email" type="email" autoComplete="email" maxLength={254} value={form.email} onChange={set("email")} placeholder="you@example.com" style={fieldStyle("email")} {...aria("email")} />
            <FieldMsg k="email" />
            {isQuote ? <>
              <label style={labelStyle} htmlFor="gq-address">{form.side === "commercial" ? "Business address" : "Property address"}</label>
              <input id="gq-address" autoComplete="street-address" maxLength={300} value={form.address} onChange={set("address")} placeholder="Street, city" style={fieldStyle("address")} {...aria("address")} />
              <FieldMsg k="address" />
            </> : <>
              <label style={labelStyle} htmlFor="gq-password">Password</label>
              <input id="gq-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" style={fieldStyle("password")} {...aria("password")} />
              <FieldMsg k="password" />
            </>}
            {showErrors && errorCount > 0 && (
              <p role="alert" style={{ color: errColor, fontSize: 13.5, fontWeight: 600, margin: "0 0 14px" }}>
                {isQuote ? "All fields are required. Please fill in the fields marked in red." : "Please fill in the fields marked in red."}
              </p>
            )}
            {err && <p role="alert" style={{ color: errColor, fontSize: 13, marginBottom: 14 }}>{err}</p>}
            <button type="submit" disabled={busy} style={{ width: "100%", background: gold, color: navy, fontWeight: 700, border: "none", borderRadius: 4, padding: "13px 20px", cursor: busy ? "not-allowed" : "pointer", fontSize: 15, fontFamily: "inherit", opacity: busy ? 0.6 : 1 }}>
              {busy ? "Please wait…" : (isQuote ? "Get My Free Quote →" : "Log in")}
            </button>
          </form>
          <p style={{ fontSize: 12, color: "#7a746a", marginTop: 14 }}>
            {isQuote ? "No commitment. You'll see your exact price and can walk away before booking or paying anything. You'll only create an account if you decide to book." : "Trouble logging in? Send us a message from the Contact page."}
          </p>
        </div>
      </section>
      <section style={{ padding: "8px clamp(20px,5vw,56px) 0", maxWidth: 1200, margin: "0 auto" }}>
        <Kicker gold="#8a6221">Pricing</Kicker>
        <h2 style={{ fontFamily: "inherit", fontWeight: 300, fontSize: 28, color: navy, margin: 0, maxWidth: 640 }}>General pricing &amp; plans</h2>
      </section>
      <Plans navy={navy} gold={gold} booking={booking} setBooking={setBooking} pricing={null} showCards={false} />
    </div>
  );
}

// "Type of property" switch at the top of both calculators. The current
// side is highlighted; the other opens that side's quote page.
function QuoteSideSwitch({ current }) {
  const opts = [["residential", "Residential", "Home, condo or vacation rental", "residential-quote.html"],
                ["commercial", "Commercial", "Office, store, clinic or restaurant", "commercial-quote.html"]];
  return (
    <div style={{ marginBottom: 18 }}>
      <span style={{ display: "block", fontSize: 12.5, color: "#7a746a", marginBottom: 6 }}>Type of property</span>
      <div role="radiogroup" aria-label="Type of property" style={{ display: "flex", gap: 8, maxWidth: 520 }}>
        {opts.map(([v, label, sub, href]) => {
          const active = v === current;
          const st = { flex: 1, padding: "10px 12px", borderRadius: 6, textAlign: "center", fontSize: 14, fontWeight: 600, color: NAVY, textDecoration: "none",
            border: `2px solid ${active ? GOLD : "#d8d3c8"}`, background: active ? "#fbf4e4" : "#fff", cursor: active ? "default" : "pointer" };
          const inner = <>{label}<span style={{ display: "block", fontSize: 11.5, fontWeight: 400, color: "#7a746a", marginTop: 2 }}>{sub}</span></>;
          return active
            ? <div key={v} role="radio" aria-checked="true" style={st}>{inner}</div>
            : <a key={v} role="radio" aria-checked="false" href={href} style={st}>{inner}</a>;
        })}
      </div>
    </div>
  );
}

// Required-field marks for the calculators: a red border and a message under
// a field left empty after they press Book It.
const REQ_RED = "#b3261e";
function reqStyle(base, missing) {
  return missing ? { ...base, border: `1.5px solid ${REQ_RED}`, boxShadow: `0 0 0 2px ${REQ_RED}22` } : base;
}
function ReqMsg({ show }) {
  return show ? <span role="alert" style={{ display: "block", color: REQ_RED, fontSize: 12, fontWeight: 600, marginTop: 4 }}>This field is required.</span> : null;
}
// Scrolls to the first field marked missing (data-req-missing).
function scrollToFirstMissing() {
  setTimeout(() => {
    const el = document.querySelector('[data-req-missing="true"]');
    if (!el) return;
    try { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus({ preventScroll: true }); } catch (e) {}
  }, 30);
}

function Services({ navy, items }) {
  return (
    <section id="services" style={{ padding: "56px clamp(20px,5vw,56px)", maxWidth: 1200, margin: "0 auto" }}>
      <Kicker gold="#8a6221">What we clean</Kicker>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 40, marginTop: 8 }}>
        {items.map(({ title, body }) => (
          <div key={title} style={{ borderTop: `2px solid ${navy}`, paddingTop: 18 }}>
            <h3 style={{ fontFamily: "inherit", fontWeight: 500, fontSize: 22, color: navy, margin: 0 }}>{title}</h3>
            <p style={{ fontSize: 15.5, lineHeight: 1.65, color: "#3d4a4d", marginTop: 12 }}>{body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

// Representative small and large properties for each side, used only to
// compute honest ballpark price RANGES for prospects who have not run the
// full calculator yet — visible with no login and no account. Priced through
// the same GPC_PRICING engine as the calculator (see pricing-model.js), so a
// range shown here can never state a number the calculator wouldn't also
// produce for some real property. These are one-time, per-visit prices;
// recurring plans discount further off them (see the Plans/Calculator
// sections).
const PRICING_RANGE_PROPERTIES = {
  residential: {
    small: { bedrooms: 1, fullBaths: 1, halfBaths: 0, kitchens: 1, livingAreas: 1, sqft: 700 },
    large: { bedrooms: 5, fullBaths: 3, halfBaths: 1, kitchens: 1, livingAreas: 2, sqft: 3500 },
  },
  commercial: {
    small: { sqft: 1500, restrooms: 2, breakRooms: 1, offices: 4, entrances: 1 },
    large: { sqft: 5000, restrooms: 6, breakRooms: 2, offices: 15, entrances: 3 },
  },
};
const PRICING_RANGE_TIERS = ["Essential", "Preferred", "Premium"];

// compact=true renders a slim banner (used on the overview pages, right under
// the hero, so a first-time visitor sees a price idea before clicking
// anything). compact=false renders a row of cards (used inside ServiceTiers,
// which already has its own heading/intro above it).
function PricingRanges({ navy, gold, side, quoteHref, compact = false }) {
  const props = PRICING_RANGE_PROPERTIES[side];
  if (!window.GPC_PRICING || !props) return null;
  const ranges = PRICING_RANGE_TIERS.map(tier => {
    const a = GPC_PRICING.quote(side, props.small, tier).price;
    const b = GPC_PRICING.quote(side, props.large, tier).price;
    return { tier, lo: Math.min(a, b), hi: Math.max(a, b) };
  });
  const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");

  if (compact) {
    return (
      <section style={{ padding: "0 clamp(20px,5vw,56px)", maxWidth: 1200, margin: "40px auto 0" }}>
        <div style={{ border: "1px solid #e3ded2", borderRadius: 8, background: "#fff", padding: "26px 28px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 24, justifyContent: "space-between" }}>
          <div style={{ flex: "1 1 260px" }}>
            <Kicker gold="#8a6221">Ballpark pricing</Kicker>
            <p style={{ fontSize: 14.5, color: "#3d4a4d", margin: 0, maxWidth: "48ch" }}>General ranges for a typical property, so you can get an idea before you're ready to talk details — no account needed.</p>
          </div>
          <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
            {ranges.map(r => (
              <div key={r.tier}>
                <p style={{ fontSize: 12.5, color: "#7a746a", margin: 0 }}>{r.tier}</p>
                <p style={{ fontSize: 17, fontWeight: 600, color: "#8a6221", margin: "2px 0 0" }}>{fmt(r.lo)}–{fmt(r.hi)}<span style={{ fontSize: 11.5, fontWeight: 400, color: "#7a746a" }}> / visit</span></p>
              </div>
            ))}
          </div>
          {quoteHref && (
            <a href={quoteHref} style={{ flex: "none", border: `1px solid ${navy}`, color: navy, fontWeight: 600, fontSize: 13.5, padding: "10px 18px", borderRadius: 3 }}>Get your exact price</a>
          )}
        </div>
      </section>
    );
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 20, margin: "24px 0 8px" }}>
      {ranges.map(r => (
        <div key={r.tier} style={{ border: "1px solid #e3ded2", borderRadius: 8, padding: "18px 20px", background: "#fff" }}>
          <p style={{ fontSize: 13, color: "#7a746a", margin: 0 }}>{r.tier}</p>
          <p style={{ fontSize: 22, fontWeight: 600, color: "#8a6221", margin: "4px 0 0" }}>{fmt(r.lo)}–{fmt(r.hi)}</p>
          <p style={{ fontSize: 12, color: "#7a746a", margin: "2px 0 0" }}>per visit, one-time price</p>
        </div>
      ))}
    </div>
  );
}

function PlanList({ items, gold }) {
  return (
    <ul style={{ listStyle: "none", margin: "14px 0 0", padding: 0, fontSize: 14, color: "#3d4a4d" }}>
      {items.map(i => (<li key={i} style={{ padding: "4px 0", display: "flex", gap: 8 }}><span style={{ color: gold }}>—</span>{i}</li>))}
    </ul>
  );
}

// What each tier includes, and what each step up adds on top of the tier
// below it. groups is [[tierName, [items added at that tier]], ...] in order.
function TierBuildUp({ navy, gold, groups }) {
  let total = 0;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 24, marginTop: 32 }}>
      {groups.map(([name, items], i) => {
        total += items.length;
        const lead = i === 0 ? "Includes:" : `Everything in ${groups[i - 1][0]}, plus:`;
        const count = i === 0 ? `${items.length} tasks` : `${items.length} added · ${total} tasks in all`;
        return (
          <div key={name} style={{ border: `1px solid ${i === groups.length - 1 ? gold : RULE}`, borderRadius: 6, padding: "24px 24px 20px", background: "#fff" }}>
            <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: GOLD_DARK, margin: 0 }}>{i === 0 ? "Base tier" : `Step up ${i}`}</p>
            <h3 style={{ fontFamily: "inherit", fontWeight: 500, fontSize: 21, color: navy, margin: "6px 0 0" }}>{name}</h3>
            <p style={{ fontSize: 12.5, color: "#7a746a", margin: "4px 0 0" }}>{count}</p>
            <p style={{ fontSize: 14, fontWeight: 600, color: navy, margin: "16px 0 0" }}>{lead}</p>
            <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0, fontSize: 14, color: "#3d4a4d" }}>
              {items.map(item => (
                <li key={item} style={{ padding: "4px 0", display: "flex", gap: 8 }}><span style={{ color: gold, fontWeight: 700 }}>{i === 0 ? "✓" : "+"}</span>{item}</li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

// One line on a plan card saying which cleaning checklist that plan gets.
function TierScopeLine({ gold, groups, tier, href }) {
  const i = groups.findIndex(([name]) => name === tier || name.startsWith(tier + " "));
  if (i < 0) return null;
  const text = i === 0
    ? `${groups[0][0]} checklist: ${groups[0][1].length} tasks`
    : `Everything in ${groups[i - 1][0]}, plus ${groups[i][1].length} more tasks`;
  return (
    <p style={{ fontSize: 13.5, color: "#3d4a4d", margin: "14px 0 0" }}>
      {text} · <a href={href} onClick={e => e.stopPropagation()} style={{ color: GOLD_DARK }}>See what's included</a>
    </p>
  );
}

// A client testimonial band. It renders only for a real quote: no text, or a
// caption still marked as a placeholder, shows nothing. A made-up testimonial
// must never reach a public page, whether it comes from the default copy or
// from the site_content table.
function isRealQuote(text, caption) {
  return !!(text && String(text).trim()) && !/placeholder|swap for a real/i.test(String(caption || ""));
}
function Quote({ navy, text, caption }) {
  if (!isRealQuote(text, caption)) return null;
  return (
    <section style={{ background: navy, color: "#fff", padding: "56px clamp(20px,5vw,56px)" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <blockquote style={{ fontFamily: "inherit", fontWeight: 300, fontStyle: "italic", fontSize: "clamp(24px,2.6vw,34px)", lineHeight: 1.4, maxWidth: "34ch", margin: 0 }}>
          "{text}"
        </blockquote>
        <figcaption style={{ fontSize: 14.5, opacity: 0.75, marginTop: 24 }}>{caption}</figcaption>
      </div>
    </section>
  );
}

function Reveal({ children, delay = 0, order }) {
  const ref = React.useRef(null);
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); obs.disconnect(); }
    }, { threshold: 0.15 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ opacity: visible ? 1 : 0, transform: visible ? "translateY(0)" : "translateY(18px)", transition: `opacity 0.6s ease ${delay}s, transform 0.6s ease ${delay}s`, order, display: "flex", flexDirection: "column", height: "100%" }}>
      {children}
    </div>
  );
}

// -- Default page copy ------------------------------------------------------
// Fallbacks for useSiteContent — what renders before (or instead of) the copy
// stored in the site_content table and edited from admin.html.

const DEFAULT_CONTENT_RESIDENTIAL = {
  hero: {
    headline: "Spotless, on your terms. Every home, every time.",
    subhead: "Gulf ProClean cleans houses, condos and vacation rentals from Pensacola to Panama City Beach — recurring or on-demand, booked to fit how you actually use the property.",
    ctaLabel: "Book Now"
  },
  services: [
    { title: "Standard & deep cleans", body: "Houses and condos along the coast, top to bottom, with the same crew returning so nothing gets relearned every visit." },
    { title: "Vacation rentals", body: "Guest turnovers between check-out and check-in, photo-documented, so the listing looks exactly like its photos every time." },
    { title: "Move-in / move-out", body: "A single deep clean for the property's next chapter — empty rooms, every surface, ready for the walkthrough." }
  ],
  contact: { note: "Properties over 5,001 sq ft:" }
};

const DEFAULT_CONTENT_COMMERCIAL = {
  hero: {
    headline: "Spotless, on your terms. Built for how you operate.",
    subhead: "Gulf ProClean cleans offices, restaurants and commercial portfolios from Pensacola to Panama City Beach — recurring or on-demand, booked around your hours.",
    ctaLabel: "Book Now"
  },
  services: [
    { title: "Offices", body: "Cleaned on a schedule that matches your hours, with a point of contact who answers the phone." },
    { title: "Retail & restaurants", body: "Front-of-house and back-of-house cleaned around service hours, so the doors open spotless." },
    { title: "Property portfolios", body: "HOAs and multi-site managers get one crew and one written scope across every building." }
  ],
  // No testimonial until a real client gives one. To show one, add
  // { "quote": { "text": "...", "caption": "— Name, Company" } } to the
  // commercial page content in admin.html. Never invent one.
  quote: null,
  contact: { note: "Large or non-standard facilities:" }
};

// -- Data hooks -------------------------------------------------------------
// Both hooks degrade to their built-in defaults when the /api routes aren't
// reachable (e.g. `node serve.js` locally), so every page renders standalone.

function useSiteContent(page, fallback) {
  const [content, setContent] = React.useState(fallback);
  React.useEffect(() => {
    fetch('/api/content/' + page)
      .then(r => (r.ok ? r.json() : null))
      .then(data => { if (data && typeof data === "object") setContent({ ...fallback, ...data }); })
      .catch(() => {});
  }, [page]);
  return content;
}

function usePricing(page, fallback) {
  const [pricing, setPricing] = React.useState(fallback);
  React.useEffect(() => {
    fetch('/api/pricing/' + page)
      .then(r => (r.ok ? r.json() : null))
      .then(data => { if (data && Array.isArray(data.rows) && data.rows.length) setPricing(data.rows); })
      .catch(() => {});
  }, [page]);
  return pricing;
}

// -- Anchor scrolling -------------------------------------------------------
// Kept for the few in-page anchors that survive the split (e.g.
// #recurring-plans inside residential-plans.html).

function scrollToId(id, behavior = 'auto') {
  const el = document.getElementById(id);
  if (!el) return;
  const navEl = document.querySelector('nav');
  const offset = (navEl ? navEl.offsetHeight : 0) + 12;
  const top = el.getBoundingClientRect().top + window.scrollY - offset;
  window.scrollTo({ top, behavior });
}

function useScrollToHash() {
  React.useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.slice(1);
    const timers = [50, 300, 800].map(ms => setTimeout(() => scrollToId(id), ms));
    return () => timers.forEach(clearTimeout);
  }, []);
}

// -- Plan preset across pages ----------------------------------------------
// When tiers and plans lived on the same page as the calculator, choosing a
// plan set React state the calculator read directly. Now that each section is
// its own page, the selection travels in the query string instead.

// frequency is optional: the plan cards pre-select only the checklist, and the
// customer chooses how often on the pricing page.
function quoteLinkFor(side, { tier, frequency }) {
  const q = new URLSearchParams(frequency ? { tier, frequency } : { tier });
  return `${side}-quote.html?${q.toString()}`;
}

function usePlanPreset() {
  return React.useMemo(() => {
    const q = new URLSearchParams(location.search);
    const tier = q.get('tier');
    const frequency = q.get('frequency');
    return tier ? { tier, frequency: frequency || "" } : null;
  }, []);
}

// -- Legacy anchor redirects ------------------------------------------------
// Before the split, every section was an anchor on one long page, so links
// like residential.html#calculator exist in bookmarks, in emails we have
// already sent, in search results and elsewhere in this app. The overview
// pages keep honouring them by forwarding to the section page that now owns
// that content. location.replace, not assign, so the redirect does not sit in
// the visitor's back button.
const LEGACY_ANCHORS = {
  tiers: 'tiers',
  plans: 'plans',
  'recurring-plans': 'plans',
  addons: 'addons',
  calculator: 'quote',
};

function useLegacyAnchorRedirect(side) {
  React.useEffect(() => {
    const id = location.hash.slice(1);
    const target = LEGACY_ANCHORS[id];
    if (!target) return;
    const keepHash = id === 'recurring-plans' ? '#recurring-plans' : '';
    location.replace(`${side}-${target}.html${keepHash}`);
  }, []);
}

// -- Chrome -----------------------------------------------------------------

const PROMO_CSS = ".gpc-offer{background:#153238;color:#fff;border-bottom:3px solid #d9a94a;}.gpc-offer-in{max-width:1200px;margin:0 auto;padding:10px clamp(20px,5vw,56px);display:flex;align-items:center;gap:16px;}.gpc-burst{position:relative;flex:none;width:66px;height:66px;transform:rotate(-8deg);filter:drop-shadow(0 3px 6px rgba(0,0,0,0.35));}.gpc-burst-edge,.gpc-burst-core{position:absolute;clip-path:polygon(50.0% 0.0%,57.3% 8.6%,67.1% 3.0%,71.0% 13.6%,82.1% 11.7%,82.2% 23.0%,93.3% 25.0%,89.5% 35.6%,99.2% 41.3%,92.0% 50.0%,99.2% 58.7%,89.5% 64.4%,93.3% 75.0%,82.2% 77.0%,82.1% 88.3%,71.0% 86.4%,67.1% 97.0%,57.3% 91.4%,50.0% 100.0%,42.7% 91.4%,32.9% 97.0%,29.0% 86.4%,17.9% 88.3%,17.8% 77.0%,6.7% 75.0%,10.5% 64.4%,0.8% 58.7%,8.0% 50.0%,0.8% 41.3%,10.5% 35.6%,6.7% 25.0%,17.8% 23.0%,17.9% 11.7%,29.0% 13.6%,32.9% 3.0%,42.7% 8.6%);}.gpc-burst-edge{inset:0;background:#fde047;}.gpc-burst-core{inset:3px;background:#b91c1c;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:0.95;}.gpc-burst-pct{color:#fde047;font-weight:900;font-size:19px;letter-spacing:-0.02em;}.gpc-burst-off{color:#fff;font-weight:900;font-size:11px;letter-spacing:0.08em;}.gpc-offer-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;}.gpc-offer-k{font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#e9c46a;}.gpc-offer-main{font-size:16px;font-weight:700;line-height:1.3;}.gpc-offer-sm{font-weight:500;color:rgba(255,255,255,0.78);}.gpc-offer-btn{flex:none;background:#d9a94a;color:#153238;font-weight:800;font-size:14.5px;padding:11px 22px;border-radius:8px;text-decoration:none;white-space:nowrap;transition:background .15s;}.gpc-offer-btn:hover,.gpc-offer-btn:focus-visible{background:#e9c46a;}@media (max-width:720px){.gpc-offer-in{flex-wrap:wrap;gap:8px 12px;padding:10px 16px;}.gpc-burst{width:54px;height:54px;}.gpc-burst-pct{font-size:16px;}.gpc-burst-off{font-size:9.5px;}.gpc-offer-main{font-size:14px;}.gpc-offer-sm{display:block;font-size:12.5px;}.gpc-offer-btn{width:100%;text-align:center;padding:10px 16px;}}";
// New customer offer: a slim navy bar under the nav with a small 50% OFF seal
// and a quote button. It sits in the page flow, so it never covers page text.
// True while the new-customer offer runs (through Dec 7 2026, 11:59 PM
// Central). pricing-model.js owns the date; the fallback is for a page that
// doesn't load it.
function gpcOfferRunning() {
  const P = typeof window !== "undefined" ? window.GPC_PRICING : null;
  return P && P.newCustomerOfferActive ? P.newCustomerOfferActive() : Date.now() < Date.parse("2026-12-08T06:00:00Z");
}
// Once the offer has ended, the same slim bar stays as a standing free-quote
// call to action, so every page keeps one. It is left off the quote pages,
// where the quote form is already the page. site-chrome.js, index.html and
// contact.html carry the same bar for the plain-HTML pages: keep the wording
// in step.
function PromoBanner({ side }) {
  const priceHref = side === "commercial" ? "commercial-quote.html" : "residential-quote.html";
  if (!gpcOfferRunning()) {
    if (typeof location !== "undefined" && /-quote(\.html)?\/?$/.test(location.pathname)) return null;
    return (
      <>
        <style>{PROMO_CSS}</style>
        <div role="region" aria-label="Free quote" className="gpc-offer gpc-quote-bar">
          <div className="gpc-offer-in">
            <div className="gpc-offer-txt">
              <span className="gpc-offer-k">Free quote · No account needed</span>
              <span className="gpc-offer-main">Get your exact price online in under a minute. <span className="gpc-offer-sm">No obligation to book.</span></span>
            </div>
            <a className="gpc-offer-btn" href={priceHref}>Get My Free Quote →</a>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <style>{PROMO_CSS}</style>
      <div role="region" aria-label="New customer offer" className="gpc-offer">
        <div className="gpc-offer-in">
          <div className="gpc-burst">
            <div className="gpc-burst-edge" />
            <div className="gpc-burst-core"><span className="gpc-burst-pct">50%</span><span className="gpc-burst-off">OFF</span></div>
          </div>
          <div className="gpc-offer-txt">
            <span className="gpc-offer-k">New customer offer · Ends Dec 7</span>
            <span className="gpc-offer-main">Your first service on any biweekly or monthly plan. <span className="gpc-offer-sm">No contract, cancel anytime.</span></span>
          </div>
          <a className="gpc-offer-btn" href={priceHref}>Get My Free Quote →</a>
        </div>
      </div>
    </>
  );
}

function SiteFooter({ side = "residential" }) {
  const who = side === "commercial" ? "businesses" : "homes and vacation rentals";
  return (
    <footer style={{ padding: "48px clamp(20px,5vw,56px) 40px", maxWidth: 1200, margin: "40px auto 0", fontSize: 13, color: "#7a746a", borderTop: `1px solid ${RULE}` }}>
      <div style={{ display: "flex", gap: 22, flexWrap: "wrap", marginBottom: 14 }}>
        <a href="index.html" style={{ color: GOLD_DARK }}>Home</a>
        <a href="residential.html" style={{ color: GOLD_DARK }}>Residential</a>
        <a href="commercial.html" style={{ color: GOLD_DARK }}>Commercial</a>
        <a href="careers.html" style={{ color: GOLD_DARK }}>Careers</a>
        <a href="vendors.html" style={{ color: GOLD_DARK }}>Vendors &amp; Subcontractors</a>
        <a href="service-areas.html" style={{ color: GOLD_DARK }}>Service Areas</a>
        <a href="contact.html" style={{ color: GOLD_DARK }}>Contact</a>
        <a href="account.html" style={{ color: GOLD_DARK }}>My Account</a>
      </div>
      {/* Social and review profiles: one list, kept in social-links.js. The HTML is
          built from constants there and every value is escaped. */}
      {window.GPC_SOCIAL && <div dangerouslySetInnerHTML={{ __html: window.GPC_SOCIAL.sectionHtml() }} />}
      Gulf ProClean — a veteran-owned, family-operated business serving {who} from Pensacola to Panama City Beach, including 30A.
      <div style={{ marginTop: 10 }}>Gulf ProClean is an equal opportunity employer. <a href="careers-process.html" style={{ color: GOLD_DARK }}>Hiring process &amp; applicant notices →</a></div>
    </footer>
  );
}

// Prev/next between the section pages of one side, so a visitor can still read
// straight through the way they could when it was all one scroll.
function SectionPager({ side, current, navy = NAVY, gold = GOLD }) {
  const pages = SECTION_PAGES[side];
  const i = pages.findIndex(p => p.slug === current);
  const prev = i > 0 ? pages[i - 1] : null;
  const next = i >= 0 && i < pages.length - 1 ? pages[i + 1] : null;
  const box = { flex: "1 1 240px", border: `1px solid ${RULE}`, borderRadius: 6, padding: "18px 22px", background: "#fff", color: navy };
  return (
    <nav aria-label="Section navigation" style={{ maxWidth: 1200, margin: "0 auto", padding: "48px clamp(20px,5vw,56px) 0", display: "flex", gap: 18, flexWrap: "wrap" }}>
      {prev && (
        <a href={prev.slug} style={box}>
          <span style={{ fontSize: 12, color: "#7a746a" }}>← Previous</span>
          <p style={{ margin: "6px 0 0", fontSize: 17, fontWeight: 500 }}>{prev.nav}</p>
          <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "#3d4a4d" }}>{prev.title}</p>
        </a>
      )}
      {next && (
        <a href={next.slug} style={{ ...box, textAlign: "right", borderColor: gold }}>
          <span style={{ fontSize: 12, color: GOLD_DARK }}>Next →</span>
          <p style={{ margin: "6px 0 0", fontSize: 17, fontWeight: 500 }}>{next.nav}</p>
          <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "#3d4a4d" }}>{next.title}</p>
        </a>
      )}
    </nav>
  );
}

// Index of every section page for one side — the "table of contents" that
// replaces scrolling, shown on residential.html and commercial.html.
function SectionIndex({ side, navy = NAVY, gold = GOLD }) {
  const pages = SECTION_PAGES[side].slice(1);
  return (
    <section style={{ padding: "56px clamp(20px,5vw,56px)", maxWidth: 1200, margin: "0 auto" }}>
      <Kicker gold={GOLD_DARK}>Explore</Kicker>
      <h2 style={{ fontFamily: "inherit", fontWeight: 300, fontSize: 32, color: navy, margin: "0 0 8px", maxWidth: 640 }}>Everything on this side of the business</h2>
      <p style={{ fontSize: 14.5, color: "#7a746a", margin: 0, maxWidth: "60ch" }}>Each part now lives on its own page — pick what you need instead of scrolling past the rest.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20, marginTop: 32 }}>
        {pages.map(p => (
          <a key={p.slug} href={p.slug} style={{ border: `1px solid ${RULE}`, borderRadius: 8, padding: "24px 26px", background: "#fff", color: navy, display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: GOLD_DARK }}>{p.nav}</span>
            <h3 style={{ fontFamily: "inherit", fontWeight: 500, fontSize: 21, margin: "10px 0 0" }}>{p.title}</h3>
            <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "#3d4a4d", margin: "10px 0 18px" }}>{p.blurb}</p>
            <span style={{ marginTop: "auto", color: GOLD_DARK, fontWeight: 600, fontSize: 14 }}>Open {p.nav} →</span>
          </a>
        ))}
      </div>
    </section>
  );
}

// The wrapper every section page renders: nav, promo bar, a breadcrumb, the
// section itself (which carries its own <h1>), then the pager and footer.
function SectionPage({ side, current, children }) {
  useScrollToHash();
  const here = SECTION_PAGES[side].find(p => p.slug === current);
  return (
    <div style={{ background: CREAM, minHeight: "100vh" }}>
      <Nav side={side} active={current} />
      <PromoBanner side={side} />
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "22px clamp(20px,5vw,56px) 0", fontSize: 13, color: "#7a746a" }}>
        <a href="index.html" style={{ color: GOLD_DARK }}>Home</a>
        <span style={{ margin: "0 8px" }}>/</span>
        <a href={SECTION_PAGES[side][0].slug} style={{ color: GOLD_DARK }}>{side === "commercial" ? "Commercial" : "Residential"}</a>
        <span style={{ margin: "0 8px" }}>/</span>
        <span>{here ? here.nav : ""}</span>
      </div>
      {children}
      <SectionPager side={side} current={current} />
      <SiteFooter side={side} />
    </div>
  );
}
