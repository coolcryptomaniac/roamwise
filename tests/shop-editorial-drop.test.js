'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
test('shop theme is opt-in, persists, and handles inaccessible storage', () => {
  const run = (saved, blocked = false) => {
    const listeners = {};
    const picker = {value:'', addEventListener:(k,fn)=>{listeners[k]=fn;}};
    const dataset = {};
    const store = {getItem:()=>{if(blocked)throw Error('denied');return saved;},setItem:(k,v)=>{if(blocked)throw Error('denied');saved=v;}};
    vm.runInNewContext(read('shop/theme.js'), {document:{documentElement:{dataset},getElementById:()=>picker},localStorage:store,window:{addEventListener:(k,fn)=>{listeners[k]=fn;}}});
    return {picker,dataset,listeners,saved:()=>saved};
  };
  const a=run(null);
  assert.equal(a.dataset.rwShopTheme,'original');
  a.picker.value='editorial'; a.listeners.change();
  assert.equal(a.dataset.rwShopTheme,'editorial');
  assert.equal(a.saved(),'editorial');
  a.listeners.storage({key:'rwShopThemeV1',newValue:'original'});
  assert.equal(a.dataset.rwShopTheme,'original');
  assert.equal(run('editorial').dataset.rwShopTheme,'editorial');
  assert.equal(run('bogus').dataset.rwShopTheme,'original');
  const b=run(null,true); b.picker.value='editorial'; b.listeners.change();
  assert.equal(b.dataset.rwShopTheme,'editorial');
  assert.match(read('shop/index.html'),/id="rw-shop-theme"/);
  assert.match(read('shop/theme.css'),/html\[data-rw-shop-theme="editorial"\]/);
});
test('all new slogans are unique, use on-disk source art and only approved product formats',()=>{
  const all=JSON.parse(read('shop/curated-src/designs.json')).designs;
  const drop=all.filter(d=>d.sloganLines);
  assert.equal(drop.length,18);
  assert.equal(new Set(all.map(d=>d.id)).size,all.length);
  for(const d of drop){
    assert.equal(d.sloganLines.join(' ').toLowerCase(),d.title.toLowerCase());
    assert.ok(fs.existsSync(path.join(root,'shop/curated-src',d.src)),d.src);
    assert.ok(d.products.every(t=>['hoodie','classic-tee','sweatshirt','framed-poster','tote-bag','mug'].includes(t)));
    assert.ok(d.pocketFrom&&d.pocket.length===4);
  }
  assert.match(read('.github/workflows/shop-curated.yml'),/python tools\/shop-engine\/slogan-drop.py\n\s+python tools\/shop-engine\/curated.py/);
});
