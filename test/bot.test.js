'use strict';
const test=require('node:test'),A=require('node:assert/strict'),store=require('../src/store'),create=require('../src/bot'),L=require('../src/logic');
const U={gleb:{id:1,first_name:'Gleb'},petya:{id:2,first_name:'Петя'},mark:{id:3,first_name:'Марк'}};
const HIDDEN=/^\/(rashod|tablo|dolgi|istoriya|proekt|uchastniki)/;
function world({ask,hear,limit,ephemeral=true,plain=false,fadeMs=1e6,noteMs=15,boardMs=3}={}){
  const db=store(':memory:'),sent=[],logs=[];let mid=100,uid=0,eid=0;const box=new Map(),qs=new Map();
  const tg={async call(k,b){ if(b.text!==undefined){A.ok(b.text.length>0&&b.text.length<4096,'длина');A.equal((b.text.match(/<b>/g)||[]).length,(b.text.match(/<\/b>/g)||[]).length);
      for(const r of b.reply_markup?.inline_keyboard||[])for(const x of r)A.ok(x.url||Buffer.byteLength(x.callback_data)<=64&&x.text,'кнопка '+x.callback_data)}
      sent.push([k,b]);const E=b.ephemeral_message_parameters;if(E){if(!ephemeral)throw Error('Bad Request: ephemeral');A.ok(E.receiver_user_id);if(!E.callback_query_id&&!b.reply_parameters?.ephemeral_message_id)throw Error('Bad Request: not eligible');if(E.callback_query_id)A.equal(qs.get(E.callback_query_id),E.receiver_user_id)
        const m={...b,message_id:0,ephemeral_message_id:++eid,to:E.receiver_user_id};box.set('e'+eid,m);return m}
      if(b.reply_parameters)A.ok(b.reply_parameters.message_id>0);
      if(k==='editEphemeralMessageText'){const m=box.get('e'+b.ephemeral_message_id);A.ok(m);A.equal(m.to,b.receiver_user_id);Object.assign(m,{text:b.text,reply_markup:b.reply_markup})}if(k==='deleteEphemeralMessage')box.delete('e'+b.ephemeral_message_id);
      if(k==='sendMessage'){const m={message_id:++mid,...b};box.set(mid,m);return m}if(k==='editMessageText'){if(!box.has(b.message_id))throw Error('Bad Request: message to edit not found');Object.assign(box.get(b.message_id),{text:b.text,reply_markup:b.reply_markup})}if(k==='deleteMessage')box.delete(b.message_id);if(k==='answerCallbackQuery'&&b.url)W.url=b.url;if(k==='getChatMemberCount'){A.equal(b.chat_id,-5);return 6}if(k==='getChatMember'){if(b.user_id===404)throw Error('нет');return{status:b.user_id===66?'left':'member',user:{id:b.user_id,username:{55:'mark_k'}[b.user_id]}}}return true},file:async()=>Buffer.from('x')};
  const bot=create({tg,db,ask,hear,limit,fadeMs,noteMs,boardMs,username:'raschet_bot',log:(...a)=>logs.push(a.join(' '))}),chat={id:-5,type:'supergroup',title:'Друзья'};
  const last=()=>[...box.values()].at(-1);var W={db,sent,logs,box,last,c:()=>db.chat(-5),
    async msg(u,text,o={}){const n=++mid;await bot.handle({message:{message_id:n,from:U[u],chat,text,...(ephemeral&&!plain&&HIDDEN.test(text||'')&&{message_id:0,ephemeral_message_id:++eid}),...o}});return last()},
    async reply(u,text,to=last(),o={}){return W.msg(u,text,{reply_to_message:{message_id:to.message_id,from:{is_bot:true}},...o})},
    btns:(m=last())=>(m.reply_markup?.inline_keyboard||[]).flat(),
    async tap(u,label,m=last()){const b=W.btns(m).find(b=>(/^\d$/.test(label)?b.text===label:b.text.includes(label)));A.ok(b,`нет кнопки «${label}» в: ${W.btns(m).map(b=>b.text).join(' | ')}\n${m.text}`);const e=m.ephemeral_message_id;if(e)A.equal(m.to,U[u].id);qs.set('q'+(++uid),U[u].id);await bot.handle({callback_query:{id:'q'+uid,from:U[u],message:{message_id:m.message_id,chat:m.chat_id>0?{id:m.chat_id,type:'private'}:chat,...(e&&{ephemeral_message_id:e})},data:b.callback_data}});return box.get(e?'e'+e:m.message_id)||last()},
    raw:u=>bot.handle(u),
    // личка с ботом: сообщение, ссылка вида t.me/бот?start=…, кнопка группы, которая задаёт вопрос в личке
    async dm(u,text,o={}){const n=++mid;await bot.handle({message:{message_id:n,from:U[u],chat:{id:U[u].id,type:'private'},text,...o}});return last()},
    open:(u,url)=>W.dm(u,'/start '+url.split('start=')[1]),
    async ask(u,label,m){await W.tap(u,label,m);const p=last();A.ok(p.reply_markup.force_reply,'нет вопроса');A.equal(p.chat_id,m.chat_id>0?U[u].id:-5);W.q=p;return p},
    async ans(u,text){await W.reply(u,text,W.q);return last()},
    link:()=>'?start=r_'+W.c().tok,async add(u,text){let d=await W.msg(u,'/rashod '+text);if(!d.ephemeral_message_id){await W.tap(u,'Проверить',d);d=last()}await W.tap(u,'Добавить',d);return W.pub().at(-1)},
    async setup(){await bot.handle({my_chat_member:{chat,old_chat_member:{status:'left'},new_chat_member:{status:'member'}}});const h=last();const n=W.pub().length;await W.msg('gleb','/uchastniki Глеб, Петя, Марк, Роман, Тимур');A.equal(W.pub().length,n+(ephemeral&&!plain?0:1));await W.tap('gleb','Я участвую',h);await W.tap('gleb','Глеб',last());await W.tap('petya','Я участвую',h);if(ephemeral)await W.tap('petya','Петя',last()).catch(()=>{});await new Promise(r=>setTimeout(r,noteMs+15))},
    async type(u,m,n){for(const x of String(n))await W.tap(u,x,m);return W.tap(u,'Записать',m)},
    pub:()=>[...box.values()].filter(m=>!m.ephemeral_message_id&&m.chat_id===-5&&m.message_id!==W.c().board?.id),board:()=>box.get(W.c().board?.id),wait:()=>new Promise(r=>setTimeout(r,noteMs+25)),
    name:n=>W.c().mem.find(m=>m.name===n).id,
    ok(){const c=W.c(),v=Object.values(L.nets(c.recs,c.mem,c.cur,false));A.equal(v.reduce((a,b)=>a+b,0),0);A.deepEqual(logs.filter(x=>x.startsWith('ошибка')),[])}};
  return W}
test('участники: привязка имён и повторы',async()=>{const w=world();await w.setup();const c=w.c();
  A.deepEqual(c.mem.map(m=>[m.name,m.tg]),[['Глеб',1],['Петя',2],['Марк',undefined],['Роман',undefined],['Тимур',undefined]]);w.ok()});
test('расход из лички: в группе одна строка',async()=>{const w=world();await w.setup();const n0=w.pub().length;
  const p=await w.open('gleb',w.link());A.ok(p.reply_markup.force_reply);A.equal(p.chat_id,1);A.match(p.text,/Друзья/);
  const d=await w.dm('gleb','Петя купил мясо за 2300');A.match(d.text,/Мясо.*2\u00a0300/);A.match(d.text,/Оплата: Петя/);A.match(d.text,/по 460/);A.ok(!w.box.has(p.message_id));A.equal(w.pub().length,n0);
  await Promise.all([w.tap('gleb','Добавить',d),w.raw({callback_query:{id:'z',from:U.gleb,message:{message_id:d.message_id,chat:{id:1,type:'private'}},data:'dyes'}})]);A.equal(w.c().recs.length,1);A.match(d.text,/Записано/);
  A.equal(w.pub().length,n0+1);const g=w.pub().at(-1);A.equal(g.text,'<b>Мясо, 2\u00a0300\u00a0₽</b>. Оплата: Петя, с каждого по 460\u00a0₽. Записано от: Глеб.');
  // дальше можно просто писать в личку
  const d2=await w.dm('gleb','такси 500 на всех');await w.tap('gleb','Отмена',d2);A.equal(w.c().recs.length,1);A.equal(w.pub().length,n0+1);
  const h=await w.msg('gleb','/dolgi');A.match(h.text,/Глеб → Петя: <b>460/);
  await w.tap('gleb','Перевод сделан: Глеб',h);A.equal(w.c().recs.at(-1).amt,46000);const t=w.pub().at(-1);A.equal(t.text,'Перевод: Глеб → Петя, <b>460\u00a0₽</b>.');await w.tap('gleb','Изменить перевод',t);const te=w.last();A.ok(te.ephemeral_message_id);await w.tap('gleb','Удалить',te);A.match(t.text,/Удалено/);A.match(w.pub().at(-1).text,/^Удалено: Перевод/);await w.tap('gleb','Перевод сделан',w.board());A.match(w.last().text,/Глеб → Петя: <b>460/);A.ok(w.last().ephemeral_message_id);
  const n2=w.pub().length;await w.tap('gleb','Перевели другую',h);if(!/Сумма:/.test(h.text))await w.tap('gleb','Глеб → Петя',h);await w.type('gleb',h,100);A.equal(w.pub().length,n2+1);A.match(w.pub().at(-1).text,/Глеб → Петя, <b>100/);A.match(h.text,/Глеб → Петя: <b>360/);w.ok()});
test('личка: долги, правка, несколько групп, кто вышел',async()=>{const w=world();await w.setup();await w.add('gleb','мясо 1000 на всех');const g=w.pub().at(-1),n=w.pub().length;
  let h=await w.dm('gleb','/dolgi');A.equal(h.chat_id,1);A.match(h.text,/Кто кому должен/);await w.tap('gleb','Перевели другую',h);await w.tap('gleb','Петя → Глеб',h);await w.type('gleb',h,50);A.equal(w.pub().length,n+1);A.match(w.pub().at(-1).text,/Петя → Глеб, <b>50/);
  h=await w.dm('gleb','/istoriya');await w.tap('gleb','Изменить 2',h);await w.tap('gleb','Сумму',h);await w.type('gleb',w.last(),2000);A.match(g.text,/2\u00a0000/);A.match(w.pub().at(-1).text,/^Изменено: .*2\u00a0000/);
  h=await w.dm('gleb','/istoriya');await w.tap('gleb','Изменить 2',h);await w.tap('gleb','Название',h);await w.dm('gleb','Рёбра');A.match(g.text,/Рёбра/);
  h=await w.dm('gleb','/istoriya');await w.tap('gleb','Изменить 2',h);await w.tap('gleb','Удалить',h);A.match(w.pub().at(-1).text,/Удалено/);A.match(g.text,/Удалено/);A.equal(w.c().recs[0].del,true);
  // вторая группа
  const c2=w.db.chat(-6,'Дача');c2.mem.push({id:'m1',name:'Глеб',tg:1},{id:'m2',name:'Паша'});c2.seq=2;w.db.save(c2);
  const d=await w.dm('gleb','дрова 300 на всех');A.match(d.text,/Группа: Друзья/);await w.tap('gleb','Другая группа',d);await w.tap('gleb','Дача',d);A.match(d.text,/Группа: Дача/);A.match(d.text,/по 150/);const k=w.c().recs.length;await w.tap('gleb','Добавить',d);A.equal(c2.recs.length,1);A.equal(w.c().recs.length,k);A.equal(w.last().chat_id,-6);
  // старая карточка остаётся со своей группой
  const x=await w.dm('petya','чай 100 на всех');A.match(x.text,/Группа: Друзья/);w.c().mem.find(m=>m.name==='Петя').gone=true;await w.tap('petya','Добавить',x);A.equal(w.c().recs.length,k);A.match((await w.dm('petya','чай 100')).text,/в групповых чатах/);
  U.z={id:66,first_name:'Чужой'};A.match((await w.open('z',w.link())).text,/устарела/);w.ok()});
test('устаревшая кнопка перевода не создаёт запись',async()=>{const w=world();await w.setup();await w.add('gleb','мясо 1000 на всех');const h=await w.msg('gleb','/dolgi'),b=w.btns(h).find(b=>b.text.includes('Петя')).callback_data;
  const go=()=>w.raw({callback_query:{id:'z',from:U.gleb,message:{message_id:0,ephemeral_message_id:h.ephemeral_message_id,chat:{id:-5,type:'supergroup'}},data:b}});await Promise.all([go(),go()]);A.equal(w.c().recs.filter(r=>r.kind==='pay').length,1);w.ok()});
test('правка: сумма, название, плательщик, люди, доли, удаление',async()=>{const w=world();await w.setup();const g=await w.add('gleb','мясо 1000 на всех');A.equal(g.chat_id,-5);
  const r=()=>w.c().recs[0],E=async l=>{await w.tap('gleb','Изменить расход',g);const e=w.last();A.ok(e.ephemeral_message_id);if(l)await w.tap('gleb',l,e);return e},Q=async(l,t)=>{const n=w.pub().length,e=await E();await w.ask('gleb',l,e);const x=await w.ans('gleb',t);A.ok(!w.box.has(w.q.message_id));return[x,w.pub().length-n]};
  let e=await E('Сумму');await w.type('gleb',e,1500);A.equal(r().amt,150000);A.match(g.text,/1\u00a0500/);A.match(w.pub().at(-1).text,/^Изменено:/);
  let[x,n]=await Q('Название','рёбра.');A.equal(r().title,'Рёбра');A.match(g.text,/Рёбра/);A.equal(n,1);A.equal(x.text,'Записал.');A.equal(w.db.msg(-5,x.message_id).kind,'tmp');e=await E('Кто платил');await w.tap('gleb','Марк',e);A.equal(r().payer,w.name('Марк'));
  e=await E('На кого делим');await w.tap('gleb','Роман',e);A.equal(r().parts.length,4);await w.wait();A.match(g.text,/Марк.*Делим: /);
  await w.ask('gleb','Впишу суммы',e);x=await w.ans('gleb','Глеб 1000, Петя 400');A.match(x.text,/чтобы они сошлись/);x=await w.ans('gleb','Глеб 1000, Петя 500');A.match(x.text,/Доли: Глеб 1\u00a0000/);A.match(g.text,/Доли: Глеб 1\u00a0000/);
  await Q('Оплату по частям','Глеб 1000');A.equal(L.restOf(r()),50000);const h=await w.msg('gleb','/dolgi');A.match(h.text,/осталось 500/);await w.tap('gleb','Внести оплату',h);await w.tap('gleb','Марк',h);A.match(h.text,/платит Марк/);await w.tap('gleb','Вся сумма',h);A.equal(L.restOf(r()),0);
  const i=await w.msg('gleb','/istoriya');await w.tap('gleb','Изменить 1',i);await w.tap('gleb','Удалить',i);A.ok(r().del);await w.tap('gleb','Вернуть',i);A.ok(!r().del);A.match(i.text,/последняя правка: Глеб/);A.doesNotMatch(g.text,/Удалено/);w.ok()});
test('предоплата, частичная оплата и исправление текста',async()=>{const w=world();await w.setup();const d=await w.msg('gleb','/rashod Баня стоит 30000, Глеб, Петя и Тимур оплатили по 7000');A.match(d.text,/Осталось оплатить: 9\u00a0000/);A.match(d.text,/Когда оплатят всё/);
  await w.tap('gleb','Изменить',d);A.match(d.text,/<code>\/rashod Баня стоит 30000/);await w.tap('gleb','Кто платил',d);await w.tap('gleb','Марк',d);A.match(d.text,/Оплата: Марк/);await w.tap('gleb','Изменить',d);await w.tap('gleb','На кого делим',d);await w.tap('gleb','Роман',d);await w.tap('gleb','Готово',d);A.match(d.text,/по 7\u00a0500/);await w.tap('gleb','Изменить',d);await w.tap('gleb','Сумму',d);await w.type('gleb',d,20000);A.match(d.text,/по 5\u00a0000/);await w.tap('gleb','Отмена',d);A.equal(w.c().recs.length,0);
  await w.open('gleb',w.link());const e=await w.dm('gleb','Баня стоит 30000, Глеб оплатил 7000');await w.tap('gleb','Изменить текст',e);await w.dm('gleb','Баня, общая сумма 30, а 8 это предоплата, внёс Глеб');A.match(e.text,/Осталось оплатить: 22\u00a0000/);await w.tap('gleb','Добавить',e);A.equal(w.c().recs.length,1);w.ok()});
test('проект целиком с новым человеком',async()=>{const w=world();await w.setup();await w.ask('gleb','Создать проект',await w.msg('gleb','/proekt'));let d=await w.ans('gleb','Новый проект теннис в субботу. Участвуют я, Петя и новый участник Паша. Корт стоит 4000, тренер 3000. Паша оплатил корт, остальные платят за тренера');await w.tap('gleb','Проверить',d);d=w.last();
  A.match(d.text,/Новые люди, не из чата: Паша/);await w.tap('gleb','Создать проект',d);const c=w.c();A.match(w.pub().at(-1).text,/Проект «Теннис.* создан/);A.equal(c.prj.length,1);A.equal(c.recs.length,2);A.equal(c.prj[0].parts.length,3);A.ok(c.mem.find(m=>m.name==='Паша').guest);A.equal(c.active,c.prj[0].id);
  const x=await w.msg('gleb','/rashod мячи 900');A.match(x.text,/Проект: Теннис/);A.match(x.text,/по 300/);await w.tap('gleb','Добавить',x);
  const p=await w.msg('gleb','/proekt');await w.tap('gleb','Без проекта'.toLowerCase().replace('без','без'),p);A.equal(w.c().active,null);const y=await w.msg('gleb','/rashod такси 500');A.match(y.text,/по 100/);A.doesNotMatch(y.text,/Паша/);w.ok();
  const z=await w.msg('gleb','/proekt Пикник: Олег, Марина');A.match(z.text,/Пикник.*создан/);A.equal(w.c().prj[1].parts.length,2)});
test('голос в личке, сбой распознавания, ответ на голосовое командой',async()=>{let ok=false;const w=world({hear:async()=>{if(!ok)throw Error('нет');return'Петя купил мясо за две тысячи триста'}});await w.setup();const v={voice:{file_id:'f',duration:3}};
  let m=await w.dm('gleb',undefined,v);A.match(m.text,/Не получилось/);ok=true;m=await w.dm('gleb',undefined,v);A.equal(m.chat_id,1);A.match(m.text,/Распознано/);A.match(m.text,/2\u00a0300/);
  m=await w.msg('gleb','/rashod',{reply_to_message:{message_id:7,from:U.petya,...v}});A.match(m.text,/Добавить расход/);w.ok()});
test('ИИ: расход, перевод, чепуха, сбой',async()=>{let a;const w=world({ask:async()=>{if(a instanceof Error)throw a;return a}});await w.setup();
  a={kind:'expenses',members:'all',items:[{title:'пицца',amount:2400,paid:[{names:['Глеб'],amount:null,each:null}],plan:null,for:['Глеб','Петя'],shares:null}]};let m=await w.msg('gleb','/rashod пицца');A.match(m.text,/по 1\u00a0200/);
  a={kind:'payment',from:'Петя',to:'Глеб',amount:500};m=await w.msg('gleb','/rashod Петя вернул 500');A.match(m.text,/Петя → Глеб/);await w.tap('gleb','Добавить',m);
  a={kind:'none'};m=await w.msg('gleb','/rashod привет');A.match(m.text,/Не нашёл/);
  a={kind:'expenses',items:[{title:'Баня',amount:30000,paid:[{names:[],amount:7000}],for:'all'}]};m=await w.msg('gleb','/rashod баня');A.ok(!w.btns(m).some(b=>b.text==='Добавить'));await w.tap('gleb','Внёс: Марк',m);A.match(m.text,/Марк 7\u00a0000/);await w.tap('gleb','Добавить',m);
  a={kind:'expenses',items:[{title:'<b>Х</b>',amount:null,paid:[{names:['Глеб']}],for:'all'}]};m=await w.msg('gleb','/rashod что-то');await w.tap('gleb','Вписать сумму',m);await w.type('gleb',m,450);A.match(m.text,/&lt;b&gt;.*450/);
  a={kind:'expenses',items:'мусор'};m=await w.msg('gleb','/rashod мясо 100');A.match(m.text,/по простым правилам/);a=Error('сеть');m=await w.msg('gleb','/rashod мясо 100');A.match(m.text,/по 20/);w.ok()});
test('неизвестный человек, гость, слияние имён, чужие сообщения',async()=>{const w=world();await w.setup();await w.open('mark',w.link());let m=await w.dm('mark','такси 500 на всех');A.match(m.text,/Оплата: Марк/);
  U.x={id:9,first_name:'Rom'};m=await w.msg('x','/rashod такси 600 на всех');A.match(m.text,/Кто вы в списке/);A.equal(m.to,9);await w.tap('x','Роман',m);m=w.last();A.match(m.text,/Оплата: Роман/);A.equal(m.to,9);
  const n=w.sent.length;await w.msg('gleb','мясо 2300 на всех');await w.msg('gleb','/dolgi@other_bot');A.equal(w.sent.length,n);
  await w.raw({message:{message_id:1,from:U.gleb,chat:{id:-5,type:'group'},migrate_to_chat_id:-99}});A.equal(w.db.chat(-99).mem.length,5);A.equal(w.db.chat(-5).mem.length,0);await w.dm('gleb','чай 100 на всех');await w.tap('gleb','Добавить');A.equal(w.db.chat(-99).recs.length,1);A.equal(w.db.chat(-5).recs.length,0)});
test('правила предупреждают о незнакомых именах',async()=>{const w=world();await w.setup();let m=await w.msg('gleb','/rashod Баня стоит 30000, Глеб и Олег оплатили по 7000');A.match(m.text,/кто это: Олег/);m=await w.msg('gleb','/rashod Петя купил мясо 2300, без Марка');A.doesNotMatch(m.text,/кто это/);A.match(m.text,/по 575/);w.ok()});
test('долг показан как долг',async()=>{const w=world();await w.setup();const m=await w.msg('gleb','/rashod Марк должен Тимуру 1450');A.match(m.text,/Записать долг\?/);A.match(m.text,/Марк → Тимур, <b>1\u00a0450/);A.doesNotMatch(m.text,/Делим/);await w.tap('gleb','Добавить',m);A.match(w.pub().at(-1).text,/^Долг: Марк → Тимур/);A.match((await w.msg('gleb','/dolgi')).text,/Марк → Тимур: <b>1\u00a0450/);w.ok()});
test('случайные операции: сумма балансов ноль',async()=>{const w=world();await w.setup();let s=7;const R=n=>(s=(s*1103515245+12345)%2147483648)%n,N=['Глеб','Петя','Марк','Роман','Тимур'];
  for(let i=0;i<60;i++){const m=await w.msg('gleb',`/rashod ${N[R(5)]} оплатил такси ${100+R(9000)} ${R(2)?'на всех':'кроме '+N[R(5)]}`);await w.tap('gleb','Добавить',m);if(!R(3)){const h=await w.msg('gleb','/dolgi');if(w.btns(h).some(b=>b.text.includes('Перевод сделан')))await w.tap('gleb','Перевод сделан',h)}}
  w.ok();for(let i=0;i<30;i++){const h=await w.msg('gleb','/dolgi');if(!w.btns(h).some(b=>b.text.includes('Перевод сделан')))break;await w.tap('gleb','Перевод сделан',h)}A.match((await w.msg('gleb','/dolgi')).text,/Все в расчёте/);const h=await w.msg('gleb','/istoriya');await w.tap('gleb','Раньше',h);A.match(h.text,/страница 2/);await w.tap('gleb','Только переводы',h);A.match(h.text,/После него/);w.ok()});

test('справки видит только спросивший, запасной путь исчезает сам',async()=>{const w=world();await w.setup();await w.add('gleb','мясо 1000 на всех');const n=w.pub().length;
  for(const q of['/dolgi','/istoriya','/proekt','/uchastniki']){const m=await w.msg('gleb',q);A.ok(m.ephemeral_message_id,q);await w.tap('gleb','Скрыть',m);A.ok(![...w.box.values()].includes(m))}A.equal(w.pub().length,n);
  let h=await w.msg('gleb','/istoriya');await w.tap('gleb','Изменить 1',h);await w.tap('gleb','Кто платил',h);await w.tap('gleb','Марк',h);A.equal(w.pub().length,n);await new Promise(r=>setTimeout(r,40));A.equal(w.pub().length,n+1);A.match(w.pub().at(-1).text,/Изменено.*Оплата: Марк/s);
  h=await w.msg('gleb','/istoriya');await w.tap('gleb','Изменить 1',h);await w.tap('gleb','Удалить',h);A.match(w.pub().at(-1).text,/Удалено/);w.ok();
  const f=world({plain:true,fadeMs:60});await f.setup();await f.add('gleb','мясо 1000 на всех');
  for(const q of['/dolgi','/istoriya','/proekt','/uchastniki']){const m=await f.msg('gleb',q);A.ok(!m.ephemeral_message_id);A.equal(m.text,'Нажмите, и ответ увидите только вы.');await f.tap('petya','Показать',m);A.ok(f.box.has(m.message_id));A.equal(f.last().to,2);await f.tap('gleb','Показать',m);A.ok(!f.box.has(m.message_id));A.equal(f.last().to,1);A.notEqual(f.last().text,m.text)}
  const z=await f.msg('gleb','/dolgi');await new Promise(r=>setTimeout(r,110));A.ok(!f.box.has(z.message_id));A.equal(f.db.tmp().length,0);
  const g=world({ephemeral:false});await g.setup();const k=await g.msg('gleb','/dolgi');await g.tap('gleb','Показать',k);A.equal(g.last().chat_id,1);A.match(g.last().text,/Кто кому должен/);A.ok(!g.pub().some(m=>m.chat_id===-5&&/<b>Кто кому должен/.test(m.text)));
  await g.raw({message:{message_id:5,from:U.gleb,chat:{id:1,type:'private'},text:'/versiya'}});A.match(g.last().text,/не принято Telegram: \d+, последняя причина: Bad Request/)});
const tag=(text,...l)=>[text,{entities:l.map(x=>typeof x==='string'?{type:'mention',offset:text.indexOf(x),length:x.length}:{type:'text_mention',offset:text.indexOf(x.s),length:x.s.length,user:x.user})}];
test('люди через @',async()=>{const w=world();await w.setup();const un=n=>w.c().mem.find(m=>m.name===n)?.un,R=async(t,...l)=>{const[a,o]=tag('/uchastniki '+t,...l);return w.msg('gleb',a,o)};let i=await w.msg('gleb','/uchastniki');await w.tap('gleb','Добавить людей',i);A.match(i.text,/@ник Петя/);const n0=w.pub().length;
  await R('@mark_k Марк, @rom Роман','@mark_k','@rom');A.equal(un('Марк'),'mark_k');A.equal(un('Роман'),'rom');
  let m=await R('@tim','@tim');A.match(m.text,/Кто это: <code>@tim/);A.ok(m.ephemeral_message_id);await w.tap('gleb','Тимур',m);A.equal(un('Тимур'),'tim');A.ok(![...w.box.values()].includes(m));
  m=await R('@oleg_1','@oleg_1');A.match(m.text,/@oleg_1 Имя/);await R('@oleg_1 Олег','@oleg_1');A.equal(un('Олег'),'oleg_1');await w.wait();A.equal(w.pub().length,n0);
  await R('Серёга',{s:'Серёга',user:{id:77,first_name:'Серёга'}});A.equal(w.c().mem.find(m=>m.tg===77).name,'Серёга');A.equal(w.c().mem.length,7);
  U.y2={id:3,first_name:'Mark K',username:'Mark_K'};m=await w.msg('y2','/rashod такси 700 на всех');A.match(m.text,/Оплата: Марк/);A.equal(w.c().mem.find(m=>m.name==='Марк').tg,3);
  const X=async(t,...l)=>{const[a,o]=tag(t,...l);return w.msg('gleb',a,o)};
  A.match((await X('/rashod @mark_k должен @tim 1450','@mark_k','@tim')).text,/Марк → Тимур/);A.match((await X('/rashod перевёл @mark_k 500','@mark_k')).text,/Глеб → Марк/);A.match((await X('/rashod @tim оплатил баню 5000','@tim')).text,/Оплата: Тимур/);
  A.match((await X('/rashod мясо 500 @nobody','@nobody')).text,/Не знаю, кто это: <code>@nobody/);
  m=await X('/uchastniki @vv Вика','@vv');A.match(m.text,/В списке: Вика/);A.ok(m.ephemeral_message_id);A.equal(un('Вика'),'vv');
  m=await w.msg('gleb','/uchastniki');A.match(m.text,/Марк <code>@mark_k/i);A.doesNotMatch(m.text,/не привязан/);w.ok()});

test('имена как в телефоне: отметка без ника и контакты через личку',async()=>{const w=world();await w.setup();const pm={id:1,type:'private'},D=async o=>{await w.raw({message:{message_id:900,from:U.gleb,chat:pm,...o}});return w.last()},C=(first_name,user_id,last_name)=>D({contact:{phone_number:'+70000000000',first_name,last_name,user_id}});
  let m;const[a,o]=tag('/uchastniki Тимурчик',{s:'Тимурчик',user:{id:88,first_name:'Timur Official'}});m=await w.msg('gleb',a,o);A.match(m.text,/Кто это: Тимурчик/);const nid=w.name('Тимур');await w.tap('gleb','Тимур',m);A.equal(w.c().mem.find(m=>m.id===nid).name,'Тимурчик');A.equal(w.c().mem.find(m=>m.id===nid).tg,88);
  m=await w.msg('gleb','/uchastniki');const url=w.btns(m).find(b=>b.url).url;m=await D({text:'/start '+url.split('start=')[1]});A.match(m.text,/Друзья/);
  m=await C('Марк',55);A.match(m.text,/В списке: Марк\./);const y=w.c().mem.find(m=>m.name==='Марк');A.equal(y.tg,55);A.equal(y.un,'mark_k');
  const den=w.name('Роман');m=await C('Ромашка',404,'Работа');A.match(m.text,/кто это в списке/);await w.raw({callback_query:{id:'c',from:U.gleb,message:{message_id:m.message_id,chat:pm},data:'ct:'+den}});A.equal(w.c().mem.find(m=>m.id===den).name,'Ромашка');A.match(m.text,/В списке: Ромашка/);
  m=await C('Паша');A.match(m.text,/не указан/);m=await C('123');A.match(m.text,/Не смог взять имя/);A.match((await D({text:'/start add_zzz'})).text,/устарела/);A.equal(w.c().mem.length,6);
  A.ok(!w.pub().some(m=>/В списке/.test(m.text)));A.ok(!JSON.stringify(w.c()).includes('7000000'));w.ok()});

test('сумма кнопками: быстрые нажатия, копейки, свой выбор людей, запасной вопрос',async()=>{const w=world();await w.setup();await w.add('gleb','мясо 1000 на всех');const h=await w.msg('petya','/dolgi');await w.tap('petya','Перевели другую',h);A.match(h.text,/Какой это перевод/);await w.tap('petya','Марк → Глеб',h);
  const n=w.pub().length;await Promise.all(['1','5','0'].map(x=>w.tap('petya',x,h)));A.match(h.text,/150/);A.match(h.text,/Останется: 50/);await w.tap('petya','⌫',h);await w.tap('petya',',',h);await w.tap('petya','5',h);A.match(h.text,/15,5/);A.equal(w.pub().length,n);await w.tap('petya','Записать',h);A.equal(w.c().recs.at(-1).amt,1550);A.equal(w.c().recs.at(-1).from,w.name('Марк'));A.match(h.text,/Марк → Глеб: <b>184,50/);
  await w.tap('petya','Перевели другую',h);await w.tap('petya','Другие люди',h);await w.tap('petya','Роман',h);await w.tap('petya','Тимур',h);await w.type('petya',h,1234567);A.equal(w.c().recs.at(-1).amt,123456700);w.ok();
  const g=world({plain:true});await g.setup();await g.add('gleb','Марк должен Тимуру 1450');const p=await g.msg('gleb','/dolgi');await g.tap('gleb','Показать',p);const k=g.last();await g.tap('gleb','Перевели другую',k);A.match(k.text,/Марк → Тимур/);await g.type('gleb',k,500);A.match(k.text,/950/);g.ok()});

test('расход в группе: вопрос, ответ тут же, карточка только автору',async()=>{const w=world();await w.setup();const n=w.pub().length;
  const p=await w.msg('gleb','/rashod');A.ok(p.reply_markup.force_reply&&!p.ephemeral_message_id);A.match(p.text,/Глеб<\/a>, напишите расход ответом/);
  let t=await w.reply('gleb','мясо 1000 на всех',p);A.ok(!w.box.has(p.message_id));A.equal(t.text,'Глеб, проверьте запись. Карточку увидите только вы.');
  await w.tap('petya','Проверить',t);A.ok(w.box.has(t.message_id));A.equal(w.last(),t);const d=await w.tap('gleb','Проверить',t),e=w.last();A.equal(d,e);A.equal(e.to,1);A.ok(!w.box.has(t.message_id));A.equal(w.pub().length,n);
  await w.tap('gleb','Добавить',e);A.equal(w.pub().length,n+1);A.equal(w.pub().at(-1).text,'<b>Мясо, 1\u00a0000\u00a0₽</b>. Оплата: Глеб, с каждого по 200\u00a0₽.');
  const x=await w.reply('gleb','привет',await w.msg('gleb','/rashod'));A.match(x.text,/Не нашёл/);A.equal(w.db.msg(-5,x.message_id).kind,'tmp');w.ok();
  const g=world({ephemeral:false});await g.setup();const c=await g.msg('gleb','/rashod мясо 1000 на всех');await g.tap('gleb','Проверить',c);const k=g.last();A.equal(k.chat_id,1);await g.tap('gleb','Добавить',k);A.equal(g.c().recs.length,1);g.ok()});
test('табло: проекты, встречные долги, перевод, закрепление, новое сообщение',async()=>{const w=world();await w.setup();for(const t of['Баня: Глеб, Петя, Марк, Роман','Корт: Глеб, Петя, Марк, Тимур'])await w.msg('gleb','/proekt '+t);
  A.equal(w.board(),undefined);const n=w.pub().length;await w.add('gleb','Аренда 9600 на всех, баня');let g=await w.add('gleb','Мясо 2400 на всех, баня');A.equal(g.text,'<b>Мясо, 2\u00a0400\u00a0₽</b>, проект «Баня». Оплата: Глеб, с каждого по 600\u00a0₽.');
  await w.add('gleb','Петя оплатил аренду корта 4000');await w.wait();A.equal(w.pub().length,n+3);const b=w.board(),plain=()=>w.board().text.replace(/<[^>]+>/g,'').replace(/\u00a0/g,' ');
  A.match(plain(),/^Кто кому должен\n\nБаня, расходы 12 000 ₽\n• Аренда: 9 600 ₽\. Оплата: Глеб\n• Мясо: 2 400 ₽\. Оплата: Глеб\n\n(\S+ → Глеб: 3 000 ₽\n?){3}\n\nКорт, расходы 4 000 ₽\n• .*4 000 ₽\. Оплата: Петя\n\n(\S+ → Петя: 1 000 ₽\n?){3}\n\nИтого по всем проектам\n/);
  A.match(plain(),/Итого[\s\S]*Марк → Глеб: 3 000 ₽[\s\S]*Петя → Глеб: 2 000 ₽/);A.match(plain(),/Итого[\s\S]*Марк → Петя: 1 000 ₽/);A.match(plain(),/Обновлено \d+ \S+ в \d\d:\d\d$/);A.deepEqual(w.btns(b).map(x=>x.text),['Перевод сделан','История']);
  A.match(plain(),/Закрепите это/);await w.raw({message:{message_id:1,from:U.petya,chat:{id:-5,type:'supergroup'},pinned_message:{message_id:b.message_id}}});await w.wait();A.doesNotMatch(plain(),/Закрепите/);
  // перевод за всё сразу закрывает долги пары в обоих проектах
  await w.tap('petya','Перевод сделан',b);const h=w.last();A.ok(h.ephemeral_message_id);await w.tap('petya','Перевод сделан: Петя → Глеб, 2',h);await w.wait();A.equal(w.board(),b);A.doesNotMatch(plain(),/Петя → Глеб|Глеб → Петя/);A.match(w.pub().at(-1).text,/^Перевод: Петя → Глеб, <b>2/);
  // частичный перевод уменьшает и проект, и итог
  await w.tap('mark','Перевод сделан',b).catch(()=>{});const k=w.last();await w.tap('mark','Перевели другую',k);await w.tap('mark','Марк → Глеб',k);await w.type('mark',k,500);await w.wait();A.equal(plain().match(/Марк → Глеб: 2 500 ₽/g).length,2);
  // правка видна на табло; удалённое табло появляется снова; /tablo присылает новое и убирает старое
  const sent=w.sent.length;await w.tap('gleb','Изменить расход',g);const e=w.last();await w.tap('gleb','Удалить',e);await w.wait();A.match(plain(),/Баня, расходы 9 600/);A.ok(w.sent.length>sent);
  w.box.delete(b.message_id);await w.add('gleb','дрова 400 на всех, баня');await w.wait();const b2=w.board();A.ok(b2&&b2!==b);A.match(plain(),/Дрова/);
  await w.msg('gleb','/tablo');A.ok(!w.box.has(b2.message_id));A.notEqual(w.board(),b2);w.ok()});
test('проект создаётся и пополняется в группе, без лички',async()=>{const w=world();await w.setup();const c=await w.msg('gleb','/proekt');await w.ask('gleb','Создать проект',c);A.match(w.q.text,/Глеб<\/a>, напишите название проекта/);
  const m=await w.ans('gleb','Баня: Глеб, Петя');A.match(m.text,/Проект «Баня» создан\. Участвуют: Глеб, Петя/);A.ok(!w.box.has(w.q.message_id));A.equal(w.c().prj[0].parts.length,2);A.equal(w.db.msg(-5,m.message_id).kind,'tmp');
  await w.ask('gleb','Добавить людей',await w.msg('gleb','/proekt'));A.match((await w.ans('gleb','Паша')).text,/В «Баня» участвуют: Глеб, Петя, Паша/);A.ok(!w.sent.some(([k,b])=>b.chat_id>0||b.url));w.ok()});
test('табло: длинный список помещается в сообщение',async()=>{const w=world();await w.setup();for(let i=0;i<60;i++)await w.msg('gleb','/proekt Поездка номер '+String.fromCharCode(1040+i%30)+'аба'+(i>29?'к':''));const c=w.c();let k=0;
  for(const p of c.prj)for(let i=0;i<6;i++)c.recs.push({id:'z'+k++,kind:'exp',title:'Очень длинное название расхода <&>',payer:c.mem[k%5].id,parts:c.mem.map(m=>m.id),all:true,amt:123400,ts:Date.now(),prj:p.id});
  await w.add('gleb','мясо 1000 на всех');A.ok(w.board().text.length<4096);A.match(w.board().text,/раньше/);A.match(w.board().text,/Итого по всем/);w.ok()});
test('долги по парам сходятся с общим расчётом',()=>{let s=3;const R=n=>(s=(s*1103515245+12345)%2147483648)%n,mem=['a','b','c','d'].map(id=>({id}));for(let q=0;q<200;q++){const recs=[];for(let i=0;i<12;i++){const prj=[null,'x','y'][R(3)],a=R(4),b=(a+1+R(3))%4;
  recs.push(R(3)?{id:'r'+i,kind:'exp',title:'t',amt:100*(1+R(900)),payer:mem[a].id,parts:mem.slice(0,1+R(4)).map(m=>m.id),prj}:{id:'r'+i,kind:'pay',from:mem[a].id,to:mem[b].id,amt:100*(1+R(500)),prj})}
  const g=L.ledger(recs,mem,'₽',false,p=>p||''),sum=l=>{const o={a:0,b:0,c:0,d:0};for(const x of l){o[x.from]-=x.amt;o[x.to]+=x.amt}return o},n=L.nets(recs,mem,'₽',false);A.deepEqual(sum(g.total),n);A.deepEqual(sum(Object.values(g.by).flat()),n)}});
