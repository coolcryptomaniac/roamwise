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
