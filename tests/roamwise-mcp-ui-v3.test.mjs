import test from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {handleRoamwiseMcp} from '../worker/handlers/roamwise-discovery.js';
import {ROAMWISE_CARDS_HTML,ROAMWISE_CARDS_URI} from '../worker/lib/roamwise-mcp-ui.js';
import {ROAMWISE_CARDS_V2_HTML,ROAMWISE_CARDS_V2_URI} from '../worker/lib/roamwise-mcp-ui-v2.js';

const call=async(method,params={})=>(await handleRoamwiseMcp(new Request('https://api.roamwise.co.in/mcp',{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:7,method,params})}),{},{})).json();

test('every card tool points at v3, is callable from the card and has status text',async()=>{
 const tools=(await call('tools/list')).result.tools.filter(t=>t._meta?.ui);
 assert.equal(tools.length,6);
 for(const t of tools){
  assert.equal(t._meta.ui.resourceUri,ROAMWISE_CARDS_URI,t.name);
  assert.deepEqual(t._meta.ui.visibility,['model','app'],t.name);
  assert.equal(t._meta['openai/outputTemplate'],ROAMWISE_CARDS_URI,t.name);
  assert.equal(t._meta['openai/widgetAccessible'],true,t.name);
  assert.ok(t._meta['openai/toolInvocation/invoking']&&t._meta['openai/toolInvocation/invoked'],t.name);
  assert.equal(t.annotations.readOnlyHint,true,t.name);
 }
});

test('v3 and frozen v2 are both readable, with the same image allow-list for both hosts',async()=>{
 for(const [uri,html] of [[ROAMWISE_CARDS_URI,ROAMWISE_CARDS_HTML],[ROAMWISE_CARDS_V2_URI,ROAMWISE_CARDS_V2_HTML]]){
  const c=(await call('resources/read',{uri})).result.contents[0];
  assert.equal(c.text,html);
  assert.equal(c.mimeType,'text/html;profile=mcp-app');
  assert.deepEqual(c._meta['openai/widgetCSP'].resource_domains,c._meta.ui.csp.resourceDomains);
  assert.deepEqual(c._meta.ui.csp.connectDomains,[]);
 }
 assert.ok((await call('resources/read',{uri:'ui://roamwise-discovery/nope.html'})).error);
});

test('v3 script parses and speaks both ChatGPT and MCP Apps',()=>{
 const code=ROAMWISE_CARDS_HTML.split('<script>')[1].split('</script>')[0];
 assert.doesNotThrow(()=>new Script(code));
 for(const s of ['openai:set_globals','callTool','sendFollowUpMessage','setWidgetState','openExternal','requestDisplayMode',
  'ui/initialize','ui/notifications/tool-input','ui/notifications/tool-result','ui/notifications/host-context-changed',
  'ui/message','ui/update-model-context','ui/request-display-mode','ui/open-link','ui/notifications/size-changed','tools/call'])
  assert.ok(code.includes(s),s);
 assert.ok(ROAMWISE_CARDS_HTML.includes('#9B1B30')&&ROAMWISE_CARDS_HTML.includes('#10162A')&&ROAMWISE_CARDS_HTML.includes('#D7A84E'));
 assert.ok(ROAMWISE_CARDS_HTML.includes('data-theme="dark"'));
});

test('v3 never handles payment or personal data and only opens RoamWise hosts',()=>{
 for(const bad of ['complete_checkout','requestCheckout','card number','cvv','upi://','address line'])
  assert.equal(ROAMWISE_CARDS_HTML.toLowerCase().includes(bad),false,bad);
 assert.match(ROAMWISE_CARDS_HTML,/HOSTS=new Set\(\['www\.roamwise\.co\.in','roamwise\.co\.in','roamwise-api\.founder-f53\.workers\.dev'\]\)/);
});

test('every listed tool repeats its title in annotations (Claude directory review checklist)',async()=>{
 for(const t of (await call('tools/list')).result.tools){
  assert.ok(t.title,t.name);
  assert.equal(t.annotations.title,t.title,t.name);
  assert.equal(t.annotations.readOnlyHint,true,t.name);
 }
});

test('v3 accessibility: status region, named cards, hidden decorative glyphs, sheet focus and Escape, AA muted text',()=>{
 const h=ROAMWISE_CARDS_HTML;
 assert.match(h,/id="status" role="status" aria-live="polite"/);
 assert.match(h,/id="rail" aria-label="RoamWise results"/);
 assert.ok(!/id="rail"[^>]*aria-live/.test(h),'rail must not be a live region');
 for(const s of ["a.setAttribute('aria-label'","setAttribute('aria-hidden','true')","box.setAttribute('role','alert')","h.tabIndex=-1","function closeSheet()","e.key==='Escape'"])
  assert.ok(h.includes(s),s);
 assert.ok(h.includes('--muted:#5E6270'),'light muted text must reach 4.5:1 on the cream background');
});

test('v3 offline handling never retries on its own',()=>{
 const code=ROAMWISE_CARDS_HTML.split('<script>')[1].split('</script>')[0];
 assert.ok(code.includes("addEventListener('offline'")&&code.includes("addEventListener('online'"));
 assert.ok(code.includes('navigator.onLine===false'));
 const onOnline=code.split("addEventListener('online',")[1].split('});')[0];
 assert.ok(!/bridge\.|runSearch|callTool/.test(onOnline),'coming back online must not call tools by itself');
});

test('v3 Hindi labels follow host locale or Devanagari input, and card content is left as sent',()=>{
 const h=ROAMWISE_CARDS_HTML;
 assert.match(h,/function pickLang\(locale,text\)/);
 assert.ok(h.includes('pickLang(h.locale)')&&h.includes('pickLang(OA.locale)')&&h.includes("'locale' in g"),'reads MCP Apps hostContext.locale and window.openai.locale');
 assert.ok(h.includes('DEVANAGARI=/[\\u0900-\\u097F]/'),'detects Devanagari typed by the user');
 for(const s of ['खोजें','और दिखाएँ','चैट में तुलना करें','तारीखें देखें'])assert.ok(h.includes(s),s);
 assert.ok(h.includes('document.documentElement.lang=lang'),'sets the page language for screen readers');
 assert.ok(h.includes("(Please reply in Hindi.)"),'tap-started follow-ups ask for a Hindi reply');
 const fnBodies=h.split(/\nfunction /).slice(1);
 for(const f of fnBodies)assert.doesNotMatch(f,/(const|let|var)\s+[^;]*\bt=/,'a local t would shadow the translator in '+f.slice(0,20));
});

test('v3 in-card compare table for saved picks is accessible and opens only RoamWise links',()=>{
 const h=ROAMWISE_CARDS_HTML;
 assert.ok(h.includes('id="compareHere"'));
 assert.match(h,/function compareView\(\)\{\n const s=state\.saved;if\(s\.length<2\)return;/);
 assert.ok(h.includes("el('caption'")&&h.includes("th.scope='col'")&&h.includes("th.scope='row'"),'table has caption and header scopes');
 assert.ok(h.includes("wrap.tabIndex=0;wrap.setAttribute('role','region')"),'scrollable table is keyboard reachable');
 assert.ok(h.includes('const u=safeUrl(x.url);if(u)'),'row links go through the RoamWise host allow-list');
});

test('v3 performance: coalesced size notifications, sized async images, one DOM swap per render',()=>{
 const h=ROAMWISE_CARDS_HTML;
 assert.ok(h.includes('if(sizeQueued)return')&&h.includes('if(h===lastHeight)return'),'size-changed is sent at most once per frame and only on change');
 assert.ok(h.includes("i.width=290;i.height=168;i.decoding='async'"),'images reserve space and decode off the main thread');
 assert.ok(h.includes("i.loading=idx<2?'eager':'lazy'"),'first two images load eagerly, the rest lazily');
 assert.ok(h.includes('rail.replaceChildren(frag)'),'cards are inserted with one fragment');
});

test('v3 mobile fit: safe-area insets from both hosts, 44px touch targets, color-scheme declared',()=>{
 const h=ROAMWISE_CARDS_HTML;
 assert.ok(h.includes('<meta name="color-scheme" content="light dark">'),'color-scheme meta avoids an opaque iframe backdrop flash');
 assert.ok(h.includes('document.documentElement.style.colorScheme=d'),'root color-scheme follows the host theme');
 assert.ok(h.includes('setInsets(h.safeAreaInsets)'),'MCP Apps hostContext.safeAreaInsets is applied');
 assert.ok(h.includes('if(h.safeAreaInsets)setInsets(h.safeAreaInsets)'),'inset changes from host-context-changed are applied');
 assert.ok(h.includes('setInsets(OA.safeArea&&OA.safeArea.insets)')&&h.includes("if('safeArea' in g)"),'ChatGPT window.openai.safeArea is applied, also when it arrives late');
 assert.ok(h.includes('scroll-padding-inline:var(--sal,0px) var(--sar,0px)'),'carousel cards come to rest inside the safe area');
 assert.ok(/@media\(pointer:coarse\)\{[^\n]*min-height:44px/.test(h)&&h.includes('.heart{min-height:44px;min-width:44px}'),'touch targets are at least 44px on touch screens');
 assert.ok(h.includes('Math.max(0,Math.min(n,200))'),'insets are clamped to sane numbers');
});
test('v3 keeps main\'s village card details: elevation, fact grid, image kind, featured tags, fallback note, count, disclaimer',()=>{
 const h=ROAMWISE_CARDS_HTML;
 for(const s of ["'elev'","villageFacts(c)","'District map'","'Village photo'","pill feat","d.fallback&&d.note","'Showing '","d.disclaimer"])assert.ok(h.includes(s),s);
 assert.ok(h.includes("code:-32601"),'unknown host requests get Method not found');
 assert.ok(!/mappls\.world'\)|open\([^)]*mappls/i.test(h),'road credit is text only; links stay on RoamWise hosts');
});
test('v3 village details are readable by screen readers, and village cards hand off "getting there" from a tap',()=>{
 const h=ROAMWISE_CARDS_HTML;
 assert.ok(h.includes("g.setAttribute('role','list')")&&h.includes("f.setAttribute('role','listitem')")&&h.includes("f.setAttribute('aria-label',label+': '+value)"),'facts are a labelled list, label read before value');
 assert.ok(h.includes("e.setAttribute('aria-label',t('Elevation')+' '+m)"),'elevation badge is named');
 assert.ok(/st\.setAttribute\('aria-hidden','true'\)/.test(h),'featured star glyph is hidden');
 assert.ok(/\['How do I get there\?',gettingThere\(c\)\]/.test(h)&&h.includes('nearest railhead'),'getting-there chip uses the card facts');
 const chip=h.slice(h.indexOf('function filterContext'),h.indexOf('function drawRail'));
 assert.ok(chip.includes('bridge.context(')&&!/bridge\.(say|call)/.test(chip),'filter tap only updates model context, never sends a message or calls a tool');
 assert.ok(h.includes("drawRail();filterContext()})"),'context update runs only from the chip tap');
});
