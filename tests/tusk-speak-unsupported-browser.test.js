// Regression for tracker row 9: in Firefox (no SpeechRecognition) and Opera
// (API present, speech service errors with "network") the Tusk voice panel
// stayed on "Listening" forever. It must show a clear, visible message instead.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const inputSrc=fs.readFileSync('js/voice/voice-input.js','utf8');
const studioSrc=fs.readFileSync('js/voice/tusk-studio.js','utf8');
function build(win){
 const nodes={};
 function node(){return {textContent:'',dataset:{},hidden:true,isConnected:true,parentNode:null,
   setAttribute(){},focus(){},appendChild(){},replaceChildren(){},querySelectorAll(){return []},
   querySelector(sel){if(!nodes[sel])nodes[sel]=node();return nodes[sel];},addEventListener(){},
   set innerHTML(s){this._html=s;},get innerHTML(){return this._html||'';}};}
 const toasts=[];
 const root=Object.assign(win,{document:{body:{appendChild(){}},createElement:()=>node(),getElementById:()=>null,documentElement:{classList:{toggle(){}}}},
   el:()=>null,showToast:m=>toasts.push(m),tuskStopSpeech(){},tuskSpeak(){},copilotSend(){},setTimeout(){},console});
 root.window=root;vm.createContext(root);vm.runInContext(inputSrc,root);vm.runInContext(studioSrc,root);
 return {root,studio:root.RWTuskVoiceStudio,toasts,phaseText:()=>nodes['.rw-orb-phase'].textContent};
}
test('Firefox: no recognizer means the panel says so instead of "Listening"',()=>{
 const x=build({});
 assert.equal(x.root.rwVoiceInputSupported(),false);
 x.studio.start();
 assert.equal(x.studio.state.phase,'error');
 assert.match(x.phaseText(),/isn.t available in this browser.*Chrome, Edge or Safari/);
});
test('Opera: recognizer "network" error moves the panel out of "Listening"',()=>{
 const recs=[];function SR(){recs.push(this);this.start=()=>{};this.stop=()=>{};}
 const x=build({webkitSpeechRecognition:SR});
 x.studio.start();
 assert.equal(x.studio.state.phase,'listening');
 recs[0].onerror({error:'network'});
 assert.equal(x.studio.state.phase,'error');
 assert.match(x.phaseText(),/Chrome, Edge or Safari/);
 assert.equal(x.toasts.length,1);
});
test('Chrome/Safari: a working recognizer still listens',()=>{
 function SR(){this.start=()=>{};this.stop=()=>{};}
 const x=build({SpeechRecognition:SR});
 x.studio.start();
 assert.equal(x.studio.state.phase,'listening');
});
test('microphone permission denial keeps its own message',()=>{
 const recs=[];function SR(){recs.push(this);this.start=()=>{};this.stop=()=>{};}
 const x=build({SpeechRecognition:SR});x.studio.start();
 recs[0].onerror({error:'not-allowed'});
 assert.match(x.phaseText(),/permission denied/i);
});
