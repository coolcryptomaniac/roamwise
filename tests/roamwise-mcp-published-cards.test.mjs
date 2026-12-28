import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRoamwiseMcp} from '../worker/handlers/roamwise-discovery.js';

const read = async uri => (await handleRoamwiseMcp(new Request('https://x/mcp', {method: 'POST', headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'resources/read', params: {uri}})}))).json();

test('the card file used by the published ChatGPT plugin (v2) is still served next to the current one', async () => {
  for (const v of ['v2', 'v3']) {
    const uri = `ui://roamwise-discovery/cards-${v}.html`, c = (await read(uri)).result.contents[0];
    assert.equal(c.uri, uri);
    assert.equal(c.mimeType, 'text/html;profile=mcp-app');
    assert.match(c.text, /^<!doctype html>/i);
    assert.ok(c._meta['openai/widgetCSP'].resource_domains.length);
    new Function(c.text.split('<script>')[1].split('</script>')[0]); // the script parses
  }
  for (const bad of ['ui://roamwise-discovery/cards-v1.html', 'constructor', '']) assert.equal((await read(bad)).error.code, -32602);
});
