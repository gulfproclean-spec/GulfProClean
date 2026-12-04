import { neon } from '@neondatabase/serverless';

// Which paths count as a tracked "page view." Deliberately excludes
// admin.html (so admin's own visits don't inflate customer traffic) and
// everything under /api/ (those are data calls, not page views).
const TRACKED_PATHS = {
  '/': 'index',
  '/index.html': 'index',
  '/residential.html': 'residential',
  '/commercial.html': 'commercial',
  '/contact.html': 'contact',
  '/book.html': 'book',
  '/account.html': 'account',
  '/residential-tiers.html': 'residential-tiers',
  '/residential-plans.html': 'residential-plans',
  '/residential-addons.html': 'residential-addons',
  '/residential-quote.html': 'residential-quote',
  '/residential-home-os.html': 'residential-home-os',
  '/commercial-tiers.html': 'commercial-tiers',
  '/commercial-plans.html': 'commercial-plans',
  '/commercial-addons.html': 'commercial-addons',
  '/commercial-quote.html': 'commercial-quote',
  '/careers.html': 'careers',
  '/careers-job.html': 'careers-job',
  '/careers-process.html': 'careers-process',
  '/apply.html': 'apply',
  '/vendors.html': 'vendors',
  '/vendors-bid.html': 'vendors-bid',
  // onboarding.html is deliberately absent: it is reached only from a personal
  // token link, and counting it would put candidate activity in a traffic report.
};

// Search engines and link-preview bots we WANT crawling the site (SEO,
// social share cards). These are never blocked and never logged as a page
// view (they aren't a customer either), regardless of what else matches.
// Checked first, and short-circuits every other check below.
const GOOD_CRAWLER_PATTERN = /googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|applebot|facebookexternalhit|bingpreview|twitterbot|linkedinbot|pinterest|embedly|quora|vkshare|w3c_validator/i;

// Crawlers, monitors and scanners we don't want counted as customer traffic,
// but also don't want to hard-block (uptime monitors are often something the
// business itself runs; blocking those would break their own tooling).
//
// Includes several specific literal signatures, not keywords:
//   - A byte-identical "iPhone; CPU iPhone OS 13_2_3 ... Safari/604.1"
//     string (a 2019 build), confirmed via the as_org diagnostic
//     (2026-09-13) arriving from 6 different IPs across 5 countries within
//     under an hour, all datacenter-adjacent.
//   - "redroid" — an Android emulator built specifically for cloud-scale,
//     rootless device farms with no consumer use; seen 2026-09-14 in a UA
//     alongside "uni-app" (a cross-platform automation framework).
//   - "censysinspect" — Censys, Inc.'s internet-wide scanning tool; UA
//     self-identifies as "CensysInspect/1.1 +https://about.censys.io/".
//     A known research/attack-surface scanning company, not a customer.
//   - "internetmeasurement" — self-identifies as
//     "InternetMeasurement/1.0 +https://internet-measurement.com/"; seen
//     2026-09-19 from 3 different London IPs, all "Driftnet Ltd", same
//     literal string each time. A network-measurement research probe.
//   - "forestengine" — self-identifies as
//     "ForestEngine/1.0 +https://forestengine.net/"; seen 2026-09-20 from a
//     DigitalOcean-hosted Amsterdam IP (see the DigitalOcean spacing note
//     on HOSTING_PROVIDER_PATTERN below — this one would have slipped
//     through that check too, on top of needing its own entry here).
//   - "enrich/" — self-identifies as "Mozilla/5.0 (compatible; enrich/1.0)",
//     the ENTIRE user-agent (no OS/platform details at all, let alone the
//     usual browser tokens) — seen 2026-09-29 from "TechTies Inc."
//     (Frankfurt). A data-enrichment/prospecting scraper, same category as
//     the other self-identifying tools above. Matched with the trailing
//     slash (not bare "enrich") to avoid catching the word if it ever
//     appeared as part of an unrelated string.
//   - "modatscanner" — self-identifies as "...ModatScanner/1.2
//     (+https://modat.io/)" appended to an otherwise-normal Chrome UA; seen
//     2026-10-20/21 from 3 different IPs in the same Beauharnois, Canada
//     datacenter range, as_org alternating between "Modat B.V." and "NL
//     MODAT" for the same tool. Same openly-self-identifying-scanner
//     category as Censys/internet-measurement above.
//   - "leadforge" — self-identifies as "Mozilla/5.0 (compatible;
//     LeadForge/1.0; +mailto:opt-out@newsitelead.com)", the entire UA; seen
//     2026-10-16 with as_org "Customer allocation HB Client 3860" (a RIR
//     allocation placeholder, not a company name — the UA is the real
//     signal here). A lead-generation/prospecting scraper that even ships
//     its own opt-out contact, i.e. openly admits what it is.
//   - Added 2026-11-23: "cartographier", "domain-list-check" and
//     "domaindragon" — self-identifying domain/URL-mapping scanner tokens
//     (domain-list-check from BESTDC LIMITED, 4 hits). Same
//     openly-self-identifying-scanner category as the entries above.
//   - "viewer/99.9." — a bogus product token ("Viewer/99.9.8853.8"), not
//     any real browser; seen on THREE unrelated orgs (Internet Vikings
//     2026-10-03, Internetbolaget 2026-10-13, Gulegoj Bananer og Domains
//     Limited 2026-11-16). Matched with the "99.9." prefix so only this
//     fake version family is caught, not a legitimately-named viewer app.
// All are analytics-only exclusions (not a 403) since they're syntactically
// real, if implausible, browser UAs, and the research/scanning tools in
// this list openly identify themselves rather than trying to blend in —
// treating an honestly-labeled scanner the same as a customer would just
// be wrong, not a security question.
const SOFT_BOT_PATTERN = /bot|crawl|spider|monitor|uptime|pingdom|statuscake|semrush|ahrefs|mj12|dotbot|petalbot|dataprovider|redroid|censysinspect|internetmeasurement|forestengine|enrich\/|modatscanner|leadforge|cartographier|domain-list-check|domaindragon|viewer\/99\.9\.|iphone os 13_2_3 like mac os x\) applewebkit\/605\.1\.15 \(khtml, like gecko\) version\/13\.0\.3 mobile\/15e148 safari\/604\.1/i;

// Signatures with essentially zero legitimate reason to load a full HTML
// page: raw HTTP clients and scripting/automation libraries. A real
// browser's user-agent — even an obscure or very old one — starts with
// "Mozilla/5.0" for historical compatibility reasons, and search engines
// preserve that too (see GOOD_CRAWLER_PATTERN, checked first). No UA at
// all, or a UA that isn't shaped like a browser's, or an explicit tool
// signature, is about as close to certain as this gets that the request is
// a script, not a person — so these are actively refused with a 403 rather
// than merely excluded from analytics.
//
// "nutch" — added 2026-09-23: Apache Nutch, an open-source web-crawler
// framework, seen 2026-09-22 appended to an otherwise-spoofed Chrome
// string ("...Chrome/139.0.0.0 Safari/537.36/Nutch-1.23-SNAPSHOT") from
// "TrafficTransitSolution LLC" (New York City — see the HOSTING_PROVIDER_
// PATTERN addition below for that org). A crawler framework's own
// signature tacked onto a browser-shaped UA is as close to a confession as
// this gets; belongs in the hard-block tier with Scrapy, not the softer
// analytics-only tier, since it has no legitimate reason to load these
// pages at all.
const HARD_BLOCK_TOOL_PATTERN = /curl|wget|python-requests|scrapy|nutch|node[/-]|^node$|node-fetch|undici|go-http-client|java\/[\d.]|libwww-perl|apache-httpclient|okhttp|phantomjs|puppeteer|playwright|headless|lighthouse|gtmetrix/i;

function isKnownGoodCrawler(userAgent) {
  return !!userAgent && GOOD_CRAWLER_PATTERN.test(userAgent);
}

function isHardBlocked(userAgent) {
  if (isKnownGoodCrawler(userAgent)) return false;
  if (!userAgent) return true;
  if (!userAgent.startsWith('Mozilla/')) return true;
  if (HARD_BLOCK_TOOL_PATTERN.test(userAgent)) return true;
  return false;
}

// A real Chrome/Chromium-family browser (Chrome, Edge, Brave, Opera,
// Samsung Internet, Chromium WebViews) ALWAYS includes "AppleWebKit" in its
// UA string — it's a legacy-compatibility token every Chromium build emits
// unconditionally, alongside "Chrome/<version>". A UA containing "Chrome/"
// without "AppleWebKit" is not a shape any real browser produces; it's a
// hand-built/templated string from a script or proxy tool that didn't
// bother completing it. Found 2026-09-14: 12+ hits within 3 minutes, one
// per Chinese province/ISP, each reading exactly
// "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0" — missing
// the AppleWebKit/Safari middle and tail every genuine Chrome UA has.
// Catches this from the very first hit, unlike the fan-out check below
// which needs a couple of repeats to trigger.
function isMalformedChromeUA(userAgent) {
  if (!userAgent) return false;
  return /Chrome\//.test(userAgent) && !/AppleWebKit/i.test(userAgent);
}

// A subtler version of the same idea: real Chrome/Chromium always sets the
// trailing "Safari/<version>" token to the EXACT SAME version number as its
// own "AppleWebKit/<version>" token — this has been true since Chrome froze
// both at 537.36 in 2013, and holds for every older paired version before
// that too. Found 2026-09-14: three sightings (Nuremberg, Cheyenne x2, New
// York), hours apart, different orgs, all sharing the byte-identical string
// "...AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.3"
// — AppleWebKit correctly at 537.36, but Safari truncated to 537.3. No
// genuine browser build has ever shipped that mismatch; it's a template
// with a typo. Unlike isUaFanOutDuplicate, this needs no repeat or window
// at all — it's wrong on its own, in a single request.
function hasMismatchedWebKitSafariVersion(userAgent) {
  if (!userAgent) return false;
  const webkit = userAgent.match(/AppleWebKit\/([\d.]+)/);
  const safari = userAgent.match(/Safari\/([\d.]+)/);
  if (!webkit || !safari) return false;
  return webkit[1] !== safari[1];
}

// A THIRD structural check in the same family: since Chrome's 2023
// "User-Agent Reduction" policy, every real Chrome/Chromium build (Chrome,
// Edge, Brave, Opera, Samsung Internet) freezes its "Chrome/<version>"
// token to the exact shape "<major>.0.0.0" by default — the minor, build,
// and patch numbers are always literally "0.0.0", never real sub-version
// numbers, unless a site specifically opts in to the full string via
// Client Hints (this site doesn't). So any "Chrome/" version that ISN'T
// exactly major.0.0.0 is not a shape a real, unmodified browser hitting
// this site can produce. Found 2026-09-24: "TECHOFF SRV LIMITED" sent
// "Chrome/124.0" (missing two of the three frozen zero segments) on one
// hit and, from a different IP in the same /24 six hours later,
// "Firefox/140.9" (Firefox ships only whole-integer major.0 releases —
// "140.9" doesn't exist either, though that half of the finding is closed
// by this specific Chrome-shaped check only; see HOSTING_PROVIDER_PATTERN
// below for the org-name exclusion that catches the Firefox row too).
// Like the WebKit/Safari check above, this needs no repeat or window —
// it's wrong in a single request. Chrome versions below 100 predate this
// policy and could legitimately look different, but isAncientChromeVersion
// above already excludes anything under 100, so this check never has to
// distinguish pre- and post-reduction Chrome itself.
function hasMalformedChromeVersionFormat(userAgent) {
  if (!userAgent) return false;
  const match = userAgent.match(/Chrome\/([\d.]+)/);
  if (!match) return false;
  return !/^\d+\.0\.0\.0$/.test(match[1]);
}

// A FLOOR on Chrome's major version, not a ceiling — this is deliberately
// the opposite shape of the version check that caused a real production
// incident in this file (see the NOTE below), and is safe for a different
// reason than that one was dangerous.
//
// That earlier check asked "is this version too NEW to be real?" — a
// ceiling that goes stale the moment Chrome ships again, since real traffic
// keeps moving forward past any fixed number. This check asks "is this
// version too OLD to be real?" — a floor that does NOT go stale the same
// way, because Chrome auto-updates forward and never backward: real-world
// usage of any given version only shrinks over time as people update, it
// never grows again. A floor picked generously today does not need
// maintenance the way a ceiling did.
//
// Chrome 100 shipped March 2022. Genuine traffic in September 2026 running
// anything below that is vanishingly rare (an unsupported, unpatched,
// years-out-of-date browser). Found 2026-09-14/15: Chrome 44 (2015), 47
// (2015), 48 (2016), and 84 (2020) all appeared within one afternoon, from
// different countries and different (often hosting-flavored) as_org
// values — real people do not disproportionately run half-decade-old
// Chrome; scrapers reusing a stale bundled UA list do. Analytics-only, like
// every other check here — never blocks the response.
function isAncientChromeVersion(userAgent) {
  if (!userAgent) return false;
  const match = userAgent.match(/Chrome\/(\d+)/);
  if (!match) return false;
  return Number(match[1]) < 100;
}

// Added 2026-11-23: the Firefox twin of isAncientChromeVersion — same FLOOR
// shape (never a ceiling, see the NOTE below), same reasoning: Firefox
// auto-updates forward, so real-world use of any old major only shrinks
// over time. Firefox 100 shipped May 2022; by November 2026 the current
// line is in the 140s. Found: 8 sightings of Firefox below 100 across 6
// different orgs in a 4-week window (versions 88, 89, 91, and others),
// several of them also tied to hosting-flavored orgs. Matches only the
// desktop/Android "Firefox/<n>" token — Firefox for iOS uses "FxiOS/" and
// is not affected. Small known tradeoff: a real visitor on an unpatched
// pre-2022 Firefox (or an old ESR) would be left out of the traffic count;
// analytics-only, so they are never blocked from the site.
function isAncientFirefoxVersion(userAgent) {
  if (!userAgent) return false;
  const match = userAgent.match(/Firefox\/(\d+)/);
  if (!match) return false;
  return Number(match[1]) < 100;
}

// Added 2026-11-23: every real WebKit/Blink browser that sends an
// "AppleWebKit/" token also sends the "(KHTML, like Gecko)" compatibility
// token right after it — Chrome, Edge, Safari, Samsung Internet, Opera and
// WebViews all do, unconditionally. A UA with AppleWebKit but no "KHTML,
// like Gecko" is a hand-assembled string, same family as the
// missing-AppleWebKit check above. Found: "PT Starlink Indonesia" sent a UA
// with the token missing. Single-request check, no repeat needed. Good
// crawlers are short-circuited before this runs (see
// isExcludedFromAnalytics).
function isMissingKhtmlToken(userAgent) {
  if (!userAgent) return false;
  return /AppleWebKit/i.test(userAgent) && !/KHTML,? like Gecko/i.test(userAgent);
}

// Added 2026-11-23: a UA that is literally just "Mozilla/5.0" with nothing
// else — no platform, no engine, no browser. Every real browser appends
// at least a platform parenthetical and an engine token. Seen 3 times
// across 2 orgs (Carrytel x2, lena-yeni x1). Analytics-only, not a 403:
// it already passes the "starts with Mozilla/" gate in isHardBlocked, and
// we keep that gate strict-but-narrow rather than widening the 403 tier.
function isBareMozillaUA(userAgent) {
  if (!userAgent) return false;
  return userAgent.trim() === 'Mozilla/5.0';
}

// Added 2026-11-28: the "compatible;" token. Bots that describe themselves
// in the old "Mozilla/5.0 (compatible; <name>/<ver>; +<url>)" convention
// are, by definition, announcing they are not a browser; real current
// browsers (Chrome, Edge, Safari, Firefox, Samsung, Opera) never send it.
// The one real-user exception is legacy Internet Explorer, whose UA is
// "(compatible; MSIE …; Trident/…)" — excluded here via MSIE/Trident so an
// old-IE visitor is never dropped. Search engines that use the same
// convention (Googlebot, Bingbot, etc.) are short-circuited by
// isKnownGoodCrawler before this runs. This one structural rule replaces
// per-tool entries: in a single week it caught "nearbyclean-directory"
// (a directory scraper), "CMSFingerprint/3.0" (a CMS scanner),
// "GWR-InsuranceResearch" ("small-business contact lookup"), and
// "Claude-User/1.0" (an AI assistant fetcher, sent as "KHTML, like Gecko;
// compatible; Claude-User/1.0") — and would also have caught the earlier
// enrich/ and LeadForge entries. Analytics-only, never a 403.
function isSelfDescribedCompatibleBot(userAgent) {
  if (!userAgent) return false;
  return /compatible;/i.test(userAgent) && !/MSIE|Trident/i.test(userAgent);
}

// Analytics-only signal: is the request coming from a datacenter/hosting
// network rather than a residential or mobile ISP? Cloudflare resolves this
// for us in request.cf.asOrganization. Real visitors browse from
// home/office/mobile connections; automated traffic very often runs on
// cloud compute. This will occasionally flag a legitimate visitor on a
// corporate VPN — a deliberate false-positive tradeoff in favor of a
// cleaner traffic count, which is why this stays analytics-only rather
// than a hard block.
//
// RESOLVED (as_org diagnostic, 2026-09-13): asOrganization is NOT empty —
// the earlier hypothesis was wrong. It's populated but doesn't always
// contain the parent company name the way this list assumed:
//   - Tencent's international infrastructure reports its RIR-registered
//     office address instead of a company name, e.g. "6 COLLYER QUAY" /
//     "16 COLLYER QUAY # 18-29 INCOME AT RAFFLES" (Tencent's registered
//     Singapore address across several of their ASNs). A second, different
//     instance of this same shape — an address instead of a name — showed
//     up 2026-09-21 in Singapore too ("80 Robinson Road # 02-00"), over
//     IPv6. A THIRD instance, 2026-09-25, was traceable to a specific real
//     company: "500 Oracle Parkway" is Oracle Corporation's actual
//     Redwood Shores, CA headquarters address, from a Singapore IP — almost
//     certainly Oracle Cloud Infrastructure registering under its street
//     address rather than the "oracle cloud" keyword already in this list.
//     Added as its own literal entry below since this one case is
//     identifiable. A FOURTH sighting of the same shape, 2026-10-01,
//     "Zürich (790RIE)" — looks like a city name plus an internet-exchange
//     code rather than a registrant name; still only a single sighting, not
//     added as its own keyword. The general address/non-company-name
//     category otherwise still isn't a single keyword, since the literal
//     string differs every time.
//   - Alibaba Cloud reports its cloud brand name, "Aliyun Computing
//     Co.LTD" — not "Alibaba".
//   - "code200, UAB" / "Code200 UAB" (inconsistent capitalization from the
//     same entity) — a Lithuania-registered proxy-infrastructure org, added
//     2026-09-13 after 3 identical-UA hits from Warsaw/New York/Dubai in
//     under 3 hours all reported this org.
//   - "powered by ANX" — seen 2026-09-13/14 on an IP inside Contabo's own
//     152.53.0.0/16 range (see KNOWN_BAD_CIDRS below), yet another reseller
//     label instead of "Contabo".
//   - "Aviation RE LLC" — seen 2026-09-14 on the New York sighting of the
//     WebKit/Safari version mismatch above.
//   - "netcup GmbH" (Nuremberg hosting), "Shanghai UCloud Information
//     Technology Company Limited" (UCloud, a real Chinese cloud provider —
//     same shape as the Aliyun/Tencent gap above), and "Datacamp Limited"
//     (a known proxy-as-a-service company, not a hosting brand a casual
//     visitor would ever be behind) — all added 2026-09-15.
//   - Added 2026-09-19, from a multi-day batch: "FranTech Solutions" (aka
//     BuyVM, a well-known budget VPS host — repeat, same Miami IP twice 6
//     minutes apart, identical UA); "DMZHOST" (a Romanian VPS brand — the
//     name says "host" outright); "Subnet Digital LLC" (repeat, two
//     adjacent IPs in the same /24, New York City, identical UA ~35 minutes
//     apart — too spread out for the burst/fan-out windows below to catch
//     on their own); "FBW NETWORKS SAS" (seen once in the ancient-Chrome
//     batch on 2026-09-15 without being added, now a confirmed second
//     sighting); "DEDIK SERVICES LIMITED" ("dedik" is hosting-community
//     shorthand for "dedicated server" — the name is self-describing even
//     on one sighting); "VPN Consumer Brussels, Belgium" (the org string
//     itself says "VPN Consumer", paired with an Avast VPN client tag in
//     the UA).
//   - REGEX GAP found 2026-09-20: the "digitalocean" keyword (one word)
//     never matched "Digital Ocean, Inc." (two words, from a real
//     ForestEngine-scanner sighting — see SOFT_BOT_PATTERN above) because
//     the space defeats a plain substring match. Changed to "digital
//     ?ocean" so both the one-word brand form and the two-word registered
//     legal-entity form match. The other entries in this list may have the
//     same kind of gap for their own two-word forms; this was only caught
//     because this particular sighting also had a self-identifying UA to
//     catch it a different way.
//   - "Web2Objects LLC" (Dallas) — added 2026-09-21, a known low-cost
//     VPS/hosting reseller brand.
//   - Added 2026-09-22: "AEZA GROUP LLC" (Helsinki — repeat, same IP twice
//     ~15 hours apart, identical UA; also a well-known Russian VPS/hosting
//     provider frequently flagged in security research for abusive
//     traffic, not just a name-pattern guess); "Private Customer" (a RIR
//     placeholder string, not a company name — repeated identically from
//     two different IPs/cities, Houston and Chicago, which is what makes
//     this one actionable where the differently-worded Collyer
//     Quay/Robinson Road placeholders above weren't: same literal string
//     twice, not just the same general shape).
//   - "TrafficTransitSolution LLC" (New York City) — added 2026-09-23, a
//     self-describing proxy/relay-sounding name, paired with the Nutch
//     crawler signature caught above.
//   - Added 2026-09-24: "Internet Vikings International AB" (Stockholm —
//     repeat sighting of an org flagged once before as worth watching;
//     also a known Swedish hosting/VPN provider); "TECHOFF SRV LIMITED"
//     (Amsterdam — repeat, same /24, ~6 hours apart, "SRV" reads as
//     "server"; see hasMalformedChromeVersionFormat() above for the
//     version-format anomaly found on both of its sightings).
//   - Added 2026-09-30, from a multi-day batch: "OMEGATECH" (Amsterdam —
//     6 repeat hits across two IPs in the same /24, byte-identical UA each
//     time — the single biggest repeat offender seen to date); "RackNerd"
//     (a well-known budget VPS brand, same tier as FranTech/BuyVM);
//     "RackGenius" ("Rack" self-describes, same reasoning as Dedik/
//     DMZHOST); "SERV.HOST GROUP" (the name says "host group" outright);
//     "500 Oracle Parkway" (see the Oracle Corporation note above).
//   - Added 2026-10-03: "CustodianDC Limited" (London — held back on its
//     first sighting for being a single occurrence with a merely plausible
//     "DC" signal; now repeat-confirmed with a second hit, clearing the
//     bar); "HostPapa" ("Host" self-describes, same tier as DMZHOST/SERV.
//     HOST GROUP — and corroborated independently: its one sighting
//     (Los Angeles) shared a byte-identical Firefox/121 UA with a
//     "EAGLEDISTRIBUTORSNETWOR" (New York) sighting just ONE SECOND apart,
//     from a different IP — a same-second cross-country duplicate is not
//     something a real visitor produces, and is itself evidence the
//     HostPapa request was automated too). "EAGLEDISTRIBUTORSNETWOR" itself
//     was held for a second independent sighting of its own — that second
//     sighting arrived and it is added 2026-11-23 (see below).
//   - Added 2026-10-04: "Internetbolaget Sweden AB" (Stockholm — held back
//     on its first sighting as a single occurrence; now repeat-confirmed
//     with a second hit, same Stockholm cluster that already produced
//     Internet Vikings above). Not a self-describing name on its own
//     ("the Internet company" is a plausible ordinary-ISP name), but the
//     repeat sighting clears the same bar CustodianDC did.
//   - Added 2026-10-27, from a 3-week batch: "Virtualine" ("Virtual" +
//     "line" reads as a VPS brand; 19 hits across 6 IPs in one /24 subnet
//     in Aachen, DE, over 12 days — the single biggest repeat offender
//     seen to date, surpassing OMEGATECH); "Ghosty ?Networks" (Frankfurt —
//     repeat, 2 adjacent IPs, identical UA — "Networks" self-describes;
//     its UA claimed Chrome/148, which IS a real Chrome version, so the
//     exclusion rests on the repeat/identical-UA evidence and the org name,
//     not on the version number); "IONOS"
//     (a major, well-known hosting/registrar brand, formerly 1&1 — 3 hits
//     from 3 different countries); "RapidSeedbox" ("Seedbox" is hosting
//     terminology for a rented bulk-transfer server); "31173 Services"
//     (Gothenburg — the org string itself contains the word
//     "infrastructure"); "Greenhost" ("host" self-describes); "tzulo" (a
//     recognized budget VPS brand, same tier as RackNerd); "Internetbolaget"
//     (re-added — the 2026-10-04 PR for this one was drafted but never
//     actually merged, so this org kept showing up unfiltered since).
//     Separately, broadened "microsoft azure" to bare "microsoft": found
//     repeat Microsoft Corporation sightings going back to 2026-09-19
//     (Dublin, Amsterdam, Pune x4) that the azure-specific keyword never
//     matched, since real Azure-hosted traffic's as_org often just reads
//     "Microsoft Corporation" with no "Azure" in it. No legitimate home ISP
//     reports "Microsoft" as its org name, so broadening carries the same
//     low false-positive risk as the existing brand-name entries above.
//   - Added 2026-11-23, from a 4-week batch (82 new rows). Repeat-confirmed
//     or strong-signal orgs: "TechTies Inc." (8 hits, 4 IPs — the same org
//     as the enrich/ scraper above, now rotating browser UAs); "Unus, Inc."
//     (5 sightings, 5 IPs, always the identical Chrome/115); "WGIX" (5 hits,
//     5 IPs, identical Chrome/145, over 3 weeks); "Sundance International"
//     (4+ sightings, same Chrome/105 Linux UA over 7 weeks); "Feo Prest SRL"
//     (6 hits, one IP); "36/F, Tower Two," (an address-only org string, same
//     shape as the Collyer Quay entries above — same Android UA as another
//     sighting from the same Kerkrade city 6 seconds apart); "Urban Network
//     Solutions SRL" (4 hits in bursts seconds apart); "Virtual Systems LLC"
//     (3 hits, same IPv6 address and UA); "BESTDC LIMITED" (4 hits, with a
//     domain-list-check UA); "BL Networks" (2 sightings a month apart, both
//     an identical Firefox/124 UA, each seconds after a blank-org NYC
//     burst — see 103.4.248.0/22 below); "Global Business Consulting" (3
//     sightings, 3 IPs, Firefox 88/89/91); "EAGLEDISTRIBUTORSNETWOR" (its
//     second independent sighting, clearing the bar noted on 2026-10-03);
//     "HostRoyale" ("Host" self-describes); "3xK Tech GmbH" (2 hits, 2 IPs,
//     both Ashburn — a moderate-confidence call); "Xinet Solutions" (its IP
//     was one of the five Montréal IPs in the 2026-09-10 same-second burst);
//     "Netiface LLC" (same 130.12.x range as Virtualine, hit 25 seconds
//     before it); "A100 ROW GmbH" (ipinfo lists it as the company behind an
//     Amazon AS16509 Frankfurt range — Amazon hosting traffic that the
//     "amazon|aws" keywords miss because neither word is in the org
//     string); "GREEN FLOID" (one IP, Firefox 122 then 121 a day later —
//     versions don't go backward); "EarthMeta" (one IP flipping Mac to
//     Windows UAs within 12 seconds).
//     Deliberately NOT added: consumer VPNs (Mullvad, NordLayer) and
//     residential ISPs.
//   - Added 2026-11-28, from a 39-row batch: "YouTube, LLC" (Google-owned
//     org; 5 hits from 5 IPs in 3 days — two IPs 7 ms apart with the
//     identical UA, and a pair in a 47-second multi-city burst with
//     different Chrome versions from different orgs, which no single
//     visitor produces); "Meta Platforms Ireland" (2 IPv6 addresses 1 ms
//     apart, different Chrome versions — Meta's own crawler
//     infrastructure sending a browser-shaped UA); "Rackspace" (a major,
//     well-known hosting brand, same tier as IONOS); "Global Peering
//     Solutions" (second sighting, Sep 30 and Nov 27, clearing the bar it
//     was held under); "LogicWeb Inc." (second sighting from a different
//     IP, Sep 16 and Nov 26); "Anthropic, PBC" (3 hits, 3 IPs — an AI
//     assistant's fetch infrastructure, one of which used a plain Linux
//     Chrome UA that does not identify itself, so the org is the reliable
//     signal; the visitor is an AI tool, not a customer).
//     Deliberately NOT added: Cloudflare (WARP, see below), Verizon
//     Business / XMission (real ISPs that happened to appear in a
//     multi-vantage burst), Cox, Greek OTE (single residential visitors),
//     SpaceX Services (Starlink, a residential ISP — the bot there is
//     caught by its UA, not its org).
//     Still holding on single sightings: Atlas Network Holdings, BraveWay,
//     Dainet Solutions, Rica Web Services, Internet Security - AU, H4Y,
//     FASTPLANET, Power NMS, Zkillu, INVITE Systems, Database Mart,
//     Aceville Pte Ltd, Roller Network, Wired ISP, "200 Webro Road"
//     (Parsippany NJ), AT&T Enterprises (Mobile AL), "Zürich (790RIE)".
// This list will likely need occasional additions the same way — ASN "org
// name" fields are whatever each provider registered with their RIR, not a
// clean, predictable company name. Note it will NEVER catch traffic
// spoofed from ordinary residential/mobile ISPs (see the 2026-09-14 Chinese
// ISP fan-out finding) — those aren't hosting providers at all, which is
// what isUaFanOutDuplicate() below is for. Also deliberately NOT matching
// "Cloudflare" here (seen 2026-09-30, Kyiv): Cloudflare WARP is a real
// consumer VPN app a genuine visitor could plausibly be using, unlike the
// entries above — excluding it would risk dropping real customers. (A
// specific Cloudflare-fronted IP with its own repeat-offender evidence is
// instead handled via KNOWN_BAD_CIDRS / KNOWN_BAD_IPS below, which target
// addresses, not the shared Cloudflare org.)
const HOSTING_PROVIDER_PATTERN = /google|amazon|aws|microsoft|digital ?ocean|linode|akamai|ovh|hetzner|oracle cloud|500 oracle parkway|alibaba|aliyun|tencent|collyer quay|code200|netcup|ucloud|datacamp|frantech|buyvm|dmzhost|subnet digital|fbw networks|dedik|vpn consumer|web2objects|aeza|private customer|traffictransitsolution|internet ?vikings|internetbolaget|techoff|omegatech|racknerd|rackgenius|serv\.?host group|custodiandc|hostpapa|virtualine|ghosty ?networks|ionos|rapidseedbox|31173 services|greenhost|tzulo|techties|\bunus,? inc|wgix|sundance international|feo prest|36\/f, tower two|urban network solutions|virtual systems|bestdc|bl networks|global business consulting|eagledistributors|hostroyale|3xk tech|xinet solutions|netiface|a100 row|green ?floid|earthmeta|youtube, llc|meta platforms|rackspace|global peering|logicweb|anthropic|vultr|choopa|contabo|scaleway|leaseweb|hostinger|quadranet|psychz|m247|host europe|servint|webair|cogent|as-colo|colo(cation)?|data ?center|hosting|dedicated|vps|server(s)?\b/i;

// A DIFFERENT category from hosting: enterprise security vendors whose own
// infrastructure crawls the web for attack-surface-management / URL
// categorization purposes (feeding their firewall/threat-intel products).
// Not malicious, not a hosting provider — but not a customer either, so it
// still doesn't belong in a traffic count. Kept as its own list rather than
// folded into HOSTING_PROVIDER_PATTERN so the distinction stays honest in
// the code, not just in a comment.
//
// "Palo Alto Networks, Inc" — added 2026-09-17 after 2 hits, 24 minutes
// apart, from adjacent IPs in the same /24 (Saginaw, TX), identical
// Chrome/117 build on both — consistent with an automated scanning crawler
// working through a subnet, not a customer reloading a page.
//
// Added 2026-10-27: "ONYPHE" (a known internet-scanning/threat-intel
// company, same business model as Censys — self-identifying by brand name
// alone, same confidence tier as recognizing Censys or Palo Alto by name);
// "Fortinet" (another major security vendor — a security vendor's own
// infrastructure is not a customer by definition; its one sighting also
// carried Chrome/155, which is a real version and is NOT part of the
// reasoning here); "brand protection" (the full as_org string was "The
// domain watchdog for brand protection" — a domain/brand-monitoring
// service describing itself outright, not a company name at all).
//
// Added 2026-11-28: "Durumeric" — the as_org string was "Stanford
// University - Durumeric", the Stanford internet-measurement research lab
// behind the ZMap/Censys-style whole-internet scans; one hit with a
// plain Windows Chrome/131 UA. The org names the scanning lab outright,
// same confidence tier as recognizing Censys or ONYPHE by name.
const SECURITY_SCANNER_ORG_PATTERN = /palo alto networks|onyphe|fortinet|brand protection|durumeric/i;

// A THIRD category, distinct from both hosting providers and security
// vendors: as_org strings beginning with "FOP " — a Ukrainian/Russian
// "individual entrepreneur" (Fizychna Osoba-Pidpryyemets) sole-
// proprietorship designation. This is a well-known registration pattern
// for small-scale VPS/proxy resellers in that region; a residential ISP
// registers its ASN under the ISP's corporate name, never under an
// individual's personal sole-proprietorship name, so this prefix alone is
// a reliable signal regardless of which specific name follows it. Added
// 2026-09-22 after "FOP Danik Vyacheslav Evgenievich" (Amsterdam) showed
// up from two adjacent IPs in the same /24, identical UA, 20 minutes
// apart. Anchored to the START of the string (unlike every other pattern
// here, which matches anywhere) since "fop" as a bare substring could
// plausibly appear inside an unrelated word or name.
const FOP_PREFIX_PATTERN = /^fop /i;

// NOTE: an EARLIER browser-version-plausibility check ("is this Chrome
// version too HIGH to be real?") lived here briefly and was removed. It
// caused a real production incident: it silently misclassified genuine,
// up-to-date Chrome browsers as bots the moment real Chrome's version
// number passed the hardcoded ceiling, with no error of any kind —
// analytics just quietly stopped recording real visitors. That specific
// shape of check (a ceiling on how NEW a version can plausibly be) is not
// safe and should not return here. isAncientChromeVersion(),
// isAncientFirefoxVersion() and hasMalformedChromeVersionFormat() above are
// FLOOR and FORMAT checks, not ceilings, and don't share this failure mode
// — see the comments on those functions for why the shape of the check
// changes its safety profile entirely. Likewise: never describe a high
// Chrome/Firefox version as "impossible" or "non-existent" in a comment or
// a rule — real versions keep climbing (Chrome 148 and 155 both exist).
//
// IP ranges (or single addresses, via /32) confirmed to have produced
// repeated bot/scraper-shaped traffic against page_views, kept SEPARATE
// from org-name matching (HOSTING_PROVIDER_PATTERN) for cases where the
// evidence is against one specific address rather than the provider behind
// it. Matching by address here rather than by org name matters when the
// org itself looks like an ordinary provider that also has real customers
// — excluding the whole org would risk dropping genuine visitors who
// happen to share it.
//
// 152.53.0.0/16 — Contabo GmbH (Nuremberg, Germany hosting). Seen twice:
// once labeled "Contabo GmbH" directly (2026-09-10, 15 hits/second from
// 152.53.195.17), once labeled "powered by ANX" (2026-09-13/14, from
// 152.53.13.199). A confirmed-offender range, not a preemptive blocklist
// of Contabo's whole hosting footprint.
//
// 45.74.159.42/32 — "Tres Teknoloji A.S." (Istanbul), added 2026-09-22.
// This single IP hit page_views 6 times across 4+ days, always the exact
// byte-identical UA (Chrome/122.0.0.0 on Mac), never drifting even once —
// implausible for a real browser over two weeks, where at least one Chrome
// auto-update would ordinarily show up. Hit timing was scattered through
// the day rather than session-shaped, consistent with a scheduled
// automated check rather than organic repeat browsing. Excluded as a /32
// specifically, not the org name — "Tres Teknoloji A.S." reads like an
// ordinary Turkish ISP that most likely also carries real customers, and
// this evidence is against this one address's behavior, not the provider.
//
// 102.220.161.89/32 — as_org just the bare word "Internet" (Thyrnau, DE),
// added 2026-10-27. Same IP, same UA, twice ~5.75 hours apart on
// 2026-10-05. The org name itself is too generic/risky to keyword (lots of
// legitimate ISPs plausibly contain the word "internet"), so this is
// excluded by address instead, same reasoning as Tres Teknoloji above.
//
// 104.28.192.94/32 — Cloudflare-fronted IP (Kyiv), added 2026-10-27. 12+
// hits over a month (2026-09-30 through 2026-10-25), always the identical
// Chrome/134 UA. This is the same single address repeating for weeks, not
// organic browsing — but per the standing note on HOSTING_PROVIDER_PATTERN
// above, the shared "Cloudflare, Inc." org is deliberately never matched
// (WARP is a real consumer VPN), so this specific address's own repeat
// evidence is handled here instead, the same way Tres Teknoloji was.
//
// 103.4.248.0/22 — blank/null as_org (New York City), added 2026-11-23.
// 7 hits in bursts on 2026-10-15 and 2026-11-07, each burst followed seconds
// later by a BL Networks (Amsterdam) hit carrying an identical Firefox/124
// UA from a different IP. With no org string there is no name keyword that
// could ever catch this, so it is excluded by range, the same way the
// addresses above are.
const KNOWN_BAD_CIDRS = ['152.53.0.0/16', '45.74.159.42/32', '102.220.161.89/32', '104.28.192.94/32', '103.4.248.0/22'];

// Exact-match list for IPv6 addresses. isInCidr below is IPv4-only (an IPv6
// address silently never matches a CIDR entry), so an IPv6 repeat offender
// can't go in KNOWN_BAD_CIDRS. Entries here are compared as lowercase exact
// strings — a single address, not a range. Because many IPv6 clients rotate
// their interface identifier, only add an address that has itself repeated.
//
// 2a06:98c0:3600::103 — Cloudflare, Inc. (Portland), added 2026-11-28. Hit
// on 2026-11-25 16:38 and again 2026-11-26 16:09 (about 23.5 hours apart)
// with the byte-identical Mac Chrome/126 UA — a scheduled-check cadence,
// not browsing. Same reasoning as 104.28.192.94 above: handled by address
// because the shared Cloudflare org is deliberately never matched.
const KNOWN_BAD_IPS = new Set(['2a06:98c0:3600::103']);

function ipv4ToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    n = (n << 8) | octet;
  }
  return n >>> 0;
}

function isInCidr(ip, cidr) {
  const [rangeIp, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  const ipInt = ipv4ToInt(ip);
  const rangeInt = ipv4ToInt(rangeIp);
  if (ipInt === null || rangeInt === null) return false; // not IPv4 (e.g. IPv6) — silently skip rather than error
  const mask = prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (rangeInt & mask);
}

function isKnownBadIp(ip) {
  if (!ip) return false;
  if (KNOWN_BAD_IPS.has(ip.toLowerCase())) return true;
  return KNOWN_BAD_CIDRS.some((cidr) => isInCidr(ip, cidr));
}

function isExcludedFromAnalytics(userAgent, asOrganization, ip) {
  if (isKnownGoodCrawler(userAgent)) return true;
  if (!userAgent) return true;
  if (SOFT_BOT_PATTERN.test(userAgent)) return true;
  if (isHardBlocked(userAgent)) return true;
  if (isBareMozillaUA(userAgent)) return true;
  if (isSelfDescribedCompatibleBot(userAgent)) return true;
  if (isMalformedChromeUA(userAgent)) return true;
  if (isMissingKhtmlToken(userAgent)) return true;
  if (hasMismatchedWebKitSafariVersion(userAgent)) return true;
  if (hasMalformedChromeVersionFormat(userAgent)) return true;
  if (isAncientChromeVersion(userAgent)) return true;
  if (isAncientFirefoxVersion(userAgent)) return true;
  if (asOrganization && HOSTING_PROVIDER_PATTERN.test(asOrganization)) return true;
  if (asOrganization && SECURITY_SCANNER_ORG_PATTERN.test(asOrganization)) return true;
  if (asOrganization && FOP_PREFIX_PATTERN.test(asOrganization)) return true;
  if (isKnownBadIp(ip)) return true;
  return false;
}

// The Pages build publishes the whole repo folder, so without this check
// anyone could download the repo's own files from the live site: README,
// database migrations, tests, the local dev server, package files, the
// mobile-app and marketing folders. None of them is a page the site needs.
// They get a plain 404, the same as a file that doesn't exist.
const PRIVATE_PREFIXES = [
  '/migrations/', '/docs/', '/marketing/', '/apps/', '/functions/',
  '/node_modules/', '/.claude/', '/.git/', '/.wrangler/',
];
const PRIVATE_FILES = new Set([
  '/serve.js', '/package.json', '/package-lock.json', '/wrangler.jsonc',
  '/_headers', '/_redirects', '/_routes.json',
]);
const PRIVATE_EXTENSIONS = /\.(md|sql|mjs|py|jsonc|patch|env|log|sh)$/;

export function isPrivatePath(pathname) {
  let p;
  try {
    p = decodeURIComponent(pathname || '/');
  } catch {
    return true;
  }
  p = p.replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase();
  if (p.includes('\0')) return true;
  if (p.startsWith('/.well-known/')) return false;
  // Any dotfile or dot-folder (.gitignore, .env, .claude/ ...).
  if (/\/\.[^/]/.test(p)) return true;
  if (PRIVATE_FILES.has(p)) return true;
  if (PRIVATE_PREFIXES.some(prefix => p === prefix.slice(0, -1) || p.startsWith(prefix))) return true;
  if (/^\/test-[^/]*$/.test(p)) return true;
  return PRIVATE_EXTENSIONS.test(p);
}

// Endpoints that other services call server-to-server (Stripe, the phone
// assistant, the renewal-reminder scheduler). They check their own secret
// and must not be held to the browser-only rules below.
const SERVER_TO_SERVER_API = ['/api/stripe/webhook', '/api/voice/', '/api/cron/'];
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// This site's own addresses (live domain, Pages address, the preview the
// admin CORS helper in functions/_lib/cors.js also trusts).
const TRUSTED_SITE_HOSTS = new Set([
  'gulfproclean.com', 'www.gulfproclean.com',
  'gulfproclean.pages.dev', 'preview-test.gulfproclean.pages.dev',
]);

// Every other /api/ write comes from this site's own pages (or the mobile
// apps, which load the same pages). Two cheap checks stop most scripted abuse
// of the forms, sign-ups and logins before any database work happens:
//   - a browser always says which site sent the request (Origin); one from
//     another site is refused, so no other page can post into these forms;
//   - a request whose user-agent is a script tool (curl, python-requests,
//     headless browsers ...) or no browser at all is refused, the same rule
//     the page routes already use.
export function checkApiWrite(request, url, userAgent) {
  if (!WRITE_METHODS.has(request.method)) return null;
  if (!url.pathname.startsWith('/api/')) return null;
  if (SERVER_TO_SERVER_API.some(p => url.pathname.startsWith(p))) return null;
  const forbidden = () => new Response(JSON.stringify({ error: 'forbidden' }), {
    status: 403,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
  const origin = request.headers.get('Origin');
  if (origin) {
    let sameSite = false;
    try {
      const host = new URL(origin).host;
      sameSite = host === url.host || TRUSTED_SITE_HOSTS.has(host);
    } catch { sameSite = false; }
    if (!sameSite) return forbidden();
  }
  if (isHardBlocked(userAgent)) return forbidden();
  return null;
}

// The _headers file only covers static files, not the /api/ responses the
// Functions build. Give those the basic protections too, and keep anything
// answered for a signed-in person (cookie or admin token) out of every cache.
export function withApiHeaders(request, url, response) {
  if (!url.pathname.startsWith('/api/')) return response;
  const res = new Response(response.body, response);
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  const personal = request.headers.has('Cookie') || request.headers.has('Authorization');
  if (personal && !res.headers.has('Cache-Control')) res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function onRequest(context) {
  const { request, next, env } = context;
  const url = new URL(request.url);

  if (isPrivatePath(url.pathname)) {
    return new Response('Not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' },
    });
  }

  const page = TRACKED_PATHS[url.pathname];
  const userAgent = request.headers.get('user-agent');

  const apiRefusal = checkApiWrite(request, url, userAgent);
  if (apiRefusal) return apiRefusal;

  // Hard-block obvious script/automation traffic on real page routes before
  // it ever reaches the page-rendering code. Scoped to TRACKED_PATHS (not
  // /api/*) so server-to-server callers like the Stripe webhook are
  // unaffected.
  if (request.method === 'GET' && page && isHardBlocked(userAgent)) {
    return new Response('Forbidden', { status: 403 });
  }

  const response = withApiHeaders(request, url, await next());

  if (request.method === 'GET' && response.status === 200) {
    const cf = request.cf || {};
    const ip = request.headers.get('CF-Connecting-IP') || null;
    if (page && !isExcludedFromAnalytics(userAgent, cf.asOrganization, ip)) {
      const geo = {
        ip,
        country: cf.country || null,
        region: cf.region || null,
        city: cf.city || null,
        asOrg: cf.asOrganization || null,
      };
      context.waitUntil(logVisit(env, page, url.pathname, geo, userAgent));
    }
  }

  return response;
}

// Generalizes the Collyer Quay / Aliyun / code200 findings instead of
// requiring a new literal ASN-name or UA entry every time a new proxy
// network shows up: the same exact full user-agent string arriving from a
// different country within a short window is not something a real single
// visitor does, regardless of what org name (if any) is attached to the IP.
//
// Deliberately requires a DIFFERENT COUNTRY, not just a different IP or a
// repeat of the same UA in general — a shared Chrome-on-Windows or
// Chrome-on-Mac user-agent string is extremely common among genuine,
// unrelated visitors in the same country and would trigger constant false
// positives if matched on its own. Cross-country repetition of a
// byte-identical UA within hours is a much stronger, much rarer signal:
// no ordinary visitor browses from Warsaw, then New York, then Dubai in
// one afternoon. The first sighting of any UA is always let through
// untouched (there's nothing to compare it against yet); only a repeat
// from a different country gets suppressed.
async function isCrossCountryUaDuplicate(sql, userAgent, country) {
  if (!userAgent || !country) return false;
  const rows = await sql`
    select 1 from page_views
    where user_agent = ${userAgent}
      and country is not null
      and country != ${country}
      and viewed_at > now() - interval '3 hours'
    limit 1
  `;
  return rows.length > 0;
}

// Covers the gap the cross-country check leaves on purpose: a same-UA
// fan-out CONFINED to one country. Found 2026-09-14 — 12+ hits within 3
// minutes, one per Chinese province, all from residential/mobile ISPs
// (China Unicom/Telecom regional networks, not hosting providers) sharing
// one exact user-agent. Same country throughout, so isCrossCountryUaDuplicate
// never fires; isMalformedChromeUA happened to catch that specific UA's
// missing-AppleWebKit shape, but a well-formed UA reused the same way
// wouldn't be. This checks distinct IP COUNT for the same UA regardless of
// country: 3+ distinct IPs sending the identical UA within 10 minutes is
// not plausible for one visitor or a handful of unrelated ones sharing a
// common browser build — it's a proxy pool. Requires 2 prior distinct IPs
// (so this would be the 3rd+) before suppressing, same "let the first
// couple through, catch the pattern once it repeats" design as the
// cross-country check.
async function isUaFanOutDuplicate(sql, userAgent) {
  if (!userAgent) return false;
  const rows = await sql`
    select count(distinct ip_address) as cnt
    from page_views
    where user_agent = ${userAgent}
      and viewed_at > now() - interval '10 minutes'
  `;
  return rows.length > 0 && Number(rows[0].cnt) >= 2;
}

async function logVisit(env, page, path, geo, userAgent) {
  try {
    const sql = neon(env.DATABASE_URL);
    if (await isCrossCountryUaDuplicate(sql, userAgent, geo.country)) return;
    if (await isUaFanOutDuplicate(sql, userAgent)) return;

    // Same-IP-within-5-seconds dedup used to be a SELECT-then-INSERT check
    // here (isBurstDuplicate). Confirmed racy in production 2026-09-14: two
    // requests from the same IP 116ms apart both landed, because both ran
    // their "any row in the last 5 seconds?" check before either one's
    // insert had committed — a plain check-then-act race under concurrent
    // requests, which this file's traffic patterns hit often enough to
    // matter. Replaced with ip_time_bucket (migration 036): a plain text
    // column set here, not DB-generated (Postgres rejected extract(epoch
    // from timestamptz) as non-immutable for a generated column), computed
    // as `${ip}:${5-second window number}` and enforced via a partial
    // unique index + ON CONFLICT DO NOTHING. That makes the same-IP/5-second
    // dedup atomic at the database level instead of racing two separate
    // queries against each other.
    const ipTimeBucket = geo.ip ? `${geo.ip}:${Math.floor(Date.now() / 5000)}` : null;

    await sql`
      insert into page_views (page, path, ip_address, country, region, city, user_agent, as_org, ip_time_bucket)
      values (${page}, ${path}, ${geo.ip}, ${geo.country}, ${geo.region}, ${geo.city}, ${userAgent}, ${geo.asOrg}, ${ipTimeBucket})
      on conflict (ip_time_bucket) where ip_time_bucket is not null do nothing
    `;
  } catch (e) {
    // Swallow — visit tracking must never surface an error to the visitor.
  }
}
