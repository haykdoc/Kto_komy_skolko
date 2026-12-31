'use strict';
// Разбор русских фраз и расчёт долгов. Перенесено из пробы без изменений.
const norm=s=>s.toLowerCase().replace(/ё/g,'е');
const END=/^(а|я|е|и|ы|у|ю|о|ой|ей|ом|ем|ь|й|)$/;
const stem=n=>norm(n).replace(/[аеиоуыюяьй]$/,'');
const ME=/^(я|меня|мне|мной|себя)$/,PREP=/^(на|за|для|с|со|и|от)$/,ALL=/^(всех|всем|все|нас|каждого)$/;
const PAID=/^((за|о|про)?платил[аи]?|купил[аи]?|взял[аи]?|потратил[аи]?|внес(ла|ли)?|оплачен[аоы]?|куплен[аоы]?|заплачено|потрачено|уплачено|вышл[оаи]|вышел|обош(ел|л[оаи])(сь|ся)|стоил[оаи]?|расплатил(ся|ась|ись)|забронировал[аи]?|заказал[аи]?|списали|закинул[аи]?)$/;
const FILL=/^(сегодня|вчера|только|что|уже|еще|тут|там|кстати|ребят[аы]?|ребятки|народ|друзья|короче|ну|вот|это|итого|всего|все|где-то|примерно|около|привет|так|а|ок|в общем|общем|кэшем|картой|наличкой)$/;
const BACK=/^(вернул[аи]?|отдал[аи]?|перевел[аи]?|перевела|скинул[аи]?)$/,OWES=/^(должен|должна|должны)$/;
const curOf=s=>!s?'':/^[₽р]/.test(s)?'₽':/^(֏|драм)/.test(s)?'֏':/^(\$|долл|бакс)/.test(s)?'$':'€';
function who(tok,sender,mem){
  const t=norm(tok).replace(/^@/,'');if(ME.test(t))return sender;
  const x=mem.find(m=>norm(m.name)===t);if(x)return x.id;
  const y=mem.find(m=>{const s=stem(m.name);return s.length>1&&t.startsWith(s)&&END.test(t.slice(s.length))});
  return y&&y.id}
function nums(s){
  const low=norm(s),out=[];
  const R=/([$€]\s*)?(\d{1,3}(?:[ \u00a0]\d{3})+(?!\d)|\d+)(?:[.,](\d{1,2})(?!\d))?(?:\s*(к|тыс[а-я]*\.?)(?![а-я]))?(?:\s*(₽|руб[а-я]*\.?|р(?![а-я])\.?|֏|драм[а-я]*|\$|долл[а-я]*|бакс[а-я]*|€|евро))?/g;
  for(const m of low.matchAll(R)){
    const a=low.slice(0,m.index),z=low.slice(m.index+m[0].length),c=curOf(m[5]||m[1]);
    if(!c&&(/(^|\s)в\s*$/.test(a)&&(+m[2].replace(/\D/g,'')<100||/^20[23]\d$/.test(m[2]))||/(^|\s)(к|через|до|после|с|без|нас|№)\s*$/.test(a)||/[:.\/-]$/.test(a)&&/\d.$/.test(a)||/^(:\d|\.\d|-?(го|й|е|м)(?![а-я])|\s*(%|мин|час|дн[яе]|день|чел|шт|числ|км|кг|январ|феврал|март|апрел|ма[яй](?![а-я])|июн|июл|август|сентябр|октябр|ноябр|декабр))/.test(z)))continue;
    const v=Math.round((+(m[2].replace(/\D/g,''))*100+ +((m[3]||'').padEnd(2,'0')))*(m[4]?1000:1));
    if(v>0&&v<1e13)out.push({v,c,i:m.index,n:m[0].length})}
  return out}
// Обращаются ли к боту. Возвращает текст для разбора или null, если это обычный разговор
function gate(text,mode){
  const t=text.trim();
  if(/^\+\s*1(?![\d.,]|\s\d{3})/.test(t)||/^\+\d[\d\s()-]{9,}/.test(t))return null; // «+1» и номера телефонов
  if(/^нов(ый)?\s+проект\s/i.test(t)&&mode!=='plus')return t;
  if(/^[+\/]/.test(t))return t.replace(/^\+\s*/,'');
  if(/(^|\s)@(бот|bot)(?![а-яa-z])/i.test(t)||/^(кто кому|кому я|сколько я)(\s.*)?\sдолж/i.test(t)&&mode!=='plus')return t.replace(/(^|\s)@(бот|bot)[,:]?/i,' ').trim()||'помощь';
  return null}
// Обычное сообщение: есть ли в нём смысл «кто-то уже заплатил»? null, если нет
function context(text,sender,mem,cur){
  let t=nums(text).length?text:digits(text),per=false;t=t.replace(/(^|\s)по\s+(\d[\d\s.,]*\S*?)\s*(?:с|на|за)?\s*(?:человека|каждого|каждому|чел\.?)(?![а-я])/i,(z,a,b)=>{per=true;return a+b+' '});if(/\?\s*$/.test(t))return null;
  const word=/[\p{L}-]+/gu,hits=[...t.matchAll(word)].filter(m=>{const x=norm(m[0]);if(!PAID.test(x)&&!BACK.test(x)&&!OWES.test(x))return false;
    const before=norm(t.slice(0,m.index)).split(/[.!?;,\n]/).at(-1);
    return !/(^|\s)(не|если|надо|нужно|хочу|хотим|хотел[аи]?|буду|будем|будет|бы|чтобы|кто|кому|сколько|может|лучше|давай(те)?)(\s|$)/.test(before+' ')});
  if(!hits.length)return null;
  const v=hits[0],verb=norm(v[0]),low=/[$€]/.test(cur)?500:5000,ns=nums(t).filter(n=>n.c||n.v>=low);
  if(!ns.length){ // платёж без суммы: спросим только про явное «оплатил»
    if(nums(t).length||!/^(за|о)платил[аи]?$/.test(verb))return null;
    const p=parse(clause(t,v.index,v.index)+' 1000000 '+cur,sender,mem,cur,true);
    return p.k==='exp'&&p.title!=='Расход'?{...p,amt:0}:null}
  const n=ns.reduce((a,b)=>b.v>a.v?b:a),body=/:(?!\d)/.test(t)?t:clause(t,Math.min(v.index,n.i),Math.max(v.index,n.i)),p=parse(body,sender,mem,cur,true);
  if(per&&p.k==='exp'&&!p.custom)p.amt*=p.parts.length;
  return p.k==='exp'||p.k==='pay'?p:null}
// часть сообщения с оплатой и суммой, без соседних фраз
function clause(t,a,b){
  const cut=[0];for(const m of t.matchAll(/[.!?;\n]+(?=\s|$)|,(?!\d)/g))cut.push(m.index+m[0].length);cut.push(t.length);
  let i=cut.findLastIndex(x=>x<=a),j=cut.findIndex(x=>x>b);if(j<0)j=cut.length-1;
  while(j<cut.length-1&&/^\s*(на|за|для|кроме|без|с)\s/i.test(t.slice(cut[j],cut[j+1]))&&!/^\s*с (вас|тебя)/i.test(t.slice(cut[j])))j++;
  return t.slice(cut[i],cut[j]).replace(/[,.;!]+\s*$/,'')}
function parse(text,sender,mem,cur,ctx){
  const t=norm(text.trim()),w=t.replace(/[?!.]+$/,'');
  if(/^\/?(debts|dolgi|долги|итог|итоги|баланс)(@\S+)?$/.test(w))return{k:'debts'};
  if(/^\/?(history|istoriya|история|расходы)(@\S+)?$/.test(w))return{k:'history'};
  if(/^\/?(undo|otmena|отмена|отменить)(@\S+)?$/.test(w))return{k:'undo'};
  if(/^\/?(proekty|проекты)(@\S+)?$/.test(w))return{k:'projects'};
  if(/^\/?(uchastniki|участники)(@\S+)?$/.test(w))return{k:'people'};
  if(/^\/?(zhdut|ждут|ждут подтверждения)(@\S+)?$/.test(w))return{k:'wait'};
  if(/^\/?(napominaniya|напоминания)(@\S+)?$/.test(w))return{k:'rem'};
  if(/^\/?(perevody|переводы)(@\S+)?$/.test(w))return{k:'pays'};
  if(/^\/?(help|start|помощь)(@\S+)?$/.test(w))return{k:'help'};
  const ns=nums(text);
  if(!ns.length)return /(^|\s)(кто|кому|сколько)(\s.*)?\sдолж/.test(t)?{k:'debts'}:{k:'chat'};
  const bad=ns.find(n=>n.c&&n.c!==cur);if(bad)return{k:'say',text:`В этой группе я считаю в ${cur}. Напишите сумму в ${cur}, и я запишу.`};
  // «ужин 3000: Аня 1200, Боря 1800»
  let head=text,custom=null;const ci=text.search(/:(?!\d)/);
  if(ci>0){const c={};let ok=0;
    for(const p of text.slice(ci+1).split(/,(?!\d)|;|\n|\s+и\s+/)){const n=nums(p)[0],id=p.split(/[\s,:]+/).map(x=>who(x,sender,mem)).find(Boolean);
      if(n&&id){c[id]=(c[id]||0)+n.v;ok++}else if(n)return{k:'say',text:`Не знаю, кто это: «${p.trim()}». Проверьте имя в списке участников.`}}
    if(ok){custom=c;head=text.slice(0,ci)}}
  let big=(custom?nums(head):ns).reduce((a,b)=>!a||b.v>a.v?b:a,null);
  const sum=custom&&Object.values(custom).reduce((a,b)=>a+b,0);
  if(custom&&big&&big.v!==sum)return{k:'diff',total:big.v,sum};
  const amt=big?big.v:sum,body=big?head.slice(0,big.i)+' '+head.slice(big.i+big.n):head;
  const T=body.split(/[\s,;:()]+/).map(x=>x.replace(/[.!?]+$/,'')).filter(Boolean),L=T.map(norm),W=T.map(x=>who(x,sender,mem)),used=T.map(()=>false);
  const all=mem.map(m=>m.id),grp=mem.filter(m=>!m.guest).map(m=>m.id),find=r=>L.findIndex(x=>r.test(x));
  const title=()=>{const a=T.filter((x,i)=>!used[i]&&!(ctx&&FILL.test(L[i])));while(a.length&&PREP.test(norm(a[0])))a.shift();while(a.length&&(PREP.test(norm(a.at(-1)))||/^во?$/i.test(a.at(-1))))a.pop();let s=a.join(' ');if(ctx)s=s.replace(/^(\S{2,})([ую])(?=\s|$)/i,(z,b,e)=>/^(меню|рагу|тату|авеню)$/i.test(z)?z:b+(e==='у'?'а':'я'));return s?s[0].toUpperCase()+s.slice(1):'Расход'};
  const names=(a,b)=>W.slice(a,b).filter(Boolean);
  const eat=()=>W.forEach((x,i)=>{if(x)used[i]=true});
  let v=find(OWES);
  if(v>=0){const d=names(0,v)[0]||names(v)[1],c=names(v)[0];
    if(!d||!c||d===c)return{k:'say',text:'Не понял, кто кому должен. Напишите, например: «Петя должен Марку 500».'};
    used[v]=true;eat();return{k:'exp',payer:c,parts:[d],amt,title:title()==='Расход'?'Долг':title()}}
  v=find(BACK);
  if(v>=0){const b=names(0,v),a=names(v);let from=b.at(-1)||sender,to=a[0];
    if(!to&&b.length){from=b.find(x=>x!==sender);to=from&&sender}
    if(to&&from!==to)return{k:'pay',from,to,amt};
    if(/^верн/.test(L[v]))return{k:'say',text:'Кому вернули? Напишите, например: «вернул Марку 500».'};
    used[v]=true}
  let payer=sender;v=find(PAID);
  if(v>=0){used[v]=true;
    let b=v-1;while(b>=0&&!(W[b]&&(L[b]==='я'||L[b]!=='мне'&&!ME.test(L[b])&&!PREP.test(L[b-1]||'')&&(b===v-1||mem.some(m=>norm(m.name)===L[b])))))b--;
    L.forEach((x,i)=>{if(PAID.test(x))used[i]=true});
    if(b>=0){payer=W[b];used[b]=true}
    else if(W[v+1]&&(ME.test(L[v+1])||mem.some(m=>norm(m.name)===L[v+1]))){payer=W[v+1];used[v+1]=true}}
  else if(W[0]&&(L[0]==='я'||mem.some(m=>norm(m.name)===L[0]))){payer=W[0];used[0]=true}
  let inc=[],exc=[],mode=0,every=false,ask=false;
  L.forEach((x,i)=>{if(used[i])return;
    if(/^(кроме|без)$/.test(x)&&W[i+1]){mode=1;used[i]=true}
    else if(W[i]){(mode?exc:inc).push(W[i]);used[i]=true}
    else if(x==='только')used[i]=true;
    else if(PREP.test(x)&&W[i+1]){if(/^со?$/.test(x)&&!mode)inc.push(/^нас$/.test(L[i-1]||'')?sender:payer);used[i]=true}
    else if(ALL.test(x)&&i&&PREP.test(L[i-1])){if(!(x==='нас'&&W[i+2]))every=true;used[i]=used[i-1]=true}
    else if(/^(двоих|троих|четверых|пятерых)$/.test(x)){ask=true;used[i]=true}
    else mode=0});
  const whole=every||!inc.length;let parts=(whole?grp:all.filter(x=>inc.includes(x))).filter(x=>!exc.includes(x));
  if(custom)parts=all.filter(x=>custom[x]);
  if(!parts.length)return{k:'say',text:'Не осталось никого, на кого делить. Напишите, на кого этот расход.'};
  return{k:'exp',payer,parts,amt,title:title(),...(custom?{custom}:whole&&{all:true,exc}),...(ask&&parts.length===grp.length&&{ask})}}
function shares(r,cur){
  if(r.custom)return r.custom;
  const step=/[₽֏]/.test(cur)&&r.amt%100===0?100:1,u=r.amt/step,n=r.parts.length,b=Math.floor(u/n);let left=u-b*n;const o={};
  for(const p of [...r.parts].sort((x,y)=>(y===r.payer)-(x===r.payer)))o[p]=(b+(left-->0?1:0))*step;
  return o}
// r.amt — стоимость. r.pays {id: сколько уже оплачено} есть, если платили частями или ещё не платили; r.plan — кто заплатит остаток
const payOf=r=>r.pays||{[r.payer]:r.amt},paidSum=r=>Object.values(payOf(r)).reduce((a,b)=>a+b,0),restOf=r=>r.kind==='exp'?r.amt-paidSum(r):0;
function part(r,sum,cur){ // доли от уже оплаченной части
  if(sum===r.amt)return shares(r,cur);if(!r.custom)return shares({amt:sum,parts:r.parts,payer:r.payer},cur);
  const o={};let left=sum;for(const p of r.parts)left-=o[p]=Math.floor(r.custom[p]*sum/r.amt);for(const p of r.parts)if(left-->0)o[p]++;return o}
// plan=false: только то, что оплачено; plan=true: как будет, когда оплатят всё. «#id» — ещё не оплаченный счёт
function nets(recs,mem,cur,plan){
  const o=Object.fromEntries(mem.map(m=>[m.id,0])),add=(k,v)=>o[k]=(o[k]||0)+v;
  for(const r of recs){if(r.del)continue;
    if(r.kind==='pay'){add(r.from,r.amt);add(r.to,-r.amt);continue}
    const y=payOf(r),rest=restOf(r);for(const p in y)add(p,y[p]);
    if(plan&&rest>0){if(r.plan?.length){const f=shares({amt:rest,parts:r.plan},cur);for(const p in f)add(p,f[p])}else add('#'+r.id,rest)}
    const z=part(r,plan?r.amt:r.amt-rest,cur);for(const p in z)add(p,-z[p])}
  return o}
// Черновик: группы «кто оплатил» → сколько внёс каждый, в копейках
function payMap(q){const cost=Math.round((q.amount||0)*100),o={},put=(n,v)=>o[n]=(o[n]||0)+v;
  for(const g of q.paid||[]){const n=g.names.length,v=g.amount?Math.round(g.amount*100):0;if(!n)continue;
    if(v&&(n===1||(g.each==null?v*n<=cost:g.each)))g.names.forEach(x=>put(x,v));
    else{const t=v||cost-Object.values(o).reduce((a,b)=>a+b,0),b=Math.floor(t/n);g.names.forEach((x,i)=>put(x,b+(i<t-b*n?1:0)))}}
  return o}
function settle(net){
  const e=Object.entries(net).filter(x=>x[1]).map(x=>[...x]),out=[];
  for(;;){const d=e.reduce((a,b)=>b[1]<a[1]?b:a,['',0]),c=e.reduce((a,b)=>b[1]>a[1]?b:a,['',0]);
    if(!d[1]||!c[1])return out;
    // сначала пары с точным совпадением: так переводов меньше
    let x=d,y=c;for(const p of e)if(p[1]<0){const q=e.find(z=>z[1]===-p[1]);if(q){x=p;y=q;break}}
    const a=Math.min(-x[1],y[1]);out.push({from:x[0],to:y[0],amt:a});x[1]+=a;y[1]-=a}}
// Долги по парам: вычитаются только встречные долги одной пары, через третьих людей ничего не перекидывается
const pairKey=(a,b)=>a<b?a+'|'+b:b+'|'+a;
const flatten=o=>Object.entries(o).filter(x=>x[1]).map(([k,v])=>{const[a,b]=k.split('|');return v>0?{from:a,to:b,amt:v}:{from:b,to:a,amt:-v}}).sort((x,y)=>y.amt-x.amt);
// by: долги внутри каждого проекта ('' — без проекта), total: вместе. paid: переводы по проектам, off: зачёт встречных долгов.
// from: с какой записи без проекта считать заново: первый расход после того, как все рассчитались.
// Перевод без проекта гасит долги пары сначала без проекта, потом по проектам; когда вместе вышел ноль, закрываются все
function ledger(recs,mem,cur,plan,secOf){
  const D={},secs=[''],paid={'':[]};let bill=false,since=false,n=0,from=0;
  const use=s=>{if(!secs.includes(s)){secs.push(s);paid[s]=[]}},add=(s,q)=>{const k=pairKey(q.from,q.to),d=D[k]=D[k]||{};d[s]=(d[s]||0)+(q.from<q.to?q.amt:-q.amt)};
  for(const r of recs){if(r.del)continue;const s=secOf(r.prj);use(s);
    if(s===''){if(r.kind!=='pay'){if(since&&!bill&&!Object.values(D).some(d=>d[''])){from=n;paid['']=[]}since=false;if(restOf(r)>0)bill=true}n++}
    if(r.kind==='pay'&&s===''){since=true;const k=pairKey(r.from,r.to),d=D[k]=D[k]||{},up=r.from<r.to,put=(x,amt)=>paid[x].push({from:r.from,to:r.to,amt,ts:r.ts});
      let f=up?-r.amt:r.amt;const zero=Object.values(d).reduce((a,b)=>a+b,0)+f===0;
      for(const x of secs)if(f&&d[x]&&d[x]>0!==f>0){const t=Math.min(Math.abs(d[x]),Math.abs(f));d[x]+=t*Math.sign(f);f-=t*Math.sign(f);put(x,t)}
      if(f){d['']=(d['']||0)+f;put('',Math.abs(f))}
      if(zero)for(const x in d)if(d[x]){paid[x].push({off:true,amt:Math.abs(d[x]),ts:r.ts,...(d[x]>0===up?{from:r.from,to:r.to}:{from:r.to,to:r.from})});d[x]=0}}
    else{if(r.kind==='pay')paid[s].push({from:r.from,to:r.to,amt:r.amt,ts:r.ts});for(const q of settle(nets([r],mem,cur,plan)))add(s,q)}}
  const by={};for(const s of secs)by[s]=flatten(Object.fromEntries(Object.entries(D).map(([k,d])=>[k,d[s]||0])));
  return{by,paid,from,total:flatten(Object.fromEntries(Object.entries(D).map(([k,d])=>[k,Object.values(d).reduce((a,b)=>a+b,0)])))}}
// Чек по блюдам: eat {номер позиции: [кто ел]}, остальное на base. Скидка и расхождение с итогом делятся пропорционально
function dishes(items,eat,base,amt){
  const x={};items.forEach((q,i)=>{const l=eat[i]?.length?eat[i]:base;for(const p of l)x[p]=(x[p]||0)+q.amt/l.length});
  const sum=items.reduce((a,q)=>a+q.amt,0),step=amt%100===0?100:1,o={};let left=Math.round(amt/step);if(!sum)return o;
  const e=Object.entries(x).map(([p,v])=>{const u=v*amt/sum/step,f=Math.floor(u+1e-6);left-=f;return[p,f,u-f]}).sort((a,b)=>b[2]-a[2]);
  e.forEach(([p,f],i)=>{const v=(f+(i<left?1:0))*step;if(v)o[p]=v});return o}
const pairs=(recs,mem,cur,plan)=>ledger(recs,mem,cur,plan,()=>'').total;
// Проект в сообщении: «#баня», «новый проект баня» или просто название проекта в тексте
function project(text,prj){
  const m=text.match(/#([\p{L}\d_-]{2,24})/u)||text.match(/(?:нов(?:ый|ом)\s+)?проект[е]?\s+([\p{L}\d_-]{2,24})/iu),same=(n,w)=>{const a=stem(norm(n).split(/\s+/)[0]),b=norm(w);return a.length>2&&b.startsWith(a)&&END.test(b.slice(a.length))};
  if(m){const w=m[1].replace(/_/g,' '),rest=text.replace(m[0],' ').replace(/[\s,.;:]+$/,'').trim(),p=prj.find(p=>norm(p.name)===norm(w)||same(p.name,w));return p?{id:p.id,rest}:{create:w[0].toUpperCase()+w.slice(1),rest}}
  const p=prj.find(p=>!p.closed&&text.split(/[\s,.:;]+/).some(w=>same(p.name,w)));
  return{id:p?.id,rest:text}}
// Голос: «две тысячи четыреста» → 2400
const N={один:1,одна:1,одну:1,два:2,две:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9,десять:10,одиннадцать:11,двенадцать:12,тринадцать:13,четырнадцать:14,пятнадцать:15,шестнадцать:16,семнадцать:17,восемнадцать:18,девятнадцать:19,двадцать:20,тридцать:30,сорок:40,пятьдесят:50,шестьдесят:60,семьдесят:70,восемьдесят:80,девяносто:90,сто:100,двести:200,триста:300,четыреста:400,пятьсот:500,шестьсот:600,семьсот:700,восемьсот:800,девятьсот:900};
function digits(t){
  const out=[];let on=false,sum=0,c=0;const flush=e=>{if(on)out.push(sum+c+(e||''));on=false;sum=c=0};
  for(const w of t.split(/\s+/)){const e=w.match(/[.,:;!?]*$/)[0],x=norm(w.slice(0,w.length-e.length));let hit=true;
    if(N[x])c+=N[x];
    else if(/^полтор[аы]$/.test(x))c=1.5;
    else if(/^тысяч[аиу]?$/.test(x)&&(on||!/^\d+$/.test(out.at(-1)||''))){sum+=(c||1)*1000;c=0}
    else if(on&&sum&&!c&&/^\d{1,3}$/.test(x))c=+x;
    else hit=false;
    if(hit){on=true;if(e)flush(e)}else{flush();out.push(w)}}
  flush();return out.join(' ')}
function voiceGate(t,mode){const m=t.match(/^\s*(?:(?:ну|так)\s+)?(?:плюс|бот)(?![а-я])[,.!:]?\s*/i);if(!m&&!(/^\s*новый\s+проект\s/i.test(t)&&mode!=='plus'))return null;
  return digits(t.slice(m?m[0].length:0).replace(/^(запиши(те)?|добавь(те)?|пожалуйста)[,:\s]*/i,''))||'помощь'}
// Записи проекта после последнего общего расчёта «в ноль»
function prjRecs(recs,prj,mem,cur){
  const l=recs.filter(r=>!r.del);let from=0,gen=false;
  l.forEach((r,i)=>{if(r.kind==='pay'&&!r.prj)gen=true;if(gen&&!l.slice(0,i+1).some(r=>restOf(r)>0)&&Object.values(nets(l.slice(0,i+1),mem,cur)).every(v=>!v)){from=i+1;gen=false}});
  return l.slice(from).filter(r=>r.prj===prj)}
// Проект, надиктованный целиком: «новый проект теннис, участвуют…, корт стоит…, Паша оплатил корт»
const DICT=/^\s*(?:(?:бот|ну|так|плюс|\+)[\s,.!:]*)*(?:(?:давай(?:те)?\s+)?(?:добав|созда|сдела|завед|запиш)\S*\s+)?(?:нов\S*\s+проект\S*|проект\S*\s+нов\S*|проект(?![а-я]))[\s,.:—-]*/i;
const PAST=/^((за|о|про)?платил[аи]?|купил[аи]?|взял[аи]?|внес(ла|ли)?|скинул[аи]?|скинулись|отдал[аи]?|перевел[аи]?)$/,FUT=/^((за|о)?плат(ит|ят|им)|оплачива(ет|ют)|покупа(ет|ют)|берет|берут|доплат(ит|ят)|внес(ет|ут))$/;
// «баня стоит 30000, трое оплатили по 7», «надо оплатить баню 5000»: стоимость и оплата по частям
const PRE=/^(предоплат|аванс|задат)/,TOT=/^(общ(ая|ей|ую|ий|его)|сумм\S*|итого|всего|стоимость|цена|полн\S*)$/;
const isCost=(t,cur)=>{const l=norm(t),w=l.split(/[^а-яa-z]+/),z=nums(digits(t));if(/\?\s*$/.test(l))return false;if(z.length&&w.some(x=>PRE.test(x))&&!/(надо|нужно|какая|нужна)/.test(l))return true;if(z.some(n=>n.v>=1000)&&/общ\S+\s+сумм|(^|\s)стоит\s/.test(l)&&w.some(x=>PAST.test(x)))return true;return nums(digits(t)).some(n=>n.v>=(/[$€]/.test(cur)?1000:30000))&&(/(^|\s)(стоит|стоят|стоил|будет стоить|обойдется|выйдет|предоплат|аванс)/.test(l)&&w.some(x=>PAST.test(x)||FUT.test(x))||/(^|\s)(надо|нужно|предстоит|осталось)\s+(будет\s+|еще\s+)?(о|за|до)платить/.test(l))};
const isDict=t=>DICT.test(t)&&(/участву/i.test(t)||nums(digits(t)).some(n=>n.v>=1000));
function dictate(text,sender,mem,cur,items1){ // имена вместо id: новых людей ещё нет в списке
  let t=digits(text.replace(DICT,'')),k=0,x='';for(const n of nums(t)){x+=t.slice(k,n.i)+' '+n.v/100+(/^\s*[,.;:!?]/.test(t.slice(n.i+n.n))?'':' ');k=n.i+n.n;while(t[k]===' '&&/^\s*[,.;:!?]/.test(t.slice(k)))k++}t=x+t.slice(k);
  const T=t.split(/\s+/).filter(Boolean).map(z=>{const w=z.replace(/^[«"(]+|[.,;:!?»")]+$/g,'');return{w,l:norm(w),end:/[.;!?]["»)]*$/.test(z),com:/[,:]$/.test(z),num:/^\d+(\.\d+)?$/.test(w)?+w:0}}).filter(z=>z.w&&!/^[—–-]+$/.test(z.w));
  const COST=/^(стоит|стоят|стоил[аои]?|будет|обош.*|вышл[аои]|вышел|по|цена|за|это|еще|рублей|примерно|около|надо|нужно|предстоит|(о|за|до)платить|стоить|обойдется|выйдет|нам|всего|уже)$/,PAY={test:x=>PAST.test(x)||FUT.test(x)},OLDPAY=/^((за|о|про)?плат(ил[аи]?|ит|ят|им)|оплачива(ет|ют)|купил[аи]?|покупа(ет|ют)|берет|берут|взял[аи]?|внес(ла|ли)?)$/,REST=/^(остальн\S+|друг(ие|их))$/,LINK=/^(и|а|но|также|еще|там|вот|потом|плюс)$/;
  const news=[];const know=w=>{const id=who(w,sender,mem);return id?mem.find(m=>m.id===id).name:news.find(n=>{const s=stem(n);return norm(w)===norm(n)||s.length>1&&norm(w).startsWith(s)&&END.test(norm(w).slice(s.length))})};
  const me=mem.find(m=>m.id===sender).name,used=T.map(()=>false);let name=[],i=0;
  const isPre=j=>{if(TOT.test(T[j-1]?.l||''))return false;for(let c=j+1;c<T.length&&c<j+5&&!T[c-1].end&&!T[c-1].com&&!T[c].num;c++){if(TOT.test(T[c].l))break;if(PRE.test(T[c].l)){if(T[c+1]?.num&&!T[c].com)break;return true}}for(let b=j-1;b>=0&&b>j-4&&!T[b].end&&!T[b].num;b--){if(TOT.test(T[b].l))break;if(PRE.test(T[b].l))return true}return false};
  const payNum=j=>{if(isPre(j))return true;if(TOT.test(T[j-1]?.l||''))return false;let b=j-1;if(b>0&&know(T[b].w)&&PAY.test(T[b-1].l))return true;while(b>=0&&/^(по|уже|только|еще|сразу|каждый|пока|вместе|всего|аванс|предоплату)$/.test(T[b].l))b--;return b>=0&&PAY.test(T[b].l)};
  for(;!items1&&i<T.length;i++){const z=T[i];if(/^участву/.test(z.l)||z.num||PAY.test(z.l))break;if(COST.test(z.l)&&T[i+1]?.num)break;name.push(z.w);used[i]=true;if(z.com||z.end){i++;break}}
  if(T[i]&&T[i].num&&name.length)used.fill(false,0,i); // «новый проект корт 4000»: название и есть расход
  let parts=null;const u=T.findIndex(z=>/^участву/.test(z.l));
  if(u>=0){used[u]=true;const P=new Set();let fresh=false;
    // «Глеб и Петя участвуют» тоже бывает, но имена обычно идут после
    for(let j=u+1;j<T.length;j++){const z=T[j],a=T[j+1];
      if(LINK.test(z.l)||/^(только|в|нем|этом|проекте)$/.test(z.l)){used[j]=true;continue}
      if(/^(нов(ый|ая|ые|ого)|участни\S*|человек|зовут|гост\S*)$/.test(z.l)){fresh=true;used[j]=true;continue}
      if(/^(все|всей|компани\S*)$/.test(z.l)){mem.filter(m=>!m.guest).forEach(m=>P.add(m.name));used[j]=true}
      else{let n=know(z.w);if(!n&&!z.num&&(fresh||/^\p{Lu}/u.test(z.w))&&!(a&&(a.num||COST.test(a.l)))&&/^[\p{L}-]{2,14}$/u.test(z.w)){n=z.w[0].toUpperCase()+z.w.slice(1);news.push(n)}
        if(!n)break;if(a&&PAY.test(a.l)&&P.has(n))break;P.add(n);used[j]=true;fresh=false}
      if(z.end)break}
    if(P.size)parts=[...P]}
  parts=parts||mem.filter(m=>!m.guest).map(m=>m.name);
  const items=[];
  T.forEach((z,j)=>{const tot=z.num&&(TOT.test(T[j-1]?.l||'')||TOT.test(T[j+1]?.l||'')&&!z.end&&!z.com);if(!z.num||z.num<10&&!tot||payNum(j)||T.slice(Math.max(0,j-2),j).some(y=>/^остал/.test(y.l)))return;const a=[];let b=j-1;
    for(;b>=0&&a.length<3;b--){const y=T[b];if(y.end||y.num||used[b]||PAY.test(y.l)||REST.test(y.l)||LINK.test(y.l)&&a.length||know(y.w)||y.com&&a.length)break;if(!COST.test(y.l)&&!LINK.test(y.l)&&!TOT.test(y.l)&&!PRE.test(y.l))a.unshift(y.w)}
    if(!a.length&&!z.end&&!z.com)for(let c=j+1;c<T.length&&a.length<2;c++){const y=T[c];if(y.num||PAY.test(y.l)||REST.test(y.l)||LINK.test(y.l)||know(y.w))break;if(!COST.test(y.l)&&!TOT.test(y.l)&&!/^руб/.test(y.l))a.push(y.w);if(y.end||y.com)break}
    const q=a.join(' ').replace(/^(\S{2,})([ую])(?=\s|$)/,(r,b,e)=>b+(e==='у'?'а':'я'))||name.join(' ')||'Расход';items.push({title:q[0].toUpperCase()+q.slice(1),amount:z.num<100&&/[₽֏]/.test(cur)?z.num*1000:z.num,paid:[],plan:null,for:'all',at:j,tot:tot&&!a.length})});
  if(items.some(q=>!q.tot)&&items.some(q=>q.tot))items.splice(0,items.length,...items.filter(q=>!q.tot)); // «корт 4000, тренер 3000, общая сумма 7000»
  const around=j=>{const l=[];for(let c=j-1;c>=0&&c>j-6&&!T[c].end&&!T[c].num;c--){const n=know(T[c].w);if(n)l.unshift(n)}if(!l.length)for(let c=j+1;c<T.length&&c<j+7&&!T[c-1].end&&!T[c].num;c++){const n=know(T[c].w);if(n)l.push(n)}return l},preUsed=new Set();
  const like=(a,b)=>{const p=norm(a).split(/\s+/)[0],q=norm(b),n=Math.max(3,Math.min(p.length,q.length)-2);return p.slice(0,n)===q.slice(0,n)},claims=[];
  T.forEach((z,j)=>{if(!PAY.test(z.l))return;let rest=false,amount=null,each=null,it=[],obj='';const names=[];
    for(let b=j-1;b>=0&&j-b<12;b--){const y=T[b];if(y.end||y.num||PAY.test(y.l)&&!names.length)break;if(REST.test(y.l)){rest=true;break}if(y.l==='все'){names.push(...parts);break}if(/^кажд/.test(y.l)){each=true;continue}if(/^(вместе|вдвоем|втроем|вчетвером)$/.test(y.l)){each=false;continue}const n=know(y.w);if(n&&!/^(мне|меня)$/.test(y.l))names.unshift(n);else if(names.length&&!LINK.test(y.l))break;if(PAY.test(y.l))break}
    const pv=T[j-1];if(!names.length&&!rest&&pv&&!pv.end&&!pv.com&&/^\p{Lu}[\p{Ll}-]{1,13}$/u.test(pv.w)&&!FILL.test(pv.l)&&!COST.test(pv.l)&&!LINK.test(pv.l)&&!items.some(q=>like(q.title,pv.w))){news.push(pv.w);names.push(pv.w)}
    if(!names.length&&!rest&&T[j+1]){if(REST.test(T[j+1].l))rest=true;else{const n=!PREP.test(T[j+1].l)&&know(T[j+1].w);if(n)names.push(n)}}
    for(let c=j+1;c<T.length&&c<j+9;c++){const y=T[c];if(c>j+1&&(PAY.test(y.l)||REST.test(y.l)))break;
      if(y.num&&payNum(c)){amount=y.num;preUsed.add(c);if(/^(по|каждый)$/.test(T[c-1].l)||/^кажд/.test(T[c+1]?.l||''))each=true;if(/^(вместе|всего)$/.test(T[c-1].l)||/^(вместе|в|на)$/.test(T[c+1]?.l||'')&&/^(вместе|сумме|двоих|троих|четверых|всех)$/.test(T[c+1].l+' '+(T[c+2]?.l||'')))each=false;if(T[c+1]?.l==='вместе'||/^(сумме|двоих|троих|четверых)$/.test(T[c+2]?.l||''))each=false}
      else if(!y.num){const f=items.filter(q=>like(q.title,y.w));if(f.length)it.push(...f);else if(T[c-1].l==='за'&&!know(y.w)&&!obj)obj=y.w}
      if(y.end||y.com&&amount&&!it.length&&!obj)break}
    if(!amount)for(let b=j-1;b>=0&&b>j-7&&!T[b].end;b--)if(T[b].num&&isPre(b)&&!preUsed.has(b)){amount=T[b].num;preUsed.add(b);break}
    const who0=!names.length&&!rest&&/ли$/.test(z.l)&&T.slice(Math.max(0,j-6),j+7).some(y=>PRE.test(y.l));
    claims.push({j,it,obj,names,rest,amount,each,who0,past:PAST.test(z.l)})});
  T.forEach((z,j)=>{if(z.num&&isPre(j)&&!preUsed.has(j)&&!(T[j-1]&&PAY.test(T[j-1].l)))claims.push({j,it:[],obj:'',names:around(j),rest:false,amount:z.num,each:null,who0:true,past:true})});
  // «за баню» без цены рядом: название для безымянной суммы
  const what=()=>{const c=T.findIndex((y,j)=>j&&/^за$/.test(T[j-1].l)&&!y.num&&!know(y.w)&&!PRE.test(y.l)&&!TOT.test(y.l));return c<0?'':T[c].w.replace(/([ую])$/,e=>e==='у'?'а':'я').replace(/^./,e=>e.toUpperCase())};
  for(const q of items)if(q.title==='Расход')q.title=what()||q.title;
  if(!items.length&&claims.some(c=>c.amount&&T.some(y=>PRE.test(y.l))))items.push({title:(name.join(' ')||what()||'Расход').replace(/^./,e=>e.toUpperCase()),amount:0,paid:[],plan:null,for:'all',at:0});
  for(const c of claims){ // к какому расходу относится оплата
    if(!c.it.length&&c.obj)c.it=items.filter(q=>like(q.title,c.obj));
    if(!c.it.length&&c.obj&&c.amount){const o=c.obj.replace(/([ую])$/,e=>e==='у'?'а':'я'),q={title:o[0].toUpperCase()+o.slice(1),amount:c.amount*(c.each&&c.names.length||1),paid:[],plan:null,for:'all',at:c.j};items.push(q);c.it=[q]}
    if(!c.it.length){const b=items.filter(q=>q.at<c.j).at(-1)||items[0];if(b)c.it=[b];else if(c.amount){const q={title:name.join(' ')||'Расход',amount:c.amount*(c.each&&c.names.length||1),paid:[],plan:null,for:'all',at:c.j};items.push(q);c.it=[q]}}}
  for(const c of claims.sort((a,b)=>a.rest-b.rest))for(const q of new Set(c.it)){
    let l=c.names;if(c.rest){const busy=new Set(items.flatMap(z=>[...z.paid.flatMap(g=>g.names),...(z.plan||[])]));l=parts.filter(n=>!busy.has(n))}else if(!l.length&&!c.who0)l=[me];
    if(!l.length&&!c.who0)continue;let v=c.amount;if(v&&v<100&&!q.amount&&/[₽֏]/.test(cur))v*=1000;if(v&&v<1000&&q.amount>=1000&&v*1000<=q.amount)v*=1000;
    if(c.past)q.paid.push({names:l,amount:v,each:c.each});else q.plan=l}
  parts=[...new Set([...parts,...items.flatMap(q=>[...q.paid.flatMap(g=>g.names),...(q.plan||[])])])];
  const title=name.join(' ')||items[0]?.title||'Новый проект';
  return{name:title[0].toUpperCase()+title.slice(1),parts,items:items.map(({at,tot,...q})=>q)}}
// Проверка разбора: предоплата не может быть отдельным расходом или прибавкой к общей сумме
function settleDraft(d,text){
  if(!/(предоплат|аванс|задат)/i.test(text))return d;
  const pre=d.items.filter(q=>PRE.test(norm(q.title))),main=d.items.filter(q=>!pre.includes(q));
  if(pre.length&&main.length){for(const p of pre){main[0].paid.push({names:p.paid[0]?.names||[],amount:p.amount||null,each:p.paid[0]?.each??null})}d.items=main}
  const said=nums(digits(text)).flatMap(n=>[n.v/100,n.v*10]);
  for(const q of d.items){const pay=q.paid.reduce((a,g)=>a+(g.amount||0)*(g.each&&g.names.length||1),0);if(pay&&q.amount&&!said.includes(q.amount)&&said.includes(q.amount-pay))q.amount-=pay}
  return d}
module.exports={norm,stem,ME,PREP,ALL,who,nums,digits,parse,shares,payOf,paidSum,restOf,nets,payMap,settle,ledger,pairs,dishes,project,prjRecs,isCost,isDict,dictate,settleDraft};
