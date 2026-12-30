'use strict';
const test=require('node:test'),A=require('node:assert/strict'),store=require('../src/store'),create=require('../src/bot'),L=require('../src/logic');
const U={gleb:{id:1,first_name:'Gleb'},petya:{id:2,first_name:'Петя'},mark:{id:3,first_name:'Марк'}};
const HIDDEN=/^\/(dolgi|istoriya|proekt|uchastniki)/;
function world({ask,hear,limit,ephemeral=true,plain=false,fadeMs=1e6,noteMs=15}={}){
  const db=store(':memory:'),sent=[],logs=[];let mid=100,uid=0,eid=0;const box=new Map(),qs=new Map();
  const tg={async call(k,b){ if(b.text!==undefined){A.ok(b.text.length>0&&b.text.length<4096,'длина');A.equal((b.text.match(/<b>/g)||[]).length,(b.text.match(/<\/b>/g)||[]).length);
      for(const r of b.reply_markup?.inline_keyboard||[])for(const x of r)A.ok(x.url||Buffer.byteLength(x.callback_data)<=64&&x.text,'кнопка '+x.callback_data)}
      sent.push([k,b]);const E=b.ephemeral_message_parameters;if(E){if(!ephemeral)throw Error('Bad Request: ephemeral');A.ok(E.receiver_user_id);if(!E.callback_query_id&&!b.reply_parameters?.ephemeral_message_id)throw Error('Bad Request: not eligible');if(E.callback_query_id)A.equal(qs.get(E.callback_query_id),E.receiver_user_id)
        const m={...b,message_id:0,ephemeral_message_id:++eid,to:E.receiver_user_id};box.set('e'+eid,m);return m}
      if(b.reply_parameters)A.ok(b.reply_parameters.message_id>0);
      if(k==='editEphemeralMessageText'){const m=box.get('e'+b.ephemeral_message_id);A.ok(m);A.equal(m.to,b.receiver_user_id);Object.assign(m,{text:b.text,reply_markup:b.reply_markup})}if(k==='deleteEphemeralMessage')box.delete('e'+b.ephemeral_message_id);
      if(k==='sendMessage'){const m={message_id:++mid,...b};box.set(mid,m);return m}if(k==='editMessageText'){A.ok(box.has(b.message_id));Object.assign(box.get(b.message_id),{text:b.text,reply_markup:b.reply_markup})}if(k==='deleteMessage')box.delete(b.message_id);if(k==='getChatMemberCount')return 6;if(k==='getChatMember'){if(b.user_id===404)throw Error('нет');return{user:{id:b.user_id,username:{55:'mark_k'}[b.user_id]}}}return true},file:async()=>Buffer.from('x')};
  const bot=create({tg,db,ask,hear,limit,fadeMs,noteMs,username:'raschet_bot',log:(...a)=>logs.push(a.join(' '))}),chat={id:-5,type:'supergroup',title:'Друзья'};
  const last=()=>[...box.values()].at(-1),W={db,sent,logs,box,last,c:()=>db.chat(-5),
    async msg(u,text,o={}){const n=++mid;await bot.handle({message:{message_id:n,from:U[u],chat,text,...(ephemeral&&!plain&&HIDDEN.test(text||'')&&{message_id:0,ephemeral_message_id:++eid}),...o}});return last()},
    async reply(u,text,to=last(),o={}){return W.msg(u,text,{reply_to_message:{message_id:to.message_id,from:{is_bot:true}},...o})},
    btns:(m=last())=>(m.reply_markup?.inline_keyboard||[]).flat(),
    async tap(u,label,m=last()){const b=W.btns(m).find(b=>(/^\d$/.test(label)?b.text===label:b.text.includes(label)));A.ok(b,`нет кнопки «${label}» в: ${W.btns(m).map(b=>b.text).join(' | ')}\n${m.text}`);const e=m.ephemeral_message_id;if(e)A.equal(m.to,U[u].id);qs.set('q'+(++uid),U[u].id);await bot.handle({callback_query:{id:'q'+uid,from:U[u],message:{message_id:m.message_id,chat,...(e&&{ephemeral_message_id:e})},data:b.callback_data}});return box.get(e?'e'+e:m.message_id)||last()},
    raw:u=>bot.handle(u),
    async setup(){await bot.handle({my_chat_member:{chat,old_chat_member:{status:'left'},new_chat_member:{status:'member'}}});const h=last();await W.tap('gleb','Добавить людей');await W.reply('gleb','Глеб, Петя, Марк, Роман, Тимур');await W.tap('gleb','Я участвую',h);await W.tap('gleb','Глеб',last());await W.tap('petya','Я участвую',h)},
    async type(u,m,n){for(const x of String(n))await W.tap(u,x,m);return W.tap(u,'Записать',m)},
    pub:()=>[...box.values()].filter(m=>!m.ephemeral_message_id),
    name:n=>W.c().mem.find(m=>m.name===n).id,
    ok(){const c=W.c(),v=Object.values(L.nets(c.recs,c.mem,c.cur,false));A.equal(v.reduce((a,b)=>a+b,0),0);A.deepEqual(logs.filter(x=>x.startsWith('ошибка')),[])}};
  return W}
test('участники: привязка имён и повторы',async()=>{const w=world();await w.setup();const c=w.c();
  A.deepEqual(c.mem.map(m=>[m.name,m.tg]),[['Глеб',1],['Петя',2],['Марк',undefined],['Роман',undefined],['Тимур',undefined]]);w.ok()});
test('расход: команда, ответ, подтверждение, двойное нажатие',async()=>{const w=world();await w.setup();
  const p=await w.msg('gleb','/rashod@raschet_bot');A.ok(p.reply_markup.force_reply);const d=await w.reply('gleb','Петя купил мясо за 2300');
  A.match(d.text,/Мясо.*2\u00a0300/);A.match(d.text,/Оплата: Петя/);A.match(d.text,/по 460/);A.ok(!w.box.has(p.message_id));
  await w.tap('mark','Добавить',d);const n=w.c().recs.length;await w.raw({callback_query:{id:'z',from:U.gleb,message:{message_id:d.message_id,chat:{id:-5,type:'supergroup'}},data:'dyes'}});A.equal(w.c().recs.length,n);A.equal(n,1);
  A.match(d.text,/подтверждение: Марк/);const h=await w.msg('gleb','/dolgi');A.match(h.text,/Глеб → Петя: <b>460/);
  await w.tap('gleb','Перевод сделан: Глеб',h);A.equal(w.c().recs.at(-1).amt,46000);A.doesNotMatch(h.text,/Глеб → Петя: <b>/);const t=w.last();A.ok(!t.ephemeral_message_id);A.match(t.text,/Перевод:.*Подтверждение: Глеб/s);await w.tap('gleb','Отменить перевод',t);A.match(t.text,/отменён/);await w.tap('gleb','Кто кому должен',t);A.match(w.last().text,/Глеб → Петя: <b>460/);A.ok(w.last().ephemeral_message_id);
  const n2=w.pub().length;await w.tap('gleb','Перевели другую',h);if(!/Сумма:/.test(h.text))await w.tap('gleb','Глеб → Петя',h);await w.type('gleb',h,100);A.equal(w.pub().length,n2+1);A.match(w.last().text,/Глеб → Петя, <b>100/);A.match(h.text,/Глеб → Петя: <b>360/);w.ok()});
test('устаревшая кнопка перевода не создаёт запись',async()=>{const w=world();await w.setup();await w.msg('gleb','/rashod мясо 1000 на всех');await w.tap('gleb','Добавить');const h=await w.msg('gleb','/dolgi'),b=w.btns(h).find(b=>b.text.includes('Петя')).callback_data;
  const go=()=>w.raw({callback_query:{id:'z',from:U.gleb,message:{message_id:0,ephemeral_message_id:h.ephemeral_message_id,chat:{id:-5,type:'supergroup'}},data:b}});await Promise.all([go(),go()]);A.equal(w.c().recs.filter(r=>r.kind==='pay').length,1);w.ok()});
test('правка: сумма, название, плательщик, люди, доли, проект, удаление',async()=>{const w=world();await w.setup();const d=await w.msg('gleb','/rashod мясо 1000 на всех');await w.tap('gleb','Добавить',d);
  const r=()=>w.c().recs[0],E=async(l,t)=>{await w.tap('gleb','Изменить расход');await w.tap('gleb',l);if(t)await w.reply('gleb',t,w.last())};
  await w.tap('gleb','Изменить расход',d);await w.tap('gleb','Сумму',d);await w.type('gleb',w.last(),1500);A.equal(r().amt,150000);A.match(d.text,/Сумма изменена.*1\u00a0500/s);await E('Название','рёбра.');A.equal(r().title,'Рёбра');await E('Кто платил');await w.tap('gleb','Марк');A.equal(r().payer,w.name('Марк'));await w.tap('gleb','Готово');
  await E('На кого делим');await w.tap('gleb','Роман');A.equal(r().parts.length,4);await w.tap('gleb','Впишу суммы');let m=await w.reply('gleb','Глеб 1000, Петя 400');A.match(m.text,/чтобы они сошлись/);
  const q=[...w.box.values()].findLast(m=>m.reply_markup?.force_reply);m=await w.reply('gleb','Глеб 1000, Петя 500',q);A.match(m.text,/Доли: Глеб 1\u00a0000/);
  await E('Оплату по частям','Глеб 1000');A.equal(L.restOf(r()),50000);const h=await w.msg('gleb','/dolgi');A.match(h.text,/осталось 500/);await w.tap('gleb','Внести оплату',h);await w.tap('gleb','Марк',h);A.match(h.text,/платит Марк/);await w.tap('gleb','Вся сумма',h);A.equal(L.restOf(r()),0);
  await w.msg('gleb','/istoriya');const e=await w.tap('gleb','Изменить 1');await w.tap('gleb','Удалить',e);A.ok(r().del);await w.tap('gleb','Вернуть',e);A.ok(!r().del);A.match(e.text,/последняя правка: Глеб/);w.ok()});
test('предоплата, частичная оплата и исправление текста',async()=>{const w=world();await w.setup();const d=await w.msg('gleb','/rashod Баня стоит 30000, Глеб, Петя и Тимур оплатили по 7000');A.match(d.text,/Осталось оплатить: 9\u00a0000/);A.match(d.text,/Когда оплатят всё/);
  await w.tap('gleb','Изменить текст',d);await w.reply('gleb','Баня, общая сумма 30, а 7 это предоплата, внёс Глеб',w.last());A.match(w.box.get(d.message_id).text,/30\u00a0000/);A.match(w.box.get(d.message_id).text,/Осталось оплатить: 23\u00a0000/);
  await w.tap('gleb','Добавить',d);A.equal(w.c().recs.length,1);w.ok()});
test('проект целиком с новым человеком',async()=>{const w=world();await w.setup();await w.msg('gleb','/proekt');await w.tap('gleb','Создать проект');const d=await w.reply('gleb','Новый проект теннис в субботу. Участвуют я, Петя и новый участник Паша. Корт стоит 4000, тренер 3000. Паша оплатил корт, остальные платят за тренера',w.last());
  A.match(d.text,/Новые люди, не из чата: Паша/);await w.tap('gleb','Создать проект',d);const c=w.c();A.equal(c.prj.length,1);A.equal(c.recs.length,2);A.equal(c.prj[0].parts.length,3);A.ok(c.mem.find(m=>m.name==='Паша').guest);A.equal(c.active,c.prj[0].id);
  const x=await w.msg('gleb','/rashod мячи 900');A.match(x.text,/Проект: Теннис/);A.match(x.text,/по 300/);await w.tap('gleb','Добавить',x);
  const p=await w.msg('gleb','/proekt');await w.tap('gleb','Без проекта'.toLowerCase().replace('без','без'),p);A.equal(w.c().active,null);const y=await w.msg('gleb','/rashod такси 500');A.match(y.text,/по 100/);A.doesNotMatch(y.text,/Паша/);w.ok();
  const z=await w.msg('gleb','/proekt Пикник: Олег, Марина');A.match(z.text,/Пикник.*создан/);A.equal(w.c().prj[1].parts.length,2)});
test('голос, сбой распознавания, ответ на голосовое командой',async()=>{let ok=false;const w=world({hear:async()=>{if(!ok)throw Error('нет');return'Петя купил мясо за две тысячи триста'}});await w.setup();const p=await w.msg('gleb','/rashod');const v={voice:{file_id:'f',duration:3}};
  let m=await w.reply('gleb',undefined,p,v);A.match(m.text,/Не получилось/);A.ok(w.box.has(p.message_id));ok=true;m=await w.reply('gleb',undefined,p,v);A.match(m.text,/Распознано/);A.match(m.text,/2\u00a0300/);
  m=await w.msg('gleb','/rashod',{reply_to_message:{message_id:7,from:U.petya,...v}});A.match(m.text,/Добавить расход/);w.ok()});
test('ИИ: расход, перевод, чепуха, сбой',async()=>{let a;const w=world({ask:async()=>{if(a instanceof Error)throw a;return a}});await w.setup();
  a={kind:'expenses',members:'all',items:[{title:'пицца',amount:2400,paid:[{names:['Глеб'],amount:null,each:null}],plan:null,for:['Глеб','Петя'],shares:null}]};let m=await w.msg('gleb','/rashod пицца');A.match(m.text,/по 1\u00a0200/);
  a={kind:'payment',from:'Петя',to:'Глеб',amount:500};m=await w.msg('gleb','/rashod Петя вернул 500');A.match(m.text,/Петя → Глеб/);await w.tap('gleb','Добавить',m);
  a={kind:'none'};m=await w.msg('gleb','/rashod привет');A.match(m.text,/Не нашёл/);
  a={kind:'expenses',items:[{title:'Баня',amount:30000,paid:[{names:[],amount:7000}],for:'all'}]};m=await w.msg('gleb','/rashod баня');A.ok(!w.btns(m).some(b=>b.text==='Добавить'));await w.tap('gleb','Внёс: Марк',m);A.match(m.text,/Марк 7\u00a0000/);await w.tap('gleb','Добавить',m);
  a={kind:'expenses',items:[{title:'<b>Х</b>',amount:null,paid:[{names:['Глеб']}],for:'all'}]};m=await w.msg('gleb','/rashod что-то');await w.tap('gleb','Вписать сумму',m);await w.type('gleb',w.last(),450);A.match(w.box.get(m.message_id).text,/&lt;b&gt;.*450/);
  a={kind:'expenses',items:'мусор'};m=await w.msg('gleb','/rashod мясо 100');A.match(m.text,/по простым правилам/);a=Error('сеть');m=await w.msg('gleb','/rashod мясо 100');A.match(m.text,/по 20/);w.ok()});
test('неизвестный человек, гость, слияние имён, чужие сообщения',async()=>{const w=world();await w.setup();const p=await w.msg('mark','/rashod');let m=await w.reply('mark','такси 500 на всех',p);A.match(m.text,/Оплата: Марк/);
  U.x={id:9,first_name:'Rom'};m=await w.msg('x','/rashod такси 600 на всех');A.match(m.text,/кто вы в списке/);await w.tap('gleb','Роман',m);A.equal(w.c().mem.find(m=>m.name==='Роман').tg,undefined);await w.tap('x','Роман',m);A.match(w.last().text,/Оплата: Роман/);
  const n=w.sent.length;await w.msg('gleb','мясо 2300 на всех');await w.msg('gleb','/dolgi@other_bot');A.equal(w.sent.length,n);
  await w.raw({message:{message_id:1,from:U.gleb,chat:{id:-5,type:'group'},migrate_to_chat_id:-99}});A.equal(w.db.chat(-99).mem.length,5);A.equal(w.db.chat(-5).mem.length,0)});
test('правила предупреждают о незнакомых именах',async()=>{const w=world();await w.setup();let m=await w.msg('gleb','/rashod Баня стоит 30000, Глеб и Олег оплатили по 7000');A.match(m.text,/кто это: Олег/);m=await w.msg('gleb','/rashod Петя купил мясо 2300, без Марка');A.doesNotMatch(m.text,/кто это/);A.match(m.text,/по 575/);w.ok()});
test('долг показан как долг',async()=>{const w=world();await w.setup();const m=await w.msg('gleb','/rashod Марк должен Тимуру 1450');A.match(m.text,/Записать долг\?/);A.match(m.text,/Марк → Тимур, <b>1\u00a0450/);A.doesNotMatch(m.text,/Делим/);await w.tap('gleb','Добавить',m);A.match(m.text,/Записано/);A.match((await w.msg('gleb','/dolgi')).text,/Марк → Тимур: <b>1\u00a0450/);w.ok()});
test('случайные операции: сумма балансов ноль',async()=>{const w=world();await w.setup();let s=7;const R=n=>(s=(s*1103515245+12345)%2147483648)%n,N=['Глеб','Петя','Марк','Роман','Тимур'];
  for(let i=0;i<60;i++){const m=await w.msg('gleb',`/rashod ${N[R(5)]} оплатил такси ${100+R(9000)} ${R(2)?'на всех':'кроме '+N[R(5)]}`);await w.tap('gleb','Добавить',m);if(!R(3)){const h=await w.msg('gleb','/dolgi');if(w.btns(h).some(b=>b.text.includes('Перевод сделан')))await w.tap('gleb','Перевод сделан',h)}}
  w.ok();for(let i=0;i<30;i++){const h=await w.msg('gleb','/dolgi');if(!w.btns(h).some(b=>b.text.includes('Перевод сделан')))break;await w.tap('gleb','Перевод сделан',h)}A.match((await w.msg('gleb','/dolgi')).text,/Все в расчёте/);const h=await w.msg('gleb','/istoriya');await w.tap('gleb','Раньше',h);A.match(h.text,/страница 2/);await w.tap('gleb','Только переводы',h);A.match(h.text,/После него/);w.ok()});

test('справки видит только спросивший, запасной путь исчезает сам',async()=>{const w=world();await w.setup();await w.msg('gleb','/rashod мясо 1000 на всех');await w.tap('gleb','Добавить');const n=w.pub().length;
  for(const q of['/dolgi','/istoriya','/proekt','/uchastniki']){const m=await w.msg('gleb',q);A.ok(m.ephemeral_message_id,q);await w.tap('gleb','Скрыть',m);A.ok(![...w.box.values()].includes(m))}A.equal(w.pub().length,n);
  let h=await w.msg('gleb','/istoriya');await w.tap('gleb','Изменить 1',h);await w.tap('gleb','Кто платил',h);await w.tap('gleb','Марк',h);A.equal(w.pub().length,n);await new Promise(r=>setTimeout(r,40));A.equal(w.pub().length,n+1);A.match(w.pub().at(-1).text,/изменена.*Оплата: Марк/s);
  h=await w.msg('gleb','/istoriya');await w.tap('gleb','Изменить 1',h);await w.tap('gleb','Удалить',h);A.match(w.pub().at(-1).text,/удалена/);w.ok();
  const f=world({plain:true,fadeMs:60});await f.setup();await f.msg('gleb','/rashod мясо 1000 на всех');await f.tap('gleb','Добавить');
  for(const q of['/dolgi','/istoriya','/proekt','/uchastniki']){const m=await f.msg('gleb',q);A.ok(!m.ephemeral_message_id);A.equal(m.text,'Нажмите, и ответ увидите только вы.');await f.tap('petya','Показать',m);A.ok(f.box.has(m.message_id));A.equal(f.last().to,2);await f.tap('gleb','Показать',m);A.ok(!f.box.has(m.message_id));A.equal(f.last().to,1);A.notEqual(f.last().text,m.text)}
  const z=await f.msg('gleb','/dolgi');await new Promise(r=>setTimeout(r,110));A.ok(!f.box.has(z.message_id));A.equal(f.db.tmp().length,0);
  const g=world({ephemeral:false});await g.setup();const k=await g.msg('gleb','/dolgi');await g.tap('gleb','Показать',k);A.equal(g.last().chat_id,1);A.match(g.last().text,/Кто кому должен/);A.ok(!g.pub().some(m=>m.chat_id===-5&&/<b>Кто кому должен/.test(m.text)));
  await g.raw({message:{message_id:5,from:U.gleb,chat:{id:1,type:'private'},text:'/versiya'}});A.match(g.last().text,/не принято Telegram: \d+, последняя причина: Bad Request/)});
const tag=(text,...l)=>[text,{entities:l.map(x=>typeof x==='string'?{type:'mention',offset:text.indexOf(x),length:x.length}:{type:'text_mention',offset:text.indexOf(x.s),length:x.s.length,user:x.user})}];
test('люди через @',async()=>{const w=world();await w.setup();const un=n=>w.c().mem.find(m=>m.name===n)?.un,P=async()=>{const m=await w.msg('gleb','/uchastniki');await w.tap('gleb','Добавить людей',m);return w.last()},R=async(t,p,...l)=>{const[a,o]=tag(t,...l);return w.reply('gleb',a,p,o)};
  await R('@mark_k Марк, @rom Роман',await P(),'@mark_k','@rom');A.equal(un('Марк'),'mark_k');A.equal(un('Роман'),'rom');
  let m=await R('@tim',await P(),'@tim');A.match(m.text,/Кто это: <code>@tim/);await w.tap('petya','Тимур',m);A.equal(un('Тимур'),'tim');A.ok(!w.box.has(m.message_id));
  m=await R('@oleg_1',await P(),'@oleg_1');A.ok(m.reply_markup.force_reply);await w.reply('gleb','Олег',m);A.equal(un('Олег'),'oleg_1');
  await R('Серёга',await P(),{s:'Серёга',user:{id:77,first_name:'Серёга'}});A.equal(w.c().mem.find(m=>m.tg===77).name,'Серёга');A.equal(w.c().mem.length,7);
  U.y2={id:3,first_name:'Mark K',username:'Mark_K'};m=await w.msg('y2','/rashod такси 700 на всех');A.match(m.text,/Оплата: Марк/);A.equal(w.c().mem.find(m=>m.name==='Марк').tg,3);
  const X=async(t,...l)=>{const[a,o]=tag(t,...l);return w.msg('gleb',a,o)};
  A.match((await X('/rashod @mark_k должен @tim 1450','@mark_k','@tim')).text,/Марк → Тимур/);A.match((await X('/rashod перевёл @mark_k 500','@mark_k')).text,/Глеб → Марк/);A.match((await X('/rashod @tim оплатил баню 5000','@tim')).text,/Оплата: Тимур/);
  A.match((await X('/rashod мясо 500 @nobody','@nobody')).text,/Не знаю, кто это: <code>@nobody/);
  m=await X('/uchastniki @vv Вика','@vv');A.match(m.text,/В списке: Вика/);A.ok(!m.ephemeral_message_id);A.equal(un('Вика'),'vv');
  m=await w.msg('gleb','/uchastniki');A.match(m.text,/Марк <code>@mark_k/i);A.doesNotMatch(m.text,/не привязан/);w.ok()});

test('имена как в телефоне: отметка без ника и контакты через личку',async()=>{const w=world();await w.setup();const pm={id:1,type:'private'},D=async o=>{await w.raw({message:{message_id:900,from:U.gleb,chat:pm,...o}});return w.last()},C=(first_name,user_id,last_name)=>D({contact:{phone_number:'+70000000000',first_name,last_name,user_id}});
  let m=await w.msg('gleb','/uchastniki');await w.tap('gleb','Добавить людей',m);const[a,o]=tag('Тимурчик',{s:'Тимурчик',user:{id:88,first_name:'Timur Official'}});m=await w.reply('gleb',a,w.last(),o);A.match(m.text,/Кто это: Тимурчик/);const nid=w.name('Тимур');await w.tap('gleb','Тимур',m);A.equal(w.c().mem.find(m=>m.id===nid).name,'Тимурчик');A.equal(w.c().mem.find(m=>m.id===nid).tg,88);
  A.match((await C('Марк',55)).text,/в какую группу/);m=await w.msg('gleb','/uchastniki');const url=w.btns(m).find(b=>b.url).url;m=await D({text:'/start '+url.split('start=')[1]});A.match(m.text,/Друзья/);
  m=await C('Марк',55);A.match(m.text,/В списке: Марк\./);const y=w.c().mem.find(m=>m.name==='Марк');A.equal(y.tg,55);A.equal(y.un,'mark_k');
  const den=w.name('Роман');m=await C('Ромашка',404,'Работа');A.match(m.text,/кто это в списке/);await w.raw({callback_query:{id:'c',from:U.gleb,message:{message_id:m.message_id,chat:pm},data:'ct:'+den}});A.equal(w.c().mem.find(m=>m.id===den).name,'Ромашка');A.match(m.text,/В списке: Ромашка/);
  m=await C('Паша');A.match(m.text,/не указан/);m=await C('123');A.match(m.text,/Не смог взять имя/);A.match((await D({text:'/start add_zzz'})).text,/устарела/);A.equal(w.c().mem.length,6);
  await new Promise(r=>setTimeout(r,40));A.ok(w.pub().some(m=>m.chat_id===-5&&/В списке: Марк, Ромашка, Паша/.test(m.text)));A.ok(!JSON.stringify(w.c()).includes('7000000'));w.ok()});

test('сумма кнопками: быстрые нажатия, копейки, свой выбор людей, запасной вопрос',async()=>{const w=world();await w.setup();await w.msg('gleb','/rashod мясо 1000 на всех');await w.tap('gleb','Добавить');const h=await w.msg('petya','/dolgi');await w.tap('petya','Перевели другую',h);A.match(h.text,/Какой это перевод/);await w.tap('petya','Марк → Глеб',h);
  const n=w.pub().length;await Promise.all(['1','5','0'].map(x=>w.tap('petya',x,h)));A.match(h.text,/150/);A.match(h.text,/Останется: 50/);await w.tap('petya','⌫',h);await w.tap('petya',',',h);await w.tap('petya','5',h);A.match(h.text,/15,5/);A.equal(w.pub().length,n);await w.tap('petya','Записать',h);A.equal(w.c().recs.at(-1).amt,1550);A.equal(w.c().recs.at(-1).from,w.name('Марк'));A.match(h.text,/Марк → Глеб: <b>184,50/);
  await w.tap('petya','Перевели другую',h);await w.tap('petya','Другие люди',h);await w.tap('petya','Роман',h);await w.tap('petya','Тимур',h);await w.type('petya',h,1234567);A.equal(w.c().recs.at(-1).amt,123456700);w.ok();
  const g=world({plain:true});await g.setup();await g.msg('gleb','/rashod Марк должен Тимуру 1450');await g.tap('gleb','Добавить');const p=await g.msg('gleb','/dolgi');await g.tap('gleb','Показать',p);const k=g.last();await g.tap('gleb','Перевели другую',k);A.match(k.text,/Марк → Тимур/);await g.type('gleb',k,500);A.match(k.text,/950/);g.ok()});
