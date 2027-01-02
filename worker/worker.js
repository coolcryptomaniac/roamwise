/* ============================================================================
   RoamWise Cloudflare Worker — SINGLE entry point.
   ============================================================================
   Cloudflare runs exactly ONE `main` file (see wrangler.toml) with ONE
   `export default` object (fetch + scheduled). That constraint is real and
   this file is the only one in worker/ allowed to have that default export.

   It does NOT mean the route logic all has to live in this one file, though.
   This project's wrangler.toml already points `main` at a file using
   `export default { fetch, scheduled }` — that's Cloudflare's "modules"
   Worker format, which wrangler bundles with esbuild before upload, and that
   format supports real ES `import`/`export` between files same as Node.
   Route handlers live in worker/handlers/*.js (one file per route) and
   shared HTTP helpers live in worker/lib/http.js; this file just wires them
   together — a routing table plus the fetch()/scheduled() dispatch.

   (An earlier version genuinely broke, but not because imports don't work:
   it split cron logic into a *second* file, events-refresh.js, that had its
   *own* `export default { fetch, scheduled }` — a second, competing entry
   point. wrangler.toml's `main` only points at worker.js, so Cloudflare
   never ran that second file's scheduled() at all — silently, no error. The
   fix isn't "never split files", it's "only worker.js may export default";
   every other file — handlers/*.js and lib/http.js — exports plain named
   functions that get imported IN to worker.js's single fetch()/scheduled(),
   never a competing entry point of their own. See worker/handlers/events.js
   for where refreshEvents() now lives as a plain named export.)

   Routes:
     GET  /health              is it alive               -> handlers/health.js
     POST /ai                  AI proxy, keeps key OFF the browser -> handlers/ai.js
     GET  /news                cached travel-tech feed    -> handlers/news.js
     GET  /events               cached events (weekly refreshed) -> handlers/events.js
     GET  /events/refresh      force a refresh (token-protected) -> handlers/events.js
     GET  /geo                 geocoding proxy            -> handlers/geo.js
     GET  /live                live weather, disaster alerts, road advisories, metered traffic -> handlers/live.js
     GET  /live/forecast       Open-Meteo-shaped forecast from MET Norway -> handlers/live.js
     GET  /leads                partner lead finder        -> handlers/leads.js
     POST /cashfree/order              create a Cashfree order (secrets stay server-side) -> handlers/cashfree.js
     GET  /cashfree/order/:id/status   confirm order_status with Cashfree     -> handlers/cashfree.js
     GET  /shop/catalogue              public merchandise catalogue (no prices accepted from clients) -> handlers/shop-order.js
     POST /shop/staff/catalogue        team-only staff merch range for an active team member (idToken) -> handlers/shop-order.js
     POST /shop/quote | /shop/order    server-priced merchandise quote / order (Cashfree or direct UPI) -> handlers/shop-order.js
     GET  /shop/pin/:pin               PIN code -> town/city + state for checkout autofill (edge-cached) -> lib/shop-pin.js
     GET  /shop/feed.xml               product feed for Google Merchant Center / Meta catalogue -> lib/shop-feed.js
     POST /shop/request                custom-design / bulk-order request (multipart) -> lib/shop-requests.js
     POST /shop/click                  anonymous product click counter for on-site "Popular now" -> lib/shop-engine.js
     GET  /shop/order/:id/status       buyer status (order token); verifies Cashfree before marking paid
     POST /shop/orders/mine            buyer's orders: signed-in account, or order number + mobile
     GET  /shop/invoice?o=&k=&t=       buyer's GST invoice / credit note (signed link) -> handlers/shop-order.js
     GET  /shop/referrers/report?r=&t= founder's monthly report for a shop referral link (signed link) -> lib/shop-referrers.js
     POST /shop/cashfree/webhook       signed Cashfree callback for shop orders
     POST /partner/cashfree/order      confirmed direct-stay checkout          -> handlers/partner-cashfree.js
     POST /partner/self-list           MOU-signed host auto-checks + enquiry-only listing -> handlers/partner-self-list.js
     GET  /partner/cashfree/order/:bookingId/status  verify and persist paid stay -> handlers/partner-cashfree.js
     POST /push/send                   admin-only: send an FCM push to one user -> handlers/push.js
     POST /admin/creator/ig-rating     admin-only: rate a creator from Instagram Business Discovery -> handlers/creator-rating.js
     POST /admin/creator/public-check  admin-only: YouTube Data API numbers + web footprint links -> handlers/creator-public-check.js
     POST /nomad/advise                public: Workers AI explains Nomad Match picks (cached, capped) -> handlers/nomad-ai.js
     GET  /admin/people/money, POST /admin/users/identity   admin-only: Creator Circle + money profiles, fill in missing emails -> handlers/people-admin.js
     GET  /admin/ledger, POST /admin/ledger/run   admin-only read-only company ledger -> handlers/company-ledger.js
     GET  /admin/shop/kpis              admin-only shop revenue, cost and profit per order -> handlers/company-ledger.js + lib/shop-kpi.js
     GET/POST /admin/shop/referrers     admin-only shop sales links list (private R2) -> lib/shop-referrers.js
     POST /admin/ai-ca/review          admin-only redacted finance/compliance review -> handlers/ai-ca.js
     POST /admin/invoices/sweep        admin-only: issue invoices for paid orders with none yet -> handlers/invoices.js
     POST /admin/advisory-alerts/run   admin-only: advisory alerts + team digest (dry-run default) -> handlers/advisory-alerts.js
     GET  /exit/check, POST /exit/submit, /admin/exit/*   invite-only encrypted exit feedback (24 h, one use) -> handlers/exit-feedback.js
     POST /b2b/mou-signed              public, token-gated: a partner's MOU signature recorded on its B2B deal -> handlers/b2b-mou.js
     GET  /home/daily                  today's home page feed (rotated curated stays + advisories in force) -> handlers/home-daily.js

   Cron: runs daily; refreshes news every run, events once a week (Mondays).

   DEPLOYING THIS IS OPTIONAL. RoamWise works fully without it — rw-config.js
   decides whether the app talks to the Worker at all.
   ========================================================================= */

import { handleCreators, runCreatorAutoCredit } from './lib/shop-creators.js';
import { handleAtelier } from './lib/shop-atelier.js';
import { handleArtInbox as handleArtDrop } from './handlers/art-inbox.js';
import { CORS, json } from './lib/http.js';
import { handleDesignCatalogue } from './handlers/design-catalogue.js';
import { handleTuskWebSearch } from './handlers/tusk-web-search.js';
import { handleTrekMarketplace } from './handlers/treks-marketplace.js';
import { createStayOrder, stayOrderStatus, handleStayCashfreeWebhook, stayRates, stayQuote, stayRatesKey } from './handlers/stay-cashfree.js';
import { handleStayDecide, runStayDeadlines, handleStayArrived, runStayHandovers } from './handlers/stay-lifecycle.js';
import { sendMail } from './lib/mailer.js';
import { handleWallet, runWalletReleases } from './handlers/wallet.js';
import { handleCompanyLedger, runCompanyLedger } from './handlers/company-ledger.js';
import { handleReferral, runReferralRewards } from './handlers/referrals.js';
import { handleContests, runContests } from './handlers/contests.js';
import { handleEarnings } from './handlers/earnings.js';
import { handlePayrun, runMonthlyPayrun } from './handlers/payrun.js';
import { handlePeopleAdmin } from './handlers/people-admin.js';
import { creditPacks, createCreditOrder, creditOrderStatus, handleCreditWebhook, runCreditExpiry } from './handlers/credit-packs.js';
import { createTripOrder, redeemVoucher } from './handlers/trip-wallet.js';
import { runPartnerPayouts, handlePayoutMark, handlePayoutAdmin, handlePayeeSubmit } from './handlers/stay-finance.js';
import { handleOnboard, runOnboardingAI } from './handlers/onboard.js';
import { handleOnboardPay, runOnboardingDaily } from './handlers/onboard-pay.js';
import { runOnboardingErasure } from './handlers/onboard-erase.js';
import { handleOnboardAdmin } from './handlers/onboard-admin.js';
import { handleExitFeedback } from './handlers/exit-feedback.js';
import { handlePromos } from './handlers/promos.js';
import { handlePartnerPlan, runPartnerPlansDaily } from './handlers/partner-plan.js';
import { handlePartnerMedia } from './handlers/partner-media.js';
import { handlePartnerPayout } from './handlers/partner-payout.js';
import { handleStayAvailability, runCalendarWatch } from './handlers/stay-availability.js';
import { handlePartnerAutoApprove, runPartnerAutoApprove } from './handlers/partner-auto-approve.js';
import { handleDirectPay, runDirectPayDaily } from './handlers/direct-pay.js';
import { handleStayRescue, runStayEscalations } from './handlers/stay-rescue.js';
import { handleCaptcha } from './handlers/captcha.js';
import { handleBooksDownload, runMonthlyBooks } from './handlers/stay-books.js';
import { handleAutopilot, runAutopilot } from './handlers/autopilot.js';
import { runKvBackup, handleMediaGet } from './lib/records.js';
import { handleShopCatalog } from './handlers/shop-catalog-admin.js';
import { handleSupport } from './handlers/support.js';
import { handleTeam } from './handlers/team-portal.js';
import { requireAdmin } from './handlers/push.js';
import { handleReferrersAdmin } from './lib/shop-referrers.js';
import { handleArtInbox } from './lib/shop-art-inbox.js';
import { parseServiceAccount } from './lib/service-account.js';
import { handleShopDecide, runShopRefundCron } from './handlers/shop-order.js';
import { handleAgentMail } from './handlers/agentmail-outreach.js';
import {handleCreatorAutopilot,runCreatorAutopilot} from './handlers/creator-autopilot.js';
import { handleHealth } from './handlers/health.js';
import { handleOpenAIAppsChallenge } from './lib/openai-apps-challenge.js';
import { handleRateCard } from './handlers/sarvam-rate-card.js';
import { handleSarvamStartup } from './handlers/sarvam-startup.js';
export { SarvamStartupBudget } from './lib/sarvam-startup-budget.js';
import { handleSarvamVoice } from './handlers/sarvam-voice.js';
import { handlePahariVoice, pahariVoiceStatus } from './handlers/pahari-voice.js';
import { handleAI } from './handlers/ai.js';
import { handleBasicAI } from './handlers/basic-ai.js';
export { CinemaChat } from './lib/cinema-chat.js'; // premiere-night chat rooms
export { BasicAIQuota } from './lib/basic-ai-quota.js';
export { AICreditAccount, AICreditBudget } from './lib/ai-credit-ledger.js';
import { handleAICredits } from './handlers/ai-credits.js';
import { handleTuskMcp } from './handlers/tusk-mcp.js';
import { handleRoamwiseMcp, handleRoamwiseDiscovery } from './handlers/roamwise-discovery.js';
import { handleTuskCapabilities, handleTuskOpenApi } from './handlers/tusk-partner.js';
import { handlePublicDisplayCache } from './handlers/public-cache.js';
import { syncApprovedPublicTargets } from './lib/public-display-sync.js';
import { recordTuskDailyReview } from './lib/tusk-daily-review.js';
import { handleKala } from './handlers/kala.js';
import { handleTuskReport, handleTuskReports } from './handlers/tusk-report.js';
import { handleTuskLearnedGet, handleTuskLearnedPost, handleTuskLearnedDrop } from './handlers/tusk-learned.js';
import { handleTuskCurated } from './handlers/tusk-curated.js';
import { abuseGuard, aiGuard } from './lib/rate-limit.js';
import { refreshNews, handleNews } from './handlers/news.js';
import { refreshEvents, handleEvents, handleEventsRefresh } from './handlers/events.js';
import { handleGeo } from './handlers/geo.js';
import { handleLive, refreshLiveAlerts } from './handlers/live.js';
import { handleLeads } from './handlers/leads.js';
import { createCashfreeHandlers } from './handlers/cashfree.js';
import { cashfreeTransportFetch } from './lib/cashfree-transport.js';
import { handlePartnerCashfreeOrder, handlePartnerCashfreeStatus } from './handlers/partner-cashfree.js';
import { handlePushSend } from './handlers/push.js';
import { handleNotificationDispatch, runNotificationDispatch } from './handlers/notification-dispatch.js';
import { handleNearPush, runNearPush } from './handlers/near-push.js';
import { handleMatch } from './handlers/match-swipe.js';
import { handleI18n, runI18nCron } from './handlers/i18n.js';
import { handleAff } from './handlers/aff.js';
import { handleVibeEvents } from './handlers/vibe-events.js';
import { handleCreatorRating } from './handlers/creator-rating.js';
import { handleCreatorPublicCheck } from './handlers/creator-public-check.js';
import { handleNomadAdvise } from './handlers/nomad-ai.js';
import { handleBusiness } from './handlers/business.js';
import { handleAICAReview } from './handlers/ai-ca.js';
import { handlePaymentEvent } from './handlers/payment-events.js';
import { handleBookingCashfreeWebhook } from './handlers/booking-cashfree-webhook.js';
import { createMusicHandlers } from './handlers/music-order.js';
import { handleScreening } from './handlers/screening.js';
import { handleCinema } from './handlers/cinema.js';
import { handleStay } from './handlers/stay-ledger.js';
import { handleInvoiceSweep, runInvoiceSweepCron } from './handlers/invoices.js';
import { handleBot, botDeps } from './handlers/bot.js';
import { handleReminders, runInactivityReminders } from './handlers/reminders.js';
import { handleTripNotify, runTripNotifications } from './handlers/trip-notify.js';
import { handleGroup, runGroupPots } from './handlers/group-pot.js';
import { runPartnerInform, handlePartnerUnsubscribe } from './handlers/partner-inform.js';
import { handleStayLead, purgeOldStayLeads } from './handlers/stay-lead.js';
import { handleCorporateLead, purgeOldCorporateLeads } from './handlers/corporate-lead.js';
import { handlePartnerSelfList } from './handlers/partner-self-list.js';
import { sendAdminDigest } from './handlers/bot-admin.js';
import { handleAdvisoryAlerts, runAdvisoryAlerts } from './handlers/advisory-alerts.js';
import { handleTripAlertEmail, runTripAlertEmails, previewTripAlertEmails } from './handlers/trip-alert-email.js';
import { runDiscoveryDrafts } from './handlers/discovery-drafts.js';
import { createShopHandlers } from './handlers/shop-order.js';
import { runShopEngineCron, handleShopClick, handleShopArt, catalogueFor as shopCatalogueFor } from './lib/shop-engine.js';
import { handleShopRequest, handleShopRequestArt } from './lib/shop-requests.js';
import { runQikinkAutosetup, qikinkStatus } from './lib/qikink-autosetup.js';
import { buildFeed, feedResponse } from './lib/shop-feed.js';
import { handleShopPin } from './lib/shop-pin.js';
import { overLimit, sha256Hex } from './lib/rate-limit.js';
import { SHOP_CATALOGUE } from './lib/shop-catalogue.js';
import { handleMouSigned } from './handlers/b2b-mou.js';
import { refreshHomeDaily, handleHomeDaily } from './handlers/home-daily.js';

// Only Cashfree PG calls use this diagnostic transport. The actual order,
// identity and entitlement rules stay inside handlers/cashfree.js unchanged.
const { handleCashfreeOrder, handleCashfreeOrderStatus, handleBhaktiAccess } = createCashfreeHandlers({
  request:cashfreeTransportFetch
});

// Merchandise checkout: Cashfree calls go through the same diagnostic transport; nothing else is shared.
import { handleShopCode, handleShopGift, handleShopAdminCodes } from './lib/shop-discount.js';
import { handleCapitalAdmin, runCapitalGuard } from './lib/capital-guard.js';
import { handleShopPersonal } from './lib/shop-personal.js';
import { blanksFor } from './lib/qikink-autosetup.js';
import { SHOP_ENGINE_BLANKS } from './lib/shop-engine-blanks.js';
import { handleRoad } from './handlers/road.js';
const { staffFromToken, handleShopCatalogue, handleShopStaffCatalogue, handleShopQuote, handleShopOrder, handleShopStatus, handleShopWebhook, runShopFulfilmentCron, handleShopQikinkRetry, handleShopMyOrders, handleShopInvoice, handleShopPersonalDecide, handleShopReferrerReport } = createShopHandlers({
  fetchImpl: (url, options) => cashfreeTransportFetch(url, options)
});

// Music store (paid downloads + film licences): Cashfree calls use the same diagnostic transport; nothing else is shared.
const { handleMusicCatalogue, handleMusicOrder, handleMusicStatus, handleMusicDownload, handleMusicLicence, handleMusicWebhook } = createMusicHandlers({
  fetchImpl: (url, options) => cashfreeTransportFetch(url, options)
});

/* ------------------------------------------------------------------ router */
export default {
  async fetch(request, env, ctx){
    // Isolated server-to-server routes: do not inherit the public API's CORS.
    const businessPath = new URL(request.url).pathname.match(/^\/v1\/business\/([^/]+)$/);
    if(businessPath) return handleBusiness(request, env, businessPath[1]);
    if(new URL(request.url).pathname === '/admin/agentmail/outreach') return handleAgentMail(request, env);
    if(new URL(request.url).pathname === '/admin/creator-autopilot') return handleCreatorAutopilot(request,env);
    if(request.method === 'OPTIONS') return new Response(null, { headers: { ...CORS, 'Access-Control-Max-Age': '7200' } }); // browsers ask once, not before every call
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/+|\/+$/g, '');

    if(path === 'health') return handleHealth(env);
    if(path === 'promos') return handlePromos(request, env, ctx);   // homepage Spotlight banner, edge-cached 5 min
    if(path === 'design/catalogue') return handleDesignCatalogue(request,env);
    // Public plugin-domain challenge must return bare text, not a JSON 404.
    if(path === '.well-known/openai-apps-challenge') return handleOpenAIAppsChallenge(request,env);
    if(path === 'tusk/capabilities') return handleTuskCapabilities(request);
    if(path === 'tusk/mcp' && request.method !== 'OPTIONS') return handleTuskMcp(request,env);
    if(path === 'tusk/openapi.json') return handleTuskOpenApi(request);
    { const m=/^public-cache\/(destinations|publicProperties|publicCreators|publicExperiences)\/([A-Za-z0-9_-]{1,100})$/.exec(path); if(m) return handlePublicDisplayCache(request,env,m[1],m[2]); }
    if(path.startsWith('admin/sarvam/rate-card/')) return handleRateCard(request, env, path);
    if(path.startsWith('voice/sarvam/startup/')) return handleSarvamStartup(request, env, path);
    if(path === 'voice/sarvam/byok' && request.method === 'POST') return handleSarvamVoice(request);
    // Server-to-server endpoint; no public CORS or booking confirmation until atomic persistence is integrated.
    if(path === 'booking/cashfree/webhook') return handleBookingCashfreeWebhook(request, env);
    // Server-to-server music-store webhook: signature-checked inside the handler, so it sits before the browser abuse guard.
    if(path === 'music/cashfree/webhook') return handleMusicWebhook(request, env);
    // Film and song streams: every request carries a 3-hour signed link, and players fetch many byte ranges, so it sits before the flood guard.
    if(path.startsWith('screen/stream/')) return handleScreening(request, env, path);
    // Paid cinema: Cashfree callback (signature-checked) and encrypted video pieces with a signed link; both sit before the flood guard.
    if(path === 'cinema/cashfree/webhook' || path.startsWith('cinema/hls/')) return handleCinema(request, env, path, ctx);
    // Signed server-to-server Cashfree callback for shop orders; never IP-throttled so a real payment is not dropped.
    if(path === 'shop/cashfree/webhook') return handleShopWebhook(request, env);
    if(path === 'stays/cashfree/webhook') return handleStayCashfreeWebhook(request, env);
    if(path.indexOf('group/') === 0) return handleGroup(request, env, path);
    if(path === 'credit/cashfree/webhook') return handleCreditWebhook(request, env);
    if(path === 'treks/cashfree/webhook') return handleTrekMarketplace(request, env, path);
    if(path === 'onboard/cashfree/webhook') return handleOnboardPay(request, env, path);
    if(path === 'partner/plan/cashfree/webhook') return handlePartnerPlan(request, env, path);
    if(path === 'directpay/cashfree/webhook') return handleDirectPay(request, env, path);
    if((path === 'featured' || path.startsWith('media/f/')) && request.method === 'GET') return handleDirectPay(request, env, path);   // home-page Featured strip + card photos
    if(path.startsWith('media/p/') && request.method === 'GET') return handlePartnerMedia(request, env, path);   // public property photos/videos

    /* Flood / per-route limits and body-size cap (additive; see lib/rate-limit.js). */
    const refused = await abuseGuard(request, path);
    if(refused) return json({ error: refused.error }, refused.status);

    // Public, read-only AI discovery: same catalog for MCP and REST.
    if(path === 'mcp') return handleRoamwiseMcp(request,env,{stayQuote,shopQuote:handleShopQuote,shopCatalogue:handleShopCatalogue,stayLead:(r,e)=>handleStayLead(r,e)});
    if(path === 'v1/discovery/search' || path === 'v1/discovery/capabilities' || path === 'v1/discovery/openapi.json' || /^v1\/discovery\/items\/[a-z0-9-]{1,80}$/.test(path)) return handleRoamwiseDiscovery(request, path);

    if(path.startsWith('treks/')) return handleTrekMarketplace(request, env, path);

    if(path === 'screen/catalogue' || path === 'screen/pass') return handleScreening(request, env, path);
    if(path.startsWith('cinema/')) return handleCinema(request, env, path, ctx);
    if(path === 'music/catalogue' && request.method === 'GET') return handleMusicCatalogue(request, env);
    if(path === 'music/order' && request.method === 'POST') return handleMusicOrder(request, env);
    { const m = /^music\/(order|download|licence)\/([^/]+)(?:\/status)?$/.exec(path);
      if(m && request.method === 'GET'){
        if(m[1] === 'order' && /\/status$/.test(path)) return handleMusicStatus(request, env, m[2]);
        if(m[1] === 'download') return handleMusicDownload(request, env, m[2]);
        if(m[1] === 'licence') return handleMusicLicence(request, env, m[2]);
      } }

    if(path === 'tusk/search'){
      // Existing abuseGuard runs above. Bound search cost by per-IP AI guard
      // plus an explicitly disabled-by-default paid provider switch.
      if(await aiGuard(request)) return json({error:'Search rate limit reached.'},429);
      return handleTuskWebSearch(request,env);
    }
    if(path === 'ai/basic') return handleBasicAI(request,env);
    if(path.startsWith('ai/credits/')) return handleAICredits(request,env,path);
    if(path === 'ai' && request.method === 'POST'){
      if(await aiGuard(request))
        return json({ error: 'Too many requests — try again in a minute.' }, 429);
      return handleAI(request, env);
    }

    if(path === 'kala/chat') return handleKala(request, env, path);

    if(path === 'tusk/report' && request.method === 'POST') return handleTuskReport(request, env);
    if(path === 'tusk/reports' && request.method === 'GET') return handleTuskReports(request, env);
    if(path === 'tusk/curated' && request.method === 'GET') return handleTuskCurated(request, env);
    if(path === 'tusk/learned' && request.method === 'GET') return handleTuskLearnedGet(request, env);
    if(path === 'tusk/learned' && request.method === 'POST') return handleTuskLearnedPost(request, env);
    if(path === 'tusk/learned/drop' && request.method === 'POST') return handleTuskLearnedDrop(request, env);
    if(path.startsWith('art/inbox/')) return handleArtDrop(request, env, path);

    if(path === 'road/times' || path === 'road/featured' || path === 'creator/brief') return handleRoad(request, env, path);   // Mappls road times (© MAPPLS shown with them)
    if(path === 'geo') return handleGeo(request, env, ctx);
    if(path === 'live' || path === 'live/forecast' || path === 'live/route' || path === 'live/nearby') return handleLive(request, env, ctx);

    if(path === 'leads') return handleLeads(request, env, ctx);

    if(path === 'news') return handleNews(request, env, ctx);

    if(path === 'events') return handleEvents(request, env, ctx);

    if(path === 'home/daily') return handleHomeDaily(request, env, ctx);

    if(path === 'b2b/mou-signed') return handleMouSigned(request, env);

    if(path === 'events/refresh') return handleEventsRefresh(request, env);

    if(path === 'stays/rates' && request.method === 'GET') return stayRates(request, env);
    if(path === 'stays/rates-key' && request.method === 'GET') return stayRatesKey(request, env);
    if(path === 'stays/decide' && request.method === 'GET') return handleStayDecide(request, env);
    if(path === 'shop/decide' && request.method === 'GET') return handleShopDecide(request, env);
    if(path === 'wallet' || /^wallet\/(keep|bank|link)$/.test(path)) return handleWallet(request, env, path);
    if(path === 'referral/me' || path === 'referral/claim' || path === 'referral/welcome') return handleReferral(request, env, path);
    if(path === 'contests' || path === 'contests/enter' || path === 'contests/vote' || path === 'admin/contests') return handleContests(request, env, path);
    if(path === 'admin/people/money' || path === 'admin/people/circle-config' || path === 'admin/users/identity') return handlePeopleAdmin(request, env, path); // Creator Circle + money profiles, missing-email lookup
    if(path === 'earnings/payee' || path === 'admin/payrun' || path.startsWith('admin/payrun/')) return handlePayrun(request, env, path);
    if(path === 'earnings/me' || path === 'admin/earnings' || path === 'admin/earnings/add' || path === 'admin/earnings/paid') return handleEarnings(request, env, path);
    if(path === 'credit/packs' && request.method === 'GET') return creditPacks(request, env);
    if(path === 'wallet/topup' && request.method === 'POST') return createTripOrder(request, env, 'topup');
    if(path === 'vouchers/buy' && request.method === 'POST') return createTripOrder(request, env, 'voucher');
    if(path === 'vouchers/redeem') return redeemVoucher(request, env);
    if(path === 'payouts/mark' && request.method === 'GET') return handlePayoutMark(request, env);
    if(path === 'payees/submit') return handlePayeeSubmit(request, env);
    if(path === 'books/download' && request.method === 'GET') return handleBooksDownload(request, env);
    if(path.startsWith('media/r2/') && request.method === 'GET') return handleMediaGet(request, env, '/' + path);
    if(path === 'team/certificate' || path === 'continuity/checkin' || path === 'autopilot/heartbeat' || path === 'admin/autopilot' || path.startsWith('admin/autopilot/')) return handleAutopilot(request, env, path); // ops autopilot + certificates
    if(path.startsWith('team/')) return handleTeam(request, env, path, {
      isAdmin: async (req, e) => { try { const r = await requireAdmin(req, e, parseServiceAccount(e).project_id); return !r.error; } catch (_) { return false; } } });
    if(path === 'admin/payees' || path === 'admin/payouts' || path === 'admin/stays/net') return handlePayoutAdmin(request, env, path,
      async (req, e) => { try { const r = await requireAdmin(req, e, parseServiceAccount(e).project_id); return !r.error; } catch (_) { return false; } });
    if(path === 'credit/checkout' && request.method === 'POST') return createCreditOrder(request, env);
    if(path.startsWith('credit/order/') && request.method === 'GET') return creditOrderStatus(request, env, path.slice(13));
    if(path === 'stays/quote' && request.method === 'POST') return stayQuote(request, env);
    if(path === 'stays/checkout' && request.method === 'POST') return createStayOrder(request,env);
    const stayCfStatus=path.match(/^stays\/status\/(rwstay_[a-f0-9]{32})$/);
    if(stayCfStatus && request.method === 'GET') return stayOrderStatus(request,env,stayCfStatus[1]);
    if(path === 'cashfree/order' && request.method === 'POST') return handleCashfreeOrder(request, env);
    if(path === 'bhakti/access' && request.method === 'GET') return handleBhaktiAccess(request, env);
    if(path === 'bhakti/order' && request.method === 'POST') return handleCashfreeOrder(request, env, true);
    const bhaktiStatus=path.match(/^bhakti\/order\/([^/]+)\/status$/);
    if(bhaktiStatus && request.method === 'GET')return handleCashfreeOrderStatus(request,env,bhaktiStatus[1],true);
    if(path === 'payment-events' && request.method === 'POST') return handlePaymentEvent(request, env);

    if(path === 'shop/concepts' || path === 'shop/vote' || path.startsWith('shop/admin/products') || path === 'shop/admin/product') return handleShopCatalog(request, env, path, {
      isAdmin: async (req, e) => { try { const r = await requireAdmin(req, e, parseServiceAccount(e).project_id); return !r.error; } catch (_) { return false; } } });
    if(path.startsWith('support/')) return handleSupport(request, env, path);
    if(path === 'shop/catalogue' && request.method === 'GET') return handleShopCatalogue(request, env);
    if(path === 'shop/staff/catalogue' && request.method === 'POST') return handleShopStaffCatalogue(request, env); // team-only range (lib/shop-staff.js)
    if(path === 'shop/quote' && request.method === 'POST') return handleShopQuote(request, env);
    if(path === 'shop/referrers/report' && request.method === 'GET') return handleShopReferrerReport(request, env); // founder's signed referral-link report
    if(path === 'admin/shop/referrers') return handleReferrersAdmin(request, env, { cors: CORS, // admin page: add/edit shop sales links
      isAdmin: async (req, e) => { try { const r = await requireAdmin(req, e, parseServiceAccount(e).project_id); return !r.error; } catch (_) { return false; } } });
    const shopPin=path.match(/^shop\/pin\/(\d{6})$/);
    if(shopPin && request.method === 'GET') return handleShopPin(request, env, shopPin[1]);
    if(path === 'shop/feed.xml' && request.method === 'GET') return feedResponse(buildFeed(await shopCatalogueFor(env, SHOP_CATALOGUE)));
    if(path === 'shop/engine/art' && request.method === 'POST') return handleShopArt(request, env);
    if(path === 'shop/admin/art') return handleArtInbox(request, env,
      async (req, e) => { try { const r = await requireAdmin(req, e, parseServiceAccount(e).project_id); return !r.error; } catch (_) { return false; } });
    if(path === 'shop/qikink/status' && request.method === 'GET') return json(await qikinkStatus(env));
    if(path === 'shop/qikink/retry' && request.method === 'GET') return handleShopQikinkRetry(request, env);
    if(path === 'shop/click' && request.method === 'POST') return handleShopClick(request, env, SHOP_CATALOGUE, { overLimit, hash: sha256Hex });
    if(path === 'shop/request') return handleShopRequest(request, env, { overLimit, hash: sha256Hex });
    if(path === 'shop/request-art' && request.method === 'GET') return handleShopRequestArt(request, env);
    if(path === 'shop/order' && request.method === 'POST') return handleShopOrder(request, env);
    if(path === 'shop/orders/mine') return handleShopMyOrders(request, env);
    if(path === 'shop/invoice' && request.method === 'GET') return handleShopInvoice(request, env);
    if(path === 'shop/code' && request.method === 'GET') return handleShopCode(request, env);
    if(path === 'shop/code/new' && (request.method === 'GET' || request.method === 'POST')) return handleShopGift(request, env);
    if(path === 'admin/capital') return handleCapitalAdmin(request, env,
      async (req, e) => { try { const r = await requireAdmin(req, e, parseServiceAccount(e).project_id); return !r.error; } catch (_) { return false; } });
    if(path === 'shop/admin/codes') return handleShopAdminCodes(request, env,
      async (req, e) => { try { const r = await requireAdmin(req, e, parseServiceAccount(e).project_id); return !r.error; } catch (_) { return false; } });
    if(path.startsWith('shop/atelier/')) return handleAtelier(request, env, path);
    if(path.startsWith('shop/creators/')) return handleCreators(request, env, path);
    if(path === 'shop/personal' && request.method === 'POST') return handleShopPersonal(request, env, { overLimit, hash: sha256Hex, blanks: (e) => blanksFor(e, SHOP_ENGINE_BLANKS), staffOf: (e, t) => staffFromToken(e, t) });
    if(path === 'shop/personal/decide' && request.method === 'GET') return handleShopPersonalDecide(request, env);
    const shopStatus = path.match(/^shop\/order\/([^/]+)\/status$/);
    if(shopStatus && request.method === 'GET') return handleShopStatus(request, env, shopStatus[1]);

    if(path === 'partner/cashfree/order' && request.method === 'POST') return handlePartnerCashfreeOrder(request, env);

    const partnerCfStatus = path.match(/^partner\/cashfree\/order\/([^/]+)\/status$/);
    if(partnerCfStatus && request.method === 'GET') return handlePartnerCashfreeStatus(request, env, partnerCfStatus[1]);

    const cfStatus = path.match(/^cashfree\/order\/([^/]+)\/status$/);
    if(cfStatus && request.method === 'GET') return handleCashfreeOrderStatus(request, env, cfStatus[1]);

    // Exact stay lead route must precede the generic stay ledger prefix.
    if(path === 'stay/lead') return handleStayLead(request, env);
    if(path === 'corporate/lead') return env.CORPORATE_INTAKE_ENABLED==='true'?handleCorporateLead(request,env):json({error:'intake_disabled'},503);
    if(path.indexOf('stay/') === 0) return handleStay(request, env, path);

    if(path.indexOf('bot/') === 0) return handleBot(request, env, path);

    if(path === 'push/send' && request.method === 'POST') return handlePushSend(request, env);
    if(path === 'push/near') return handleNearPush(request, env);
    if(path.startsWith('i18n/')) return handleI18n(request, env, path);
    if(path.startsWith('aff/')) return handleAff(request, env, path, ctx);   // partner-offer counters and switches (anonymous totals)
    if(path === 'vibe/event' || path === 'vibe/stats') return handleVibeEvents(request, env, path, ctx);   // Vibe Match learning counters (anonymous totals)
    if(path === 'voice/pahari/status') return json(await pahariVoiceStatus(env));
    if(path === 'voice/pahari') return handlePahariVoice(request, env);
    if(path === 'match/me' || path === 'match/names' || path === 'match/deck' || path === 'match/swipe' || path === 'match/report') return handleMatch(request, env, path);
    if(path === 'exit/check' || path === 'exit/submit' || path.startsWith('admin/exit/')) return handleExitFeedback(request, env, path);   // invite-only encrypted exit feedback
    if(path === 'admin/notifications/run') return handleNotificationDispatch(request, env);

    if(path === 'email/unsubscribe' || path === 'admin/reminders/run') return handleReminders(request, env, path);
    if(path === 'partners/unsubscribe' && (request.method === 'GET' || request.method === 'POST')) return handlePartnerUnsubscribe(request, env);

    if(path === 'admin/trip-notify/run') return handleTripNotify(request, env);

    if(path === 'admin/advisory-alerts/run') return handleAdvisoryAlerts(request, env);
    if(path === 'travel-alerts/settings' || path === 'travel-alerts/unsubscribe') return handleTripAlertEmail(request, env, path);
    if(path === 'admin/travel-alerts/preview') return previewTripAlertEmails(request, env);

    if(path === 'partner/self-list') return handlePartnerSelfList(request, env);
    /* Stay partners: paid plan checkout, photo/video uploads, payout details (partner-plan/-media/-payout.js). */
    if(path.startsWith('partner/plan/')) return handlePartnerPlan(request, env, path);
    if(path === 'partner/media' || path.startsWith('partner/media/')) return handlePartnerMedia(request, env, path);
    if(path === 'partner/payout') return handlePartnerPayout(request, env);
    /* Instant booking: calendars in, RoamWise's calendar out, live availability (stay-availability.js). */
    if(path === 'partner/go-live' || path === 'admin/auto-approve') return handlePartnerAutoApprove(request, env, path);
    if(path === 'partner/calendar' || path === 'partner/calendar/block' || path === 'partner/calendar/unblock' || path === 'admin/channel-managers' || path === 'admin/stay-calendar' || path === 'stays/availability' || path.startsWith('stays/ical/')) return handleStayAvailability(request, env, path);
    if(path === 'stays/arrived' && request.method === 'GET') return handleStayArrived(request, env);
    /* Featured slots and agreed payments: Cashfree checkout instead of "pay by UPI and email us" (direct-pay.js). */
    if(path.startsWith('featured/') || path === 'pay/agreed' || path === 'pay/status' || path === 'contribute' || path === 'contribute/status' || path === 'directpay/return') return handleDirectPay(request, env, path);
    if(path === 'stays/rescue' && request.method === 'GET') return handleStayRescue(request, env);
    if(path === 'captcha/challenge' || path === 'captcha/verify') return handleCaptcha(request, env, path);   // free human check for every join form
    /* Self-onboarding for every partner role (onboard/*.mjs rules; payments + refunds in onboard-pay.js). */
    if(path === 'onboard/pay' || path === 'onboard/pay/status' || path === 'onboard/refund') return handleOnboardPay(request, env, path);
    if(path === 'onboard/media' || path.startsWith('onboard/media/')) return handlePartnerMedia(request, env, path);   // portfolio, artwork and vehicle photos/videos
    if(path.startsWith('onboard/')) return handleOnboard(request, env, path);
    if(path === 'admin/onboarding' || path.startsWith('admin/onboarding/')) return handleOnboardAdmin(request, env, path);

    if(path === 'admin/ai-ca/review' && request.method === 'POST') return handleAICAReview(request, env);
    if(path === 'admin/ledger' || path === 'admin/ledger/run' || path === 'admin/shop/kpis') return handleCompanyLedger(request, env, path);

    if(path === 'admin/invoices/sweep' && request.method === 'POST') return handleInvoiceSweep(request, env);

    if(path === 'admin/creator/ig-rating' && request.method === 'POST') return handleCreatorRating(request, env);
    if(path === 'admin/creator/public-check' && request.method === 'POST') return handleCreatorPublicCheck(request, env);

    if(path === 'nomad/advise' && request.method === 'POST') return handleNomadAdvise(request, env);

    return json({ error: 'not found', try: ['/health', '/live', '/live/forecast', '/live/route', '/live/nearby', '/ai', '/news', '/events', '/geo', '/leads', '/cashfree/order', '/partner/cashfree/order', '/push/send', '/push/near', '/i18n/langs', '/i18n/dict', '/i18n/miss', '/voice/pahari', '/match/deck', '/match/me', '/match/swipe', '/match/report', '/admin/ai-ca/review', '/admin/invoices/sweep', '/admin/creator/ig-rating', '/nomad/advise', '/email/unsubscribe', '/admin/reminders/run', '/admin/trip-notify/run', '/admin/advisory-alerts/run', '/stay/enquiry', '/stay/lead', '/partner/self-list', '/stay/confirm', '/bot/telegram', '/bot/whatsapp'] }, 404);
  },

  /* ONE scheduled handler. News daily; events on Mondays only, to stay well
     inside the Ticketmaster free quota. */
  async scheduled(event, env, ctx){
    /* Hourly trigger: booking acknowledgement emails only (guests expect a prompt reply). */
    /* Every 5 minutes: the 20-minute booking timeline (reminder, call, nearby-stay rescue). One KV read when idle.
       The same trigger runs the old hourly jobs in its first slot of each hour, so the cron count stays at two. */
    if(event && event.cron === '*/5 * * * *'){
      try{ await runStayEscalations(env); }catch(e){ /* next run in 5 minutes */ }
      try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await handleCinema.cron(env); }catch(e){ /* film thank-you and premiere emails: next run in 5 minutes */ }
      if(new Date(event.scheduledTime || Date.now()).getUTCMinutes() >= 5) return;
    }
    if(event && (event.cron === '0 * * * *' || event.cron === '*/5 * * * *')){
      try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runTripNotifications(env, { mode: 'ack' }); }catch(e){ /* best-effort */ }
      /* Official disaster alerts (NDMA SACHET) + earthquakes (USGS) for GET /live: one KV write an hour. */
      try{ await refreshLiveAlerts(env); }catch(e){ /* retried next hour */ }
      /* Multilingual: translate the most-wanted missing strings (Workers AI, capped by I18N_DAILY_NEURONS). */
      try{ await runI18nCron(env); }catch(e){ /* retried next hour */ }
      /* New closures / crowds / events reach guests, followers and partners within the hour. Switches default OFF. */
      try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runAdvisoryAlerts(env, {}); }catch(e){ /* best-effort */ }
      try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runTripAlertEmails(env, { dry: false }); }catch(e){ /* retry next hour; never bypass the consent gate */ }
      /* Only explicitly approved campaigns; no legacy drafts, no unverified offers. */
      try{ if(env.NOTIFICATIONS_AUTOSEND === 'true' && env.FIREBASE_SERVICE_ACCOUNT_JSON) await runNotificationDispatch(env, { dry:false, account:false }); }catch(e){ /* best-effort */ }
      /* Paid shop orders not yet at Qikink (it was off or briefly down). No-op unless config/shop.qikinkEnabled. */
      try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runShopFulfilmentCron(env); }catch(e){ /* retried next hour */ }
      try{ await runQikinkAutosetup(env, { hourly: true }); }catch(e){ /* retried next hour */ }
      /* Paid stays nobody confirmed in time go to the guest wallet; wallet credit past its hold goes back to the bank. */
      try{ await runStayDeadlines(env); }catch(e){ /* retried next hour */ }
      /* Fair-dealing watch (dates re-sold after a host-side cancellation) and guest details to hosts 48 h before check-in. */
      try{ await runCalendarWatch(env, { sendMail: (e2, m) => sendMail(e2, m) }); }catch(e){ /* retried next hour */ }
      /* Self-listed properties that pass every check go live by themselves (PARTNER_AUTO_APPROVE). */
      try{ await runPartnerAutoApprove(env); }catch(e){ /* retried next hour */ }
      try{ await runStayHandovers(env); }catch(e){ /* retried next hour */ }
      try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runShopRefundCron(env); }catch(e){ /* retried next hour */ }
      try{ await runWalletReleases(env); }catch(e){ /* retried next hour */ }
      /* Partner net-rate payouts after acceptance, and invoice records waiting for Firestore. */
      try{ await runPartnerPayouts(env); }catch(e){ /* retried next hour */ }
      /* Monthly creator/artist/partner payouts with TDS. Does nothing while the admin switch (payrun:cfg) is off. */
      try{ await runCapitalGuard(env); }catch(e){ /* retried next hour */ }
      try{ await runMonthlyPayrun(env); }catch(e){ /* retried next hour */ }
      /* Creator Circle: commission on code orders becomes RoamWise Cash once a month, within the monthly limit. */
      try{ await runCreatorAutoCredit(env); }catch(e){ /* retried next hour */ }
      try{ await runKvBackup(env); }catch(e){ /* resumes next hour */ }
      /* Group "pay your share": pots past their deadline refund every paid member to their own wallet. */
      try{ await runGroupPots(env); }catch(e){ /* retried next hour */ }
      /* People Hub engine: perfect matches any daytime hour, routine once a day within the cap, money matters as drafts. */
      try{ await runPartnerInform(env); }catch(e){ /* retried next hour */ }
      return;
    }
    try{if(env.CREATOR_AUTOPILOT_ENABLED==='true') await runCreatorAutopilot(env);}catch(e){/* observe-only; no external sends */}
    try{
      await refreshNews(env);
      if(new Date().getUTCDay() === 1) await refreshEvents(env);
    }catch(e){ /* a cron failure must never take the Worker down */ }
    /* Founding Traveller Credit: expiry reminders, then a real refund of unused paid credit at expiry. */
    try{ await runCreditExpiry(env); }catch(e){ /* retried tomorrow */ }
    /* Self-onboarding: reminders, unpaid checkout expiry, 30-day document deadline, plan expiry, undelivered-plan refunds. */
    try{ await runOnboardingDaily(env); }catch(e){ /* retried tomorrow */ }
    try{ await runOnboardingErasure(env); }catch(e){ /* partners who asked for deletion: erased after the cooling-off period; retried tomorrow */ }
    try{ await runPartnerPlansDaily(env); }catch(e){ /* paid stay-partner plans: renewals and lapses; retried tomorrow */ }
    try{ await runDirectPayDaily(env); }catch(e){ /* Featured slots: 72 h refunds and ended slots; retried tomorrow */ }
    try{ await runOnboardingAI(env); }catch(e){ /* AI second looks + document expiry; retried tomorrow */ }
    /* 1st of the month: last month's sales, GSTR-1, payouts and margin files for the CA (signed links). */
    try{ await runMonthlyBooks(env); }catch(e){ /* retried tomorrow */ }
    try{ await runAutopilot(env); }catch(e){ /* the next daily run catches up */ }
    /* Company ledger: read-only daily snapshot of money held for guests and partners. */
    /* Referral rewards: bonus coins to both people once the friend's first paid stay is finished. Off unless REFERRALS_ENABLED. */
    try{ await runReferralRewards(env); }catch(e){ /* retried tomorrow */ }
    /* Monthly contests settle by themselves in the first days of each month (contests.js). */
    try{ await runContests(env); }catch(e){ /* retried tomorrow */ }
    /* "Near you" picks for people who switched on Suggestions near me (11:00 IST; plan sets how many a week). */
    try{ await runNearPush(env); }catch(e){ /* retried tomorrow */ }
    try{ await runCompanyLedger(env); }catch(e){ /* rebuilt tomorrow or on demand */ }
    /* Shop engine: go-live of reviewed designs, retire unsold ones, write today's promotion plan. Off unless SHOP_ENGINE_ENABLED. */
    /* Qikink autosetup: proves blank SKUs with free sandbox orders until done, so engine designs become buyable. */
    try{ await runQikinkAutosetup(env); }catch(e){ /* retried tomorrow */ }
    try{ await runShopEngineCron(env, SHOP_CATALOGUE); }catch(e){ /* retried tomorrow */ }
    /* Home page: store today's snapshot of the curated promo stays and travel advisories (one KV write a day). */
    try{ await refreshHomeDaily(env); }catch(e){ /* yesterday's snapshot keeps serving */ }
    try{ await syncApprovedPublicTargets(env); }catch(e){ /* preserve prior cache */ }
    // Daily safe Tusk audit: deterministic, read-only, no model charges or production edits.
    try{ await recordTuskDailyReview(env); }catch(e){ /* best effort */ }
    /* Invoices for any verified payment that has none (idempotent; no-op without the service account). */
    try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runInvoiceSweepCron(env); }catch(e){ /* invoicing is best-effort; the admin page can re-run it */ }
    /* Inactivity reminder emails (7+ days away). No-ops until RESEND_API_KEY + EMAIL_UNSUB_SECRET are set. */
    try{ if(env.REMINDERS_ENABLED !== 'false' && env.FIREBASE_SERVICE_ACCOUNT_JSON) await runInactivityReminders(env); }catch(e){ /* reminders are best-effort */ }
    /* Booking acknowledgements + 3-day / 1-day trip reminders. Both switches default OFF (config/tripNotifySettings). */
    try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runTripNotifications(env, { mode: 'all' }); }catch(e){ /* best-effort */ }
    /* Advisory alerts + the daily team travel-safety digest (config/tripNotifySettings switches, default OFF). */
    /* Draft shop / destination / verified-offer notifications from real content (approval still required). */
    try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runDiscoveryDrafts(env, {}); }catch(e){ /* best-effort */ }
    try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await runAdvisoryAlerts(env, { digest: true }); }catch(e){ /* best-effort */ }
    /* Only server-verified Pro expiration, never guessed entitlement changes. */
    try{ if(env.NOTIFICATIONS_AUTOSEND === 'true' && env.FIREBASE_SERVICE_ACCOUNT_JSON) await runNotificationDispatch(env, { dry:false, account:true }); }catch(e){ /* best-effort */ }
    /* Guest stay requests are kept 12 months, then deleted (see privacy.html). */
    try{ if(env.FIREBASE_SERVICE_ACCOUNT_JSON) await purgeOldStayLeads(env); }catch(e){ /* retried tomorrow */ }
    try{ if(env.CORPORATE_INTAKE_ENABLED==='true'&&env.FIREBASE_SERVICE_ACCOUNT_JSON) await purgeOldCorporateLeads(env); }catch(e){ /* retried tomorrow */ }
    /* Founder digest on Telegram/WhatsApp. Skipped unless the bot secrets and admin ids are set. */
    try{ if(env.BOT_ADMIN_TELEGRAM || env.BOT_ADMIN_WHATSAPP) await sendAdminDigest(env, botDeps(env)); }catch(e){ /* digest is best-effort */ }
  },
};
