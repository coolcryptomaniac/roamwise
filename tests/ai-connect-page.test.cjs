const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'ai-connect/index.html'),'utf8');

test('AI Connect uses existing credited images and direct onboarding',()=>{
 for(const name of ['kausani','nainital','jageshwar']){
  const asset='/media/destinations/'+name+'.webp';
  assert.ok(html.includes(asset));
  assert.ok(fs.statSync(path.join(root,asset.slice(1))).size>0);
 }
 assert.ok(html.includes('CC BY 2.0'));
 assert.ok(html.includes('CC BY-SA 4.0'));
 assert.ok(html.includes('CC BY-SA 3.0'));
 assert.ok(html.includes('href="/partner/join/"'));
 assert.ok(fs.existsSync(path.join(root,'partner/join/index.html')));
 assert.ok(html.includes('https://chatgpt.com/plugins'));
 assert.ok(html.includes('https://claude.com/marketplace/connectors-plugins'));
 assert.ok(html.includes('No payment can be initiated by this public connector today'));
});

test('copy endpoint and all example prompts use clipboard with honest feedback',async()=>{
 const handlers={}, copied=[], nodes={};
 const input={value:'https://roamwise-api.founder-f53.workers.dev/mcp',focus(){this.focused=true},select(){this.selected=true}};
 const copy={addEventListener(_,fn){handlers.endpoint=fn}};
 Object.assign(nodes,{copy,mcp:input,'copy-status':{},'prompt-status':{}});
 const prompts=[...html.matchAll(/<div class="prompt"><span>([^<]+)<\/span><button type="button" data-copy-prompt>Copy<\/button><\/div>/g)].map(m=>m[1]);
 assert.equal(prompts.length,4);
 const buttons=prompts.map((textContent,i)=>({parentElement:{querySelector(){return {textContent}}},addEventListener(_,fn){handlers[i]=fn}}));
 const document={getElementById:id=>nodes[id],querySelectorAll:()=>buttons};
 const navigator={clipboard:{writeText:async text=>copied.push(text)}};
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 vm.runInNewContext(script,{document,navigator});
 await handlers.endpoint();
 assert.equal(copied[0],input.value);
 assert.equal(nodes['copy-status'].textContent,'Endpoint copied.');
 for(let i=0;i<prompts.length;i++)await handlers[i]();
 assert.deepEqual(copied.slice(1),prompts);
 assert.match(nodes['prompt-status'].textContent,/Prompt copied/);
 navigator.clipboard=null;
 await handlers.endpoint();
 assert.equal(input.selected,true);
 assert.match(nodes['copy-status'].textContent,/Endpoint selected/);
});
