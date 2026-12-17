/* Write actions for the RoamWise MCP connector (ChatGPT / Claude).
 * OFF unless env.MCP_ACTIONS === 'on'. Both directory submissions describe a
 * read-only connector, so this ships dark and is switched on only after review,
 * together with the privacy-policy section about requests sent from assistants.
 *
 * request_roamwise_stay passes a stay request to RoamWise through the SAME
 * validated /stay/lead pipeline the website uses (lib/stay-lead-core.js):
 * explicit contact consent, Indian mobile only, 12-month retention.
 * NEVER takes payment, holds a room or confirms a booking. */
const STAY_NAMES=Object.freeze({
 'milan-heights':{partnerId:'milan',name:'Milan Heights',where:'Almora'},
 'soulmate-homestay':{partnerId:'soulmate',name:'Soulmate Homestay',where:'Almora'},
 'woodbook-the-devine':{partnerId:'woodbook',name:'Woodbook The Devine Homestay',where:'Tirthan Valley'},
 'big-bro-hotel':{partnerId:'bigbro',name:'Big Bro Hotel',where:'Almora'}
});
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const KEYS=['listingId','checkin','checkout','guests','name','phone','note','consent'];
const realDay=v=>typeof v==='string'&&DAY.test(v)&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const mobile=v=>{let d=String(v||'').replace(/\D/g,'');if(d.length===12&&d.startsWith('91'))d=d.slice(2);else if(d.length===11&&d.startsWith('0'))d=d.slice(1);return /^[6-9]\d{9}$/.test(d)?d:'';};

export const ACTION_TOOLS=[
 {name:'request_roamwise_stay',title:'Send a stay request to RoamWise',
  description:'Send a booking request for a RoamWise-listed stay on the guest\'s behalf. RoamWise and the property then contact the guest on WhatsApp or phone to confirm availability and the final price. Nothing is paid, reserved or confirmed by this tool. Needs the guest\'s name, Indian mobile number, dates, and consent set to true only after the guest has agreed to be contacted about this request. Shares the name and number with RoamWise and the chosen property.',
  inputSchema:{type:'object',properties:{
   listingId:{type:'string',enum:Object.keys(STAY_NAMES)},
   checkin:{type:'string',format:'date'},checkout:{type:'string',format:'date'},
   guests:{type:'integer',minimum:1,maximum:20},
   name:{type:'string',minLength:2,maxLength:60,description:'Guest name for the reply'},
   phone:{type:'string',maxLength:16,description:'Indian mobile number, 10 digits (with or without +91)'},
   note:{type:'string',maxLength:300,description:'Optional: rooms, occasion, arrival time'},
   consent:{type:'boolean',description:'true only if the guest agreed that RoamWise and the property may contact them about this request'}
  },required:['listingId','checkin','checkout','guests','name','phone','consent'],additionalProperties:false},
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}}
];

export function actionsEnabled(env){return !!env&&env.MCP_ACTIONS==='on';}

export function explainActionArgs(name,a){
 if(name!=='request_roamwise_stay')return 'Unknown tool.';
 if(!a||typeof a!=='object'||Array.isArray(a))return 'Arguments must be an object.';
 const extra=Object.keys(a).filter(k=>!KEYS.includes(k));
 if(extra.length)return 'Unknown argument(s): '+extra.join(', ')+'.';
 if(!Object.hasOwn(STAY_NAMES,a.listingId))return 'listingId must be one of: '+Object.keys(STAY_NAMES).join(', ')+'.';
 if(!realDay(a.checkin)||!realDay(a.checkout))return 'checkin and checkout must be real dates in YYYY-MM-DD format.';
 if(a.checkout<=a.checkin)return 'checkout ('+a.checkout+') must be after checkin ('+a.checkin+').';
 if(!Number.isInteger(a.guests)||a.guests<1||a.guests>20)return 'guests must be a whole number from 1 to 20.';
 if(typeof a.name!=='string'||a.name.trim().length<2||a.name.length>60)return 'name must be 2 to 60 characters.';
 if(!mobile(a.phone))return 'phone must be a 10-digit Indian mobile number starting with 6, 7, 8 or 9.';
 if(a.note!==undefined&&(typeof a.note!=='string'||a.note.length>300))return 'note must be text of at most 300 characters.';
 if(a.consent!==true)return 'The guest has not agreed to be contacted. Ask them first; send consent: true only after they agree.';
 return '';
}

async function phoneKey(phone){
 const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('rw-mcp:'+phone));
 return 'mcp-'+[...new Uint8Array(buf)].slice(0,8).map(b=>b.toString(16).padStart(2,'0')).join('');
}

export async function runAction(name,a,env,deps={}){
 const why=explainActionArgs(name,a);
 if(why)return {ok:false,error:'invalid_arguments',message:why};
 if(typeof deps.stayLead!=='function')return {ok:false,error:'requests_not_connected',message:'Stay requests are not available right now. The guest can send one on roamwise.co.in.'};
 const stay=STAY_NAMES[a.listingId],phone=mobile(a.phone);
 const body={consent:true,name:a.name.trim(),phone,source:'room',guests:a.guests,checkIn:a.checkin,checkOut:a.checkout,
  note:((a.note||'')+' [via AI assistant]').trim().slice(0,300),
  items:[{partnerId:stay.partnerId,itemId:a.listingId,name:stay.name,where:stay.where,cat:'stay'}]};
 try{
  // Rate limit per guest phone (hashed), not per assistant-platform IP shared by every user.
  const req=new Request('https://api.roamwise.co.in/stay/lead',{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':await phoneKey(phone)},body:JSON.stringify(body)});
  const res=await deps.stayLead(req,env);
  const data=await res.json().catch(()=>({}));
  if(!res.ok||!data.ok)return {ok:false,error:String(data.error||'request_failed').slice(0,40),message:String(data.message||'The request could not be sent. The guest can send it on roamwise.co.in.').slice(0,200)};
  return {ok:true,requestId:data.id,property:stay.name,checkin:a.checkin,checkout:a.checkout,guests:a.guests,
   status:'sent_to_roamwise',bookingConfirmed:false,paymentStarted:false,roomHeld:false,
   nextStep:'RoamWise and '+stay.name+' will contact the guest on WhatsApp or phone to confirm availability and the final price. Nothing is booked or paid until then.',
   pageUrl:'https://roamwise.co.in'+(a.listingId==='woodbook-the-devine'?'/stays/tirthan-valley/':'/stays/almora/')};
 }catch{return {ok:false,error:'request_temporarily_unavailable',message:'The request could not be sent right now. The guest can send it on roamwise.co.in.'};}
}
