/* worker/lib/whatsapp.js — one WhatsApp utility-template message through the WhatsApp Cloud API.
   Off unless WHATSAPP_TEMPLATES_ENABLED === 'true' and the bot's WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID are set.
   Templates must be approved in Meta Business Manager as category UTILITY, language en, with the body variables
   in the order passed here and the link as the LAST variable:
     host_confirm_request   {{1}} property {{2}} dates {{3}} minutes {{4}} confirm link
     host_confirm_reminder  {{1}} property {{2}} check-in {{3}} minutes left {{4}} confirm link
     ops_call_host          {{1}} property {{2}} check-in {{3}} host phone {{4}} confirm-for-host link
     guest_stay_options     {{1}} property {{2}} check-in {{3}} number of options {{4}} options link
     ops_qikink_wallet      {{1}} waiting orders {{2}} top-up estimate {{3}} send-now link
   Cost: a utility template is about ₹0.12 per delivered message in India (Meta, 2026), so about ₹0.35 per
   booking that needs the full reminder path; instant (calendar-confirmed) bookings send none. Never throws. */
export async function sendWhatsAppTemplate(env, to, name, params = [], link = '', fetchImpl = fetch) {
  if (!env || env.WHATSAPP_TEMPLATES_ENABLED !== 'true' || !env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) return { sent: false, reason: 'off' };
  const digits = String(to || '').replace(/[^\d]/g, '');
  const msisdn = digits.length === 10 ? '91' + digits : digits;
  if (!/^\d{11,15}$/.test(msisdn)) return { sent: false, reason: 'bad_number' };
  const vars = [...params, ...(link ? [link] : [])].map((t) => ({ type: 'text', text: String(t).slice(0, 900) }));
  try {
    const r = await fetchImpl('https://graph.facebook.com/v20.0/' + env.WHATSAPP_PHONE_NUMBER_ID + '/messages', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.WHATSAPP_TOKEN },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: msisdn, type: 'template', template: { name, language: { code: 'en' }, components: [{ type: 'body', parameters: vars }] } }) });
    return { sent: r.ok, status: r.status };
  } catch (_) { return { sent: false, reason: 'network' }; }
}
