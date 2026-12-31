'use strict';
const {randomBytes,createHash}=require('node:crypto');
const L=require('./logic'),understand=require('./understand');
const {cap,nameOk}=understand;
const esc=s=>String(s).replace(/[&<>]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[x]));
const cut=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
const plural=(n,a,b,c)=>n+' '+(n%10===1&&n%100!==11?a:n%10>1&&n%10<5&&(n%100<10||n%100>20)?b:c);
const COMMANDS=[['rashod','Записать расход или перевод: /rashod мясо 2300 на всех',true],['tablo','Табло: расходы и долги одним сообщением',true],['dolgi','Кто кому должен, отметить перевод',true],['istoriya','Все записи, здесь же можно изменить',true],['proekt','Выбрать или создать проект',true],['uchastniki','Кто участвует, добавить человека',true]];
const EX='Например: «Мясо 2300 на всех», «Петя оплатил баню 5000, без Марка» или «Перевёл Марку 500».';
module.exports=function createBot({tg,db,ask,hear,look,username,tz='Europe/Moscow',limit=100,monthLimit=500,allowed=null,version='',log=console.error,fadeMs=18e4,noteMs=2e4,boardMs=1500}){
  const base=db;db={...base,save(c){base.save(c);touch(c.raw||c)}}; // после любой правки табло обновляется само
  // Группа, с которой человек работает из лички: записи общие, а ответы уходят ему. c.raw: сама группа
  const via=(c,uid,th)=>new Proxy(c.raw||c,{get:(t,k)=>k==='id'?uid:k==='dm'?true:k==='raw'?t:k==='th'?th:t[k]});
  const raw=c=>c.raw||c,topic=(c,m)=>c.dm?(c.th?{message_thread_id:c.th}:{}):thread(m);
  const send=async(c,text,o={})=>{const s=await tg.call('sendMessage',{chat_id:c.id,text,parse_mode:'HTML',link_preview_options:{is_disabled:true},...o});
    if(c.dm)db.setMsg(c.id,-s.message_id,{kind:'at',chat:c.raw.id,th:c.th});return s};
  const edit=(c,mid,v)=>tg.call('editMessageText',{chat_id:c.id,message_id:mid,text:v.text,parse_mode:'HTML',link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:v.kb||[]}});
  const del=(c,mid)=>tg.call('deleteMessage',{chat_id:c.id,message_id:mid}).catch(()=>{});
  const B=(text,d)=>({text:cut(text,60),callback_data:d}),grid=(l,n)=>{const o=[];for(let i=0;i<l.length;i+=n)o.push(l.slice(i,i+n));return o};
  const thread=m=>m.is_topic_message?{message_thread_id:m.message_thread_id}:{};
  // ---- ответы, которые видит один человек. Если Telegram их не принял, обычное сообщение, которое само исчезает
  const fades=new Map(),fade=(c,mid,ms=fadeMs)=>{const k=c.id+':'+mid;clearTimeout(fades.get(k));const t=setTimeout(()=>{fades.delete(k);db.delMsg(c.id,mid);del(c,mid)},ms);t.unref();fades.set(k,t)};
  for(const x of db.tmp())fade({id:x.chat_id},x.message_id);
  const isTmp=(c,m)=>!m.ephemeral_message_id&&db.msg(c.id,m.message_id)?.kind==='tmp',own=(c,m)=>!!m.ephemeral_message_id||isTmp(c,m);
  const hideable=v=>(v.kb||[]).flat().some(b=>/^(dno|dyes|d[mlea]:)/.test(b.callback_data||''))?v.kb:[...(v.kb||[]),[B('Скрыть','hide')]];
  const keyOf=(s,u)=>s.ephemeral_message_id?`e${s.ephemeral_message_id}:${u.id}`:s.message_id;
  const stat={ok:0,bad:0,plain:0,err:''}; // для /versiya: доходят ли личные ответы
  const quiet=(c,v,m,u,q)=>send(c,v.text,{...thread(m),ephemeral_message_parameters:{receiver_user_id:u.id,...(q&&{callback_query_id:q.id})},...(!q&&m.ephemeral_message_id&&{reply_parameters:{ephemeral_message_id:m.ephemeral_message_id}}),reply_markup:{inline_keyboard:hideable(v)}}).then(r=>{stat.ok++;return r},e=>{if(q||m.ephemeral_message_id){stat.bad++;stat.err=e.message;log('личный ответ:',e.message)}throw e});
  const temp=async(c,text,kb,m,u)=>{const s=await send(c,text,{...thread(m),...(m.message_id?{reply_parameters:{message_id:m.message_id,allow_sending_without_reply:true}}:{}),reply_markup:{inline_keyboard:kb}});db.setMsg(c.id,s.message_id,{kind:'tmp',uid:u.id});fade(c,s.message_id);return s};
  // Ответ на кнопку: лично в группе, иначе в личку. В общую ленту содержание не попадает, кроме вопроса «кто вы» (pub)
  async function whisper(c,v,m,u,q,pub){try{return await quiet(c,v,m,u,q)}catch{}
    if(pub)return temp(c,v.text,hideable(v),{...m,message_id:0},u);
    try{const s=await send(via(c,u.id,thread(m).message_thread_id),`<b>${esc(c.title)}</b>\n\n${v.text}`,{reply_markup:{inline_keyboard:v.kb||[]}});await tg.call('answerCallbackQuery',{callback_query_id:q.id,text:'Ответ отправил вам в личку'}).catch(()=>{});return s}
    catch{return tg.call('answerCallbackQuery',{callback_query_id:q.id,show_alert:true,text:'Не могу показать ответ только вам. Обновите Telegram или откройте личку с ботом и нажмите «Старт», потом повторите.'}).catch(()=>{})}}
  // Ответ на команду. Если приложение отправило её обычным сообщением, Telegram не даёт ответить лично, поэтому в ленту идёт только кнопка
  async function private_(c,name,m,u){if(!m.ephemeral_message_id)stat.plain++;const v=await VIEWS[name](c);
    try{return await quiet(c,v,m,u)}catch{return temp(c,'Нажмите, и ответ увидите только вы.',[[B('Показать','show:'+name)]],m,u)}}
  // Группа видит короткую строку. Карточка записи одна: при правке она меняется, и приходит строка «Изменено»
  const notes=new Map();
  const card=(c,r)=>({text:short(c,r)+(r.del?'\n<b>Удалено</b>':''),kb:r.del?[[B('Вернуть запись','back:'+r.id)]]:[[B(r.kind==='pay'?'Изменить перевод':debt(r)?'Изменить долг':'Изменить расход','e:'+r.id)]]});
  // Отпечаток того, как запись влияет на долги: правка названия чат не беспокоит
  const effect=(c,r)=>createHash('sha1').update(JSON.stringify(r.del?0:[r.prj||0,r.amt,...[false,true].map(f=>Object.entries(L.nets([r],c.mem,c.cur,f)).filter(x=>x[1]).sort())])).digest('hex').slice(0,12);
  async function post(c,r,o){r.sig=effect(c,r);const v=card(c,r),s=await send(c,v.text,{...o,reply_markup:{inline_keyboard:v.kb}});r.card=s.message_id;db.save(c);await place(c,o.message_thread_id)}
  async function changed(c,r,o){if(r.card)await edit(c,r.card,card(c,r)).catch(()=>{});const g=effect(c,r);if(r.sig===g)return;const back=!r.del&&r.sig===effect(c,{del:true});r.sig=g;db.save(c);
    await send(c,`${r.del?'Удалено':back?'Возвращено':'Изменено'}: ${short(c,r)}`,{...o,...((r.del||!r.card)&&{reply_markup:{inline_keyboard:card(c,r).kb}})});await place(c,o.message_thread_id)}
  const noteLater=(c,r,o)=>{const k=c.id+':'+r.id;clearTimeout(notes.get(k));const t=setTimeout(()=>{notes.delete(k);if(!r.del)changed(c,r,o).catch(e=>log('ошибка:',e.message))},noteMs);t.unref();notes.set(k,t)};
  const day=ts=>new Date(ts).toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:tz});
  const nid=(c,p)=>p+(++c.seq).toString(36);
  const money=(c,v)=>{const a=Math.abs(v);return Math.floor(a/100).toString().replace(/\B(?=(\d{3})+$)/g,'\u00a0')+(a%100?','+String(a%100).padStart(2,'0'):'')+'\u00a0'+c.cur};
  const rec=(c,i)=>c.recs.find(r=>r.id===i),prj=(c,i)=>c.prj.find(p=>p.id===i),live=c=>c.mem.filter(m=>!m.gone),grp=c=>live(c).filter(m=>!m.guest).map(m=>m.id);
  const nm=(c,i,x=[])=>esc([...c.mem,...x].find(m=>m.id===i)?.name||'?'),uname=(c,u)=>c.mem.find(m=>m.tg===u.id)?.name||u.first_name||'участник';
  const live2=c=>c.recs.filter(r=>!r.del);

  // ---- люди
  function cleanName(u){const w=(u.first_name||'').split(/[^\p{L}-]+/u).find(nameOk)||(u.username||'').split(/[^\p{L}]+/u).find(nameOk)||'Друг';return w.slice(0,20)}
  function free(c,name,self){const taken=n=>c.mem.some(m=>m.id!==self&&!m.gone&&(L.norm(m.name)===L.norm(n)||L.stem(m.name)===L.stem(n)));if(!taken(name))return name;for(let i=0;i<33;i++){const n=name+String.fromCharCode(1040+i);if(!taken(n))return n}return name}
  function link(c,m,u){m.tg=u.id;if(u.username)m.un=u.username;m.gone=false;m.guest=false}
  const sameUn=(a,b)=>!!a&&!!b&&a.toLowerCase()===b.toLowerCase(),loose=c=>live(c).filter(m=>!m.tg&&!m.un&&!m.guest);
  // Узнаёт человека, которого раньше отметили через @
  function seen(c,u){const m=c.mem.find(m=>m.tg===u.id),k=c.mem.find(k=>k!==m&&!k.tg&&!k.gone&&sameUn(k.un,u.username));
    if(m&&u.username&&!sameUn(m.un,u.username)){m.un=u.username;db.save(c)}
    if(k){if(m){merge(c,k,m,u)}else link(c,k,u);db.save(c)}}
  // Возвращает id, либо null, если нужно спросить «кто вы в списке»
  function ensure(c,u){seen(c,u);let m=c.mem.find(m=>m.tg===u.id);if(m){if(m.gone)m.gone=false;return m.id}
    const n=cleanName(u),l=loose(c);m=l.find(m=>L.norm(m.name)===L.norm(n));
    if(m){link(c,m,u);return m.id}if(l.length)return null;return join(c,u)}
  function join(c,u){const m={id:nid(c,'m'),name:free(c,cap(cleanName(u))),tg:u.id,...(u.username&&{un:u.username})};c.mem.push(m);return m.id}
  async function whoami(c,u,then,o,q){const l=loose(c);
    const ask=[...grid(l.map(m=>B(m.name,'iam:'+m.id)),3),[B('Меня нет в списке','iam:0')]];
    if(q&&!then&&!c.dm)return whisper(c,{text:'<b>Кто вы в списке?</b> Спрошу один раз.',kb:ask},q.message,u,q,true);
    const s=await say(c,o,`${c.dm||o.q||o.ephemeral_message_id?'<b>Кто вы в списке?</b>':`<a href="tg://user?id=${u.id}">${esc(u.first_name||'Участник')}</a>, кто вы в списке?`} Спрошу один раз.`,{reply_markup:{inline_keyboard:ask}});
    db.setMsg(c.id,keyOf(s,u),{kind:'iam',uid:u.id,then})}
  function addPeople(c,text,guest){const ok=[],bad=[];
    for(const w of text.split(/[,;\n]|\s+и\s+|\s+/).map(x=>x.trim()).filter(Boolean)){const n=cap(w);
      const old=c.mem.find(m=>L.norm(m.name)===L.norm(n));if(old){if(old.gone){old.gone=false;old.guest=!!guest}else if(!guest)old.guest=false;ok.push(old.id);continue}
      if(!nameOk(n))bad.push(`«${n}» не похоже на имя: нужны только буквы, от 2 до 20.`);else if(free(c,n)!==n)bad.push(`Имя, похожее на «${n}», уже есть. Напишите иначе, например ${n}К.`);
      else if(c.mem.length>=60)bad.push('В списке уже 60 человек.');else{const m={id:nid(c,'m'),name:n,...(guest&&{guest:true})};c.mem.push(m);ok.push(m.id)}}
    return{ok,bad}}
  // ---- отметки через @. У @ника Telegram не сообщает боту ни имени, ни номера, поэтому имя берём рядом или спрашиваем
  const tagsOf=m=>{const t=m.text||m.caption||'';return(m.entities||m.caption_entities||[]).filter(e=>e.type==='mention'||e.type==='text_mention'&&e.user&&!e.user.is_bot).map(e=>({i:e.offset,n:e.length,s:t.slice(e.offset,e.offset+e.length),...(e.user?{user:{id:e.user.id,first_name:t.slice(e.offset,e.offset+e.length).replace(/^@/,'')||e.user.first_name,username:e.user.username},un:e.user.username}:{un:t.slice(e.offset+1,e.offset+e.length)})})).filter(x=>!sameUn(x.un,username))};
  const tagName=t=>t.un?`<code>@${esc(t.un)}</code>`:esc(t.user.first_name||'участник');
  const byTag=(c,t)=>live(c).find(m=>t.user&&m.tg===t.user.id||sameUn(m.un,t.un));
  const dat=n=>/ия$/i.test(n)?n.slice(0,-1)+'и':/[ая]$/i.test(n)?n.slice(0,-1)+'е':/[йь]$/i.test(n)?n.slice(0,-1)+'ю':/[бвгджзклмнпрстфхцчшщ]$/i.test(n)?n+'у':n;
  const TO=/(перев[её]л[аи]?|отдал[аи]?|вернул[аи]?|с?кинул[аи]?|отправил[аи]?|долж(ен|на|ны)|долг)(\s+\d[\d\s.,]*(₽|р\.?|руб\p{L}*)?)?\s*$/iu;
  // Текст расхода: вместо отметок имена из списка
  function named(c,m){const t=m.text||m.caption||'',un=[];let o='',k=0;for(const x of tagsOf(m)){o+=t.slice(k,x.i);k=x.i+x.n;const q=byTag(c,x);if(q)o+=TO.test(o)?dat(q.name):q.name;else{o+=x.s;un.push(x)}}return{text:o+t.slice(k),un}}
  function bind(m,t){if(t.un)m.un=t.un;if(t.user)m.tg=t.user.id;m.gone=false;m.guest=false;return{id:m.id}}
  // {id} записан, {bad} нельзя, {ask} нужно спросить
  function tagged(c,t,name){const cur=byTag(c,t);
    if(!name){if(cur)return bind(cur,t);if(!t.user)return{ask:true};const n=cap(cleanName(t.user)),m=loose(c).find(m=>L.norm(m.name)===L.norm(n));if(m)return bind(m,t);if(loose(c).length)return{ask:true};name=free(c,n)}
    const n=cap(name),to=c.mem.find(m=>L.norm(m.name)===L.norm(n));
    if(!nameOk(n))return{bad:`«${n}» не похоже на имя: нужны только буквы, от 2 до 20.`};
    if(to&&to===cur)return bind(cur,t);
    if(cur?.tg)return{id:cur.id};
    if(to){if(to.tg&&(t.user?to.tg!==t.user.id:!!to.un))return{bad:`«${n}» уже отмечен как другой человек.`};if(cur)merge(c,cur,to);return bind(to,t)}
    if(free(c,n,cur?.id)!==n)return{bad:`Имя, похожее на «${n}», уже есть. Напишите иначе, например ${n}К.`};
    if(cur){cur.name=n;return bind(cur,t)}
    if(c.mem.length>=60)return{bad:'В списке уже 60 человек.'};
    const m={id:nid(c,'m'),name:n};c.mem.push(m);return bind(m,t)}
  // Имя как в телефоне: отметка без ника или присланный контакт. pick: кого выбрали в списке, 'new': новый человек
  const phoneName=u=>(u.first_name||'').split(/[^\p{L}-]+/u).concat((u.last_name||'').split(/[^\p{L}-]+/u)).find(nameOk);
  const rename=(c,m,n)=>{n=n&&cap(n);if(n&&free(c,n,m.id)===n)m.name=n;return m.id};
  function fromPhone(c,t,name,pick){name=cap(name);const cur=byTag(c,t),to=live(c).find(m=>L.norm(m.name)===L.norm(name));let k=pick&&pick!=='new'?c.mem.find(m=>m.id===pick):null;
    if(k&&(k.tg||k.un)&&k!==cur)return{bad:'Это имя уже занято.'};
    if(!k&&to&&(to===cur||!to.tg&&!to.un))k=to;
    if(k&&cur&&k!==cur){merge(c,cur,k)}else if(!k)k=cur;
    if(!k&&!pick&&loose(c).length)return{ask:true};
    if(!k){if(c.mem.length>=60)return{bad:'В списке уже 60 человек.'};k={id:nid(c,'m'),name:free(c,name)};c.mem.push(k)}
    bind(k,t);return{id:rename(c,k,name)}}
  const fromBtn=c=>{if(!c.tok){c.tok=randomBytes(9).toString('hex');db.save(c)}return{text:'Добавить из контактов',url:`https://t.me/${username}?start=add_${c.tok}`}};
  const goneFrom=(c,uid)=>c.mem.some(m=>m.tg===uid&&m.gone),groups=uid=>db.chatsOf(uid).filter(g=>okChat(g)&&db.chat(g).mem.some(m=>m.tg===uid&&!m.gone));
  const askHere=(c,m,u)=>prompt(c,`напишите${hear?' или надиктуйте':''} расход ответом на это сообщение${look?', можно фото чека':''}.`,{what:'new'},{user:u,msg:m,hint:'Мясо 2300 на всех'});
  const askNew=c=>prompt(c,`Группа «${esc(c.title)}». Напишите или надиктуйте расход.\n\n${EX}`,{what:'new'},{hint:'Мясо 2300 на всех'});
  const pickGroup=uid=>({text:'<b>Какая группа?</b>',kb:groups(uid).slice(0,30).map(g=>[B(db.chat(g).title||'Группа','dg:'+g)])});
  async function dm(m){const id=m.chat.id,u=m.from,T=m.text||'',txt=(t,kb)=>send({id},t,kb&&{reply_markup:{inline_keyboard:kb}}),tok=T.match(/^\/start (add|r)_([0-9a-z]+)(?:_(\d+))?$/);
    if(/^\/versiya/.test(T))return txt(`Версия: ${esc(version||'неизвестна')}\n\nС последнего запуска:\nличных ответов показано: ${stat.ok}\nне принято Telegram: ${stat.bad}${stat.err?`, последняя причина: ${esc(cut(stat.err,300))}`:''}\nкоманд пришло обычным сообщением: ${stat.plain}${ask||hear?`\n\nЗапросов к ИИ в этом месяце: ${db.usedMonth(today().slice(0,7))} из ${monthLimit}`:''}`);
    const open=(g,th)=>{db.setMsg(id,0,{kind:'dm',chat:g,th});const c=via(db.chat(g),id,th);seen(c,u);return c};
    if(tok){const g=db.byTok(tok[2]);const out=g&&await tg.call('getChatMember',{chat_id:g,user_id:id}).then(x=>/^(left|kicked)$/.test(x?.status),()=>false);if(!g||!okChat(g)||out||goneFrom(db.chat(g),id))return txt('Ссылка устарела. Вернитесь в группу и вызовите бота ещё раз.');const c=open(g,+tok[3]||undefined);if(tok[1]==='r')return askNew(c);
      return txt(`Добавляю людей в группу «${esc(c.title)}».\n\n1. Нажмите скрепку и выберите «Контакт».\n2. Выберите друга и отправьте.\n\nМожно прислать нескольких по очереди. Имя возьму такое, как у вас в телефоне. Номер бот не сохраняет.`)}
    let st=db.msg(id,0);if(st&&(!okChat(st.chat)||goneFrom(db.chat(st.chat),id)))st=null;if(!st){const g=groups(id);if(g.length>1&&!/^\/(start|help)/.test(T)){const v=pickGroup(id);return txt(v.text+'\nВыберите, потом отправьте ещё раз.',v.kb)}if(g[0])st={kind:'dm',chat:g[0]}}
    if(!st)return txt(m.contact?'Не знаю, в какую группу добавить. Отправьте в группе /uchastniki и нажмите «Добавить из контактов».':'Я считаю расходы в групповых чатах. Добавьте меня в группу с друзьями, и я расскажу, что делать.',m.contact?undefined:[[{text:'Добавить в группу',url:`https://t.me/${username}?startgroup=1`}]]);
    const c=st.ask?via(db.chat(st.chat),id,st.th):open(st.chat,st.th);if(m.contact)return contact(c,m,txt);
    const cm=T.match(/^\/([a-z_]+)(?:@\w+)?\s*([\s\S]*)$/i),q=cm?.[1].toLowerCase(),arg=cm?.[2].trim();
    if(q==='start'||q==='help'){const many=groups(id).length>1;return txt(`Пишите или диктуйте расходы прямо сюда, в группу «${esc(c.title)}» придёт короткий итог.\n\n${EX}`,[...(many?[[B('Другая группа','dgrp')]]:[]),[{text:'Добавить в группу',url:`https://t.me/${username}?startgroup=1`}]])}
    if(q==='gruppa'){const v=pickGroup(id);return txt(v.text,v.kb)}
    if(q&&Object.hasOwn(VIEWS,q)&&!arg){const v=await VIEWS[q](c);return send(c,v.text,{reply_markup:{inline_keyboard:v.kb}})}
    if(q==='rashod'&&!arg)return askNew(c);if(q==='uchastniki')return addReply(c,m,arg);
    if(q==='rashod'||q==='proekt')return process(c,u,{text:arg.slice(0,2000)},m,{project:q==='proekt'});
    if(q)return txt('Такой команды нет. Чтобы записать расход, просто напишите его.');
    // Ответ на вопрос бота: явный или следующее сообщение после вопроса
    const rid=m.reply_to_message?.message_id||(Date.now()-(st.askAt||0)<6e5?st.ask:0),p=rid&&db.msg(id,rid);
    if(p?.kind==='ask'){const at=db.msg(id,-rid),k=at&&!goneFrom(db.chat(at.chat),id)?via(db.chat(at.chat),id,at.th):c;return answered(k,m,p,rid)}
    const pic=picOf(m),x=pic?await readPic(c,m,pic,(m.caption||'').replace(/^\/\S+\s*/,'').trim(),u):await getText(c,m);if(x)await process(c,u,x,m)}
  async function contact(c,m,txt){const id=m.chat.id,g=raw(c),k=m.contact,name=phoneName(k);if(!name)return txt(`Не смог взять имя «${esc(cut(k.first_name||'',40))}»: нужно слово из букв. Переименуйте контакт и пришлите ещё раз.`);
    const un=k.user_id&&await tg.call('getChatMember',{chat_id:g.id,user_id:k.user_id}).then(x=>x?.user?.username,()=>undefined),t=k.user_id?{user:{id:k.user_id,first_name:name,username:un},un}:{};
    const r=fromPhone(g,t,name);
    if(r.ask){const q=await txt(`<b>${esc(cap(name))}: кто это в списке?</b>\nЕсли выбрать имя, дальше буду показывать «${esc(cap(name))}», долги сохранятся.`,[...grid(loose(g).map(m=>B(m.name,'ct:'+m.id)),3),[B('Новый человек','ct:new')]]);db.setMsg(id,q.message_id,{kind:'ct',chat:g.id,t,name});return}
    return dmDone(g,r,k.user_id,txt)}
  const dmDone=(c,r,linked,txt)=>{if(r.bad)return txt(esc(r.bad));db.save(c);return txt(`В списке: ${nm(c,r.id)}.${linked?'':' Аккаунт Telegram в контакте не указан, поэтому бот спросит этого человека, кто он, когда тот напишет сам.'} Можно прислать ещё контакт.`)};
  async function dmButton(q){const id=q.message.chat.id,mid=q.message.message_id,d=db.msg(id,mid);if(d?.kind!=='ct')return;const c=db.chat(d.chat),r=fromPhone(c,d.t,d.name,q.data.slice(3));
    if(!r.bad)db.delMsg(id,mid);return dmDone(c,r,!!d.t.user,t=>r.bad?send({id},t):edit({id},mid,{text:t}))}
  function addTagged(c,m,text){const T=tagsOf(m),src=m.text||m.caption||'';if(!T.length)return{...addPeople(c,text),ask:[]};
    let t='',k=0;T.forEach((x,j)=>{t+=src.slice(k,x.i)+` \u0001${j} `;k=x.i+x.n});t=(t+src.slice(k)).replace(/^\/\S+/,'');const ok=[],bad=[],ask=[];
    for(const seg of t.split(/[,;\n]/)){const w=seg.split(/\s+/).filter(x=>x&&!/^(и|это|[-–—:=()]+)$/i.test(x)).map(x=>x.replace(/^[-–—:=()]+|[-–—:=().!]+$/g,'')).filter(Boolean),g=w.filter(x=>x[0]==='\u0001').map(x=>T[+x.slice(1)]),n=w.filter(x=>x[0]!=='\u0001');
      if(g.length&&n.length&&g.length!==n.length){bad.push('Не понял, чьё это имя: '+n.join(', ')+'. Напишите имя рядом с отметкой, а людей через запятую.');continue}
      if(!g.length){const r=addPeople(c,n.join(','));ok.push(...r.ok);bad.push(...r.bad);continue}
      g.forEach((x,j)=>{const r=tagged(c,x,n[j]);if(r.id)ok.push(r.id);else if(r.bad)bad.push(r.bad);else ask.push(x)})}
    return{ok:[...new Set(ok)],bad,ask}}
  const askTag=(c,d)=>({text:`<b>Кто это: ${tagName(d.q[0])}?</b>\n${d.q[0].user?`Выберите имя из списка, дальше буду показывать «${esc(cap(cleanName(d.q[0].user)))}».`:'У людей с ником Telegram не передаёт боту имя из телефона. Выберите имя здесь или пришлите контакт.'}`,kb:[...grid(loose(c).map(m=>B(m.name,'tag:'+m.id)),3),[B('Новый человек','tag:0')],...(d.q[0].user?[]:[[fromBtn(c)]])]});
  const askName=(c,t,o)=>prompt(c,`как записать ${tagName(t)}? Имя одним словом.`,{what:'tagname',tag:t},{...o,hint:'Имя'});
  // Следующий вопрос «кто это». Когда свободных имён нет: новый человек, а для ника нужно имя рядом
  const tagStep=(c,q)=>{if(loose(c).length&&q.length)return askTag(c,{q});const no=[];for(const t of q.splice(0))if(t.user)tagged(c,t);else no.push(t);db.save(c);
    return no.length?{text:`Напишите имя рядом с ником: ${no.map(t=>`<code>/uchastniki @${esc(t.un)} Имя</code>`).join(', ')}`,kb:[[fromBtn(c)]]}:null};
  async function addReply(c,m,text){const{ok,bad,ask}=addTagged(c,m,text);db.save(c);
    if(ok.length||bad.length||!ask.length)await say(c,m,[ok.length?`В списке: ${list(c,ok)}.`:'',...bad.map(esc)].filter(Boolean).join('\n')||'Отметьте друзей через @ или напишите имена через запятую.',ok.length?{reply_markup:{inline_keyboard:[[B('Кто участвует','mem')]]}}:{});
    if(ask.length){const v=tagStep(c,ask);if(v){const s=await say(c,m,v.text,{reply_markup:{inline_keyboard:v.kb}});if(ask.length)db.setMsg(c.id,keyOf(s,m.from),{kind:'tag',q:ask})}}return!!(ok.length||ask.length)}
  const total=new Map();
  async function people(c,note){const g0=raw(c).id;let n=total.get(g0);if(!n){n=await tg.call('getChatMemberCount',{chat_id:g0}).then(x=>x-1,()=>0);total.set(g0,n);setTimeout(()=>total.delete(g0),6e5).unref()}
    const l=live(c),g=l.filter(m=>m.guest),a=l.filter(m=>!m.guest),z=loose(c);
    return{text:`${note?note+'\n\n':''}<b>Участники</b>\n${a.length?a.map(m=>nm(c,m.id)+(m.un?` <code>@${esc(m.un)}</code>`:'')).join('\n'):'Пока никого.'}${g.length?`\n\n<b>Не из чата</b>, только в своих проектах\n${g.map(m=>nm(c,m.id)).join('\n')}`:''}${n>a.length?`\n\nВ группе ${plural(n,'человек','человека','человек')}, в списке ${a.length}. Telegram не показывает боту, кто в группе, поэтому добавьте остальных: отметьте их через @ или впишите имена.`:''}${z.length?`\n\nБот пока не знает аккаунты: ${z.map(m=>nm(c,m.id)).join(', ')}. Нажмите «Добавить людей» и отметьте их через @. На долги это не влияет.`:''}`,
      kb:[[B('Я участвую','join')],[B('Добавить людей','memadd'),B('Изменить моё имя','myname')],[fromBtn(c)],...(l.length?[[B('Убрать человека','memrm')]]:[])]}}

  // ---- показ
  const list=(c,ids,x)=>ids.map(i=>nm(c,i,x)).join(', ');
  // «Марк должен Тимуру 1450»: заплатил один, вся сумма на другом
  const debt=r=>r.kind==='exp'&&r.title==='Долг'&&!r.pays&&!r.custom&&r.parts?.length===1&&r.parts[0]!==r.payer;
  function recLines(c,r,x=[]){
    if(debt(r))return`<b>Долг:</b> ${nm(c,r.parts[0],x)} → ${nm(c,r.payer,x)}, ${r.amt?`<b>${money(c,r.amt)}</b>`:'сумма не названа'}`;
    if(r.kind==='pay')return`<b>Перевод:</b> ${nm(c,r.from,x)} → ${nm(c,r.to,x)}, <b>${money(c,r.amt)}</b>`;
    const o=[`<b>${esc(r.title)}</b>: ${r.amt?`<b>${money(c,r.amt)}</b>`:'сумма не названа'}`];
    if(r.pays){const k=Object.keys(r.pays).filter(i=>r.pays[i]>0),rest=L.restOf(r);
      o.push(k.length?'Оплачено: '+k.map(i=>nm(c,i,x)+' '+money(c,r.pays[i])).join(', '):'Пока не оплачено');
      if(rest>0&&r.amt)o.push(`Осталось оплатить: ${money(c,rest)}${r.plan?.length?', заплатит '+list(c,r.plan,x):''}`)}
    else o.push('Оплата: '+nm(c,r.payer,x));
    if(r.custom)o.push('Доли: '+r.parts.map(i=>nm(c,i,x)+' '+money(c,r.custom[i])).join(', '));
    else if(r.parts.length){const s=r.amt?Object.values(L.shares(r,c.cur)):[],same=s.every(v=>v===s[0]);
      o.push(`${r.all?'Делим на всех':'Делим на выбранных'}${s.length?`, ${same?'':'примерно '}по ${money(c,s[0])}`:''}: ${list(c,r.parts,x)}`)}
    return o.join('\n')}
  function short(c,r){const P=prj(c,r.prj),pt=P?`, проект «${esc(P.name)}»`:'',tail=r.ok&&r.ok!==c.mem.find(m=>m.id===(r.payer||r.from))?.name?` Записано от: ${esc(r.ok)}.`:'';
    if(r.kind==='pay')return`Перевод: ${nm(c,r.from)} → ${nm(c,r.to)}, <b>${money(c,r.amt)}</b>${pt}.${tail}`;if(debt(r))return`Долг: ${nm(c,r.parts[0])} → ${nm(c,r.payer)}, <b>${money(c,r.amt)}</b>${pt}.${tail}`;
    const s=Object.values(L.shares(r,c.cur)),same=s.every(v=>v===s[0]),each=`${same?'':'примерно '}по ${money(c,s[0]||0)}`;
    return`<b>${esc(r.title)}, ${money(c,r.amt)}</b>${pt}. ${paidBy(c,r)}${r.custom?'. Доли: '+r.parts.map(i=>nm(c,i)+' '+money(c,r.custom[i])).join(', '):r.all?`, с каждого ${each}`:`. Делим: ${list(c,r.parts)}, ${each}`}.${tail}`}
  function paidBy(c,r){if(!r.pays)return'Оплата: '+nm(c,r.payer);const k=Object.keys(r.pays).filter(i=>r.pays[i]>0),rest=L.restOf(r);
    return(k.length?'Оплачено: '+k.map(i=>nm(c,i)+' '+money(c,r.pays[i])).join(', '):'Пока не оплачено')+(rest>0&&k.length?`, осталось ${money(c,rest)}`:'')}
  const target=(c,i,recs=c.recs)=>i[0]==='#'?esc(recs.find(r=>r.id===i.slice(1))?.title||'Счёт')+' (оплатить)':null;
  const lines=(c,l,recs,x=[])=>l.map(q=>`${nm(c,q.from,x)} → ${target(c,q.to,recs)||nm(c,q.to,x)}: <b>${money(c,q.amt)}</b>`);
  const rows=(c,recs,plan,x=[])=>lines(c,L.pairs(recs,[...c.mem,...x],c.cur,plan),recs,x);
  const fill=(c,d)=>{const base=d.mk?d.mk.parts:d.prj&&prj(c,d.prj)?prj(c,d.prj).parts:grp(c);
    for(const r of d.recs)if(r.kind==='exp'&&r.all)r.parts=[...new Set([...base.filter(i=>!(r.exc||[]).includes(i)),...(d.mk?[]:d.people.map(p=>p.id))])];return d};
  function draftView(c,d){fill(c,d);if(d.menu==='eat'||d.menu==='dish')return eatView(c,d);if(d.menu)return draftMenu(c,d);const x=d.people,kb=[],pays=d.recs[0]?.kind==='pay';
    const over=d.recs.some(r=>r.amt&&L.restOf(r)<0),none=d.recs.some(r=>r.kind==='exp'&&!r.parts.length),un=d.recs.findIndex(r=>r.un),ready=!over&&!none&&un<0&&d.recs.every(r=>r.amt);
    let t=`<b>${d.mk?'Создать проект?':pays?'Записать перевод?':d.recs.length&&d.recs.every(debt)?'Записать долг?':d.recs.length>1?'Добавить расходы?':'Добавить расход?'}</b>\n`;
    if(d.mk)t+=`\n<b>${esc(d.mk.name)}</b>\nУчаствуют: ${list(c,d.mk.parts,x)}\n`;
    t+=d.recs.map(r=>'\n'+recLines(c,r,x)+(r.un?`\n<b>Внесли ${money(c,r.un)}, но не сказано кто.</b> Выберите ниже.`:'')).join('\n');
    if(!d.mk&&d.prj)t+=`\n\nПроект: ${esc(prj(c,d.prj)?.name||'')}`;
    if(x.length)t+=`\n\nНовые люди, не из чата: ${x.map(p=>esc(p.name)).join(', ')}`;
    if(over)t+='\n\n<b>Оплачено больше, чем стоит.</b> Исправьте текст.';if(none)t+='\n\n<b>Не осталось никого, на кого делить.</b> Исправьте текст.';
    if(ready&&d.recs.length&&(d.mk||d.recs.some(r=>L.restOf(r)>0))){const L1=d.recs.map((r,i)=>({...r,id:'d'+i})),a=rows(c,L1,false,x);
      t+=`\n\n<b>Кто кому должен сейчас</b>\n${a.join('\n')||'Пока никто никому.'}`;if(L1.some(r=>L.restOf(r)>0))t+=`\n\n<b>Когда оплатят всё</b>\n${rows(c,L1,true,x).join('\n')||'Все в расчёте.'}`}
    if(!d.mk&&!pays&&grp(c).length<2)t+='\n\nВ списке участников меньше двух человек. Пусть друзья нажмут «Я участвую», и расход разделится на всех.';
    if(d.strange)t+=`\n\n<b>Не знаю, кто это: ${d.strange.map(esc).join(', ')}.</b> Если это люди, добавьте их в /uchastniki и отправьте расход ещё раз.`;
    if(d.chk){const n=billNote(c,d.chk);if(eaten(d)){const l=d.chk.items;t+='\n\n'+l.slice(0,30).map((q,i)=>`${esc(q.name)}, ${money(c,q.amt)}: ${ate(c,d,i)}`).join('\n')+(l.length>30?`\n…и ещё ${plural(l.length-30,'позиция','позиции','позиций')}`:'')}else if(d.chk.items.length)t+=`\n\nПо чеку: ${plural(d.chk.items.length,'позиция','позиции','позиций')}`;if(n)t+=`\n\n<b>Проверьте сумму.</b> ${n}`;if(d.lost)t+=`\n\nНе понял уточнение «${esc(cut(d.chk.arg,200))}», взял только чек.`}
    if(d.heard)t+=`\n\n<i>Распознано: ${esc(cut(d.text,600))}</i>`;
    if(d.over)t+=`\n\n${d.over} Разобрал по простым правилам, проверьте внимательнее.`;else if(d.rough)t+='\n\nУмный разбор сейчас недоступен, понял по простым правилам. Проверьте внимательнее.';
    d.recs.forEach((r,i)=>{if(!r.amt)kb.push([B(d.recs.length>1?'Вписать сумму: '+r.title:'Вписать сумму','damt:'+i)])});
    if(un>=0)kb.push(...grid([...live(c),...x].map(m=>B('Внёс: '+m.name,`dwho:${un}:${m.id}`)),2));
    if(d.pick)kb.push(...grid([...c.prj.filter(p=>!p.closed).map(p=>B((p.id===d.prj?'✓ ':'')+p.name,'dprj:'+p.id)),B((d.prj?'':'✓ ')+'Без проекта','dprj:0')],2));
    kb.push([...(ready?[B(d.mk?'Создать проект':'Добавить','dyes')]:[]),B('Отмена','dno')]);
    if(d.chk)kb.push([B('Изменить сумму','damt:'+d.chk.i),B('Изменить название','dtitle')]);if(d.chk&&d.chk.items.length>1&&d.recs[d.chk.i]?.amt)kb.push([B(eaten(d)?'Изменить, кто ел':'Разделить по блюдам','dl:0')]);
    const l=[d.chk?B('Кто платил, на кого делить','dm:m'):c.dm?B('Изменить текст','dtext'):B('Изменить','dm:m')];if(c.dm&&!d.mk&&!d.pick&&c.prj.some(p=>!p.closed))l.push(B('Изменить проект','dpick'));kb.push(l);
    if(!d.mk&&!pays&&grp(c).length<2)kb.push([B('Я участвую','djoin')]);
    if(c.dm){t+=`\n\nГруппа: ${esc(c.title)}`;if(groups(c.id).length>1)kb.push([B('Другая группа','dgrp')])}
    return{text:t,kb}}
  // Правка черновика в группе: всё кнопками, чтобы ничего не писать в чат
  function draftMenu(c,d){const r=d.recs[0],one=d.recs.length===1&&!d.mk,x=d.people,P=[...live(c),...x],back=[B('Назад','dm:m')];let t=d.recs.map(r=>recLines(c,r,x)).join('\n\n');if(!d.mk&&d.prj)t+=`\nПроект: ${esc(prj(c,d.prj)?.name||'')}`;
    if(d.menu==='who')return{text:t+'\n\n<b>Кто платил всю сумму?</b>',kb:[...grid(P.map(m=>B((!r.pays&&r.payer===m.id?'✓ ':'')+m.name,'dpay:'+m.id)),3),back]};
    if(d.menu==='for')return{text:t+'\n\n<b>На кого делим?</b> Нажмите имя, чтобы включить или выключить.',kb:[...grid(P.map(m=>B((r.parts.includes(m.id)?'✓ ':'')+m.name,'dfor:'+m.id)),3),[B('Готово','dm:0')]]};
    if(d.menu==='prj')return{text:t+'\n\n<b>К какому проекту отнести?</b>',kb:[...grid([...c.prj.filter(p=>!p.closed).map(p=>B((p.id===d.prj?'✓ ':'')+p.name,'dprj:'+p.id)),B((d.prj?'':'✓ ')+'Без проекта','dprj:0')],2),back]};
    const kb=d.recs.slice(0,10).map((r,i)=>[B(one?'Сумму':'Сумму: '+r.title,'damt:'+i)]);if(one&&r.kind==='exp'){kb[0].push(B('Кто платил','dm:who'));kb.push([B('На кого делим','dm:for')])}
    if(!d.mk&&c.prj.some(p=>!p.closed))(one&&r.kind==='exp'?kb.at(-1):(kb.push([]),kb.at(-1))).push(B('Проект','dm:prj'));
    return{text:t+`\n\n<b>Что изменить?</b>${d.chk?'':`\nМожно и заново: нажмите на текст, чтобы скопировать, исправьте и отправьте.\n<code>/${d.project?'proekt':'rashod'} ${esc(cut(d.text,900))}</code>`}`,kb:[...kb,[B('Назад','dm:0'),B('Отмена','dno')]]}}
  function recView(c,r,note){const P=prj(c,r.prj);
    return{text:`${note?note+'\n\n':''}${recLines(c,r)}${P?`\nПроект: ${esc(P.name)}`:''}\n${day(r.ts)}${r.ok?', подтверждение: '+esc(r.ok):''}${r.ed?', последняя правка: '+esc(r.ed):''}`,
      kb:r.del?[[B('Вернуть запись','back:'+r.id)]]:[[B(r.kind==='pay'?'Изменить перевод':debt(r)?'Изменить долг':'Изменить расход','e:'+r.id),B('Кто кому должен','debts:0:new')]]}}
  function editView(c,r,mode){const v=recView(c,r),i=r.id,back=[B('Назад','e:'+i)];
    const P=[...live(c),...c.mem.filter(m=>m.gone&&r.parts?.includes(m.id))];
    if(mode==='who')return{text:v.text+'\n\n<b>Кто платил всю сумму?</b>',kb:[...grid(P.map(m=>B((!r.pays&&r.payer===m.id?'✓ ':'')+m.name,`p:${i}:${m.id}`)),3),back]};
    if(mode==='for')return{text:v.text+'\n\n<b>На кого делим?</b> Нажмите имя, чтобы включить или выключить.',kb:[...grid(P.map(m=>B((r.parts.includes(m.id)?'✓ ':'')+m.name,`t:${i}:${m.id}`)),3),[B('Впишу суммы по людям',`e:${i}:cust`)],[B('Готово','v:'+i)]]};
    if(mode==='prj')return{text:v.text+'\n\n<b>К какому проекту отнести?</b>',kb:[...grid([...c.prj.filter(p=>!p.closed||p.id===r.prj).map(p=>B((p.id===r.prj?'✓ ':'')+p.name,`j:${i}:${p.id}`)),B((r.prj?'':'✓ ')+'Без проекта',`j:${i}:0`)],2),back]};
    return{text:v.text+'\n\n<b>Что изменить?</b>',kb:r.kind==='pay'?[[B('Изменить сумму',`e:${i}:amt`)],[B('Удалить запись','del:'+i),B('Готово','v:'+i)]]:
      [[B('Сумму',`e:${i}:amt`),B('Название',`e:${i}:title`)],[B('Кто платил',`e:${i}:who`),B('Оплату по частям',`e:${i}:pays`)],[B('На кого делим',`e:${i}:for`),B('Проект',`e:${i}:prj`)],[B('Удалить запись','del:'+i),B('Готово','v:'+i)]]}}
  const scoped=(c,p)=>live2(c).filter(r=>!p||r.prj===p);
  const ledger=(c,plan,recs=live2(c))=>L.ledger(recs,c.mem,c.cur,plan,i=>prj(c,i)?i:'');
  const owes=(c,p,plan)=>{const g=ledger(c,plan);return p?g.by[p]||[]:g.total};
  function debtsView(c,p,note){p=prj(c,p)?p:null;const R=scoped(c,p),now=owes(c,p),bills=R.filter(r=>L.restOf(r)>0),kb=[];
    let t=`${note?note+'\n\n':''}<b>Кто кому должен${p?`: ${esc(prj(c,p).name)}`:''}</b>\n${now.map(q=>`${nm(c,q.from)} → ${nm(c,q.to)}: <b>${money(c,q.amt)}</b>`).join('\n')||(R.length?'Все в расчёте.':'Записей пока нет. Чтобы добавить первую, отправьте /rashod')}`;
    if(bills.length)t+=`\n\n<b>Ещё не оплачено</b>\n${bills.map(r=>`${esc(r.title)}: осталось ${money(c,L.restOf(r))}`).join('\n')}\n\n<b>Когда оплатят всё</b>\n${lines(c,owes(c,p,true),c.recs).join('\n')||'Все в расчёте.'}`;
    for(const q of now.slice(0,12))kb.push([B(`Перевод сделан: ${c.mem.find(m=>m.id===q.from)?.name} → ${c.mem.find(m=>m.id===q.to)?.name}, ${money(c,q.amt)}`,`pay:${q.from}:${q.to}:${q.amt}:${p||0}`)]);
    if(now.length)kb.push([B('Перевели другую сумму',`other:${p||0}`)]);
    for(const r of bills.slice(0,6))kb.push([B('Внести оплату: '+r.title,'bill:'+r.id)]);
    const Q=c.prj.filter(q=>!q.closed&&live2(c).some(r=>r.prj===q.id));
    if(Q.length)kb.push(...grid([B((p?'':'✓ ')+'Все вместе','debts:0'),...Q.slice(0,11).map(q=>B((p===q.id?'✓ ':'')+q.name,'debts:'+q.id))],2));
    return{text:t,kb}}

  // ---- табло: одно сообщение, бот правит его на месте
  const LIM=3750;
  function boardText(c){const g=ledger(c),R=live2(c);
    const S=[...c.prj.map(p=>p.id),''].map(id=>{const p=prj(c,id),l=R.filter(r=>p?r.prj===id:!prj(c,r.prj)).slice(p?0:g.from);return{p,exp:l.filter(r=>r.kind==='exp'),due:g.by[id]||[],paid:g.paid[id]||[]}}).filter(x=>x.due.length||(x.exp.length||x.paid.length)&&!x.p?.closed);
    const some=c.prj.some(p=>S.some(x=>x.p===p)),sent=S.flatMap(x=>x.paid).reduce((a,q)=>a+(q.off?0:q.amt),0);
    const tail=(l,n)=>n?l.slice(-n):[],early=(h,...w)=>h>0?[`…${plural(h,...w)} раньше, все в «Истории»`]:[];
    const left=(l,k)=>l.length?`<i>Осталось</i>\n${[...lines(c,l.slice(0,k),c.recs),...(l.length>k?[`…и ещё ${plural(l.length-k,'долг','долга','долгов')}`]:[])].join('\n')}`:'Все в расчёте.';
    const make=(n,k,m)=>{const o=S.slice(-m).map(({p,exp,due,paid})=>{const show=tail(exp,n),pn=tail(paid,Math.min(n,10)),cost=exp.filter(r=>!debt(r));
        return[[`<b>${p?esc(p.name):some?'Без проекта':'Расходы'}</b>${cost.length?(p||some?', расходы ':': ')+money(c,cost.reduce((a,r)=>a+r.amt,0)):''}`,...early(exp.length-show.length,'запись','записи','записей'),
          ...show.map(r=>debt(r)?`• ${esc(r.title)}: ${nm(c,r.parts[0])} → ${nm(c,r.payer)}, ${money(c,r.amt)}`:`• ${esc(r.title)}: ${money(c,r.amt)}. ${paidBy(c,r)}`)].join('\n'),
          ...(paid.length?[['<i>Уже перевели</i>',...early(paid.length-pn.length,'перевод','перевода','переводов'),...pn.map(q=>`✓ ${nm(c,q.from)} → ${nm(c,q.to)}: ${money(c,q.amt)}, ${q.off?'зачёт встречного долга':day(q.ts)}`)].join('\n')]:[]),left(due,k)].join('\n\n')});
      if(S.length>m)o.unshift(`…${plural(S.length-m,'раздел','раздела','разделов')} раньше`);
      if(some)o.push(`<b>Итого по всем проектам</b>\n${sent?`Уже перевели: ${money(c,sent)}\n\n`:''}${left(g.total,k*2)}`);else if(!S.length)o.push('Все в расчёте.');
      return'<b>Кто кому должен</b>\n\n'+o.join('\n\n')};
    let t='';for(const[n,k,m]of[[1e9,1e9,1e9],[15,1e9,1e9],[8,30,1e9],[4,15,1e9],[2,10,15],[0,5,10],[0,3,6]]){t=make(n,k,m);if(t.length<=LIM)break}return t}
  function boardView(c){const d=new Date(),body=boardText(c)+`\n\nНовый расход: смахните это сообщение влево и напишите${hear?' или надиктуйте':''}${look?', можно фото чека':''}.`+(c.board?.pin?'':'\n\nЗакрепите это сообщение: нажмите на него, удерживайте и выберите «Закрепить».');
    return{body,text:`${body}\n\n<i>Обновлено ${day(d)} в ${d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:tz})}</i>`,kb:[[B('Перевод сделан','debts:0'),B('История','h:0:0')]]}}
  const boardT=new Map(),boardQ=new Map(),inLine=(c,f)=>{const p=(boardQ.get(c.id)||Promise.resolve()).then(f).catch(e=>log('табло:',e.message));boardQ.set(c.id,p);return p};
  function touch(c,ms=boardMs){if(!c.board)return;clearTimeout(boardT.get(c.id));const t=setTimeout(()=>{boardT.delete(c.id);inLine(c,()=>refresh(c))},ms);t.unref();boardT.set(c.id,t)}
  async function refresh(c){const b=c.board;if(!b)return;const v=boardView(c),sig=createHash('sha1').update(v.body).digest('hex');if(b.sig===sig)return;
    try{await edit(c,b.id,v);b.sig=sig;base.save(c)}catch(e){if(/message to edit not found|MESSAGE_ID_INVALID|message can't be edited/i.test(e.message)){const th=b.th;log('табло: старое сообщение не нашлось, присылаю новое:',c.id,e.message);return put1(c,th)}if(e.code!==403)touch(c,Math.max(boardMs,3e4));throw e}}
  async function put1(c,th){c.board=null;const v=boardView(c),s=await send(c,v.text,{disable_notification:true,...(th&&{message_thread_id:th}),reply_markup:{inline_keyboard:v.kb}});c.board={id:s.message_id,...(th&&{th}),sig:createHash('sha1').update(v.body).digest('hex')};base.save(c)}
  // Табло появляется после первой записи; again: прислать заново вниз чата, старое убрать
  const place=(c,th,again)=>inLine(c,async()=>{const old=c.board;if(old&&!again)return;if(!live2(c).length&&!old)return;log('табло: присылаю новое,',old?'по команде /tablo:':'первое в группе:',c.id);await put1(c,th);
    if(old)await tg.call('deleteMessage',{chat_id:c.id,message_id:old.id}).catch(()=>edit(c,old.id,{text:'Табло теперь в новом сообщении ниже.'}).catch(()=>{}))});
  for(const id of base.boards())touch(base.chat(id),boardMs*2);

  const PAGE=6;
  function histView(c,page,only){const all=live2(c).filter(r=>!only||r.kind==='pay').reverse(),n=Math.max(1,Math.ceil(all.length/PAGE));page=Math.min(Math.max(0,page),n-1);
    const l=all.slice(page*PAGE,page*PAGE+PAGE),x=only?1:0;
    const left=r=>{const k=live2(c),q=ledger(c,false,k.slice(0,k.indexOf(r)+1)).total.find(q=>q.from===r.from&&q.to===r.to||q.from===r.to&&q.to===r.from);return q?`После него: ${nm(c,q.from)} → ${nm(c,q.to)}, ${money(c,q.amt)}`:'После него долга между ними не осталось'};
    const t=l.map((r,i)=>`${page*PAGE+i+1}. ${day(r.ts)}\n${recLines(c,r)}${r.kind==='pay'?'\n'+left(r):''}${prj(c,r.prj)?`\nПроект: ${esc(prj(c,r.prj).name)}`:''}`).join('\n\n');
    return{text:`<b>${only?'История переводов':'История'}</b>${n>1?`, страница ${page+1} из ${n}`:''}\n\n${t||'Записей пока нет.'}${l.length?'\n\nЧтобы изменить запись, нажмите её номер.':''}`,
      kb:[...grid(l.map((r,i)=>B(`Изменить ${page*PAGE+i+1}`,'e:'+r.id)),3),...(n>1?[[...(page?[B('Новее',`h:${page-1}:${x}`)]:[]),...(page<n-1?[B('Раньше',`h:${page+1}:${x}`)]:[])]]:[]),[B(only?'Показать все записи':'Только переводы',`h:0:${1-x}`)]]}}
  function prjView(c,note){const Q=c.prj.filter(p=>!p.closed),A=prj(c,c.active);
    return{text:`${note?note+'\n\n':''}<b>Проекты</b>\n${Q.map(p=>{const s=live2(c).filter(r=>r.prj===p.id&&r.kind==='exp').reduce((a,r)=>a+r.amt,0);return`${p.id===c.active?'✓ ':''}${esc(p.name)}: ${s?money(c,s):'расходов нет'}, ${plural(p.parts.length,'участник','участника','участников')}`}).join('\n')||'Пока ни одного.'}\n\n${A?`Новые расходы идут в «${esc(A.name)}».`:'Новые расходы идут без проекта.'}${Q.length?' Нажмите название, чтобы выбрать.':''}`,
      kb:[...grid(Q.map(p=>B((p.id===c.active?'✓ ':'')+p.name,'pr:'+p.id)),2),...(A?[[B('Записывать без проекта','pr:0')],[B('Добавить людей','pradd:'+A.id),B('Закрыть проект','prend:'+A.id)]]:[]),[B('Создать проект','prnew')]]}}

  // ---- лимит на ИИ: на группу в сутки и на все группы вместе в месяц. null: можно, запрос посчитан; иначе когда снова можно
  const today=()=>new Date().toISOString().slice(0,10);
  function spend(c){const id=raw(c).id,d=today();if(db.usedMonth(d.slice(0,7))>=monthLimit){const n=new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7),1));return`Лимит ИИ на этот месяц исчерпан, до ${n.toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'})} понимаю только текст.`}
    if(db.used(id,d)>=limit)return'Лимит ИИ на сегодня исчерпан, до завтра понимаю только текст.';db.use(id);return null}

  // ---- вопросы с ответом
  // Вопрос, на который отвечают текстом, задаётся там же, где нажали. В группе он обращён к одному человеку и исчезает после ответа
  async function prompt(c,text,data,{user,msg,hint}={}){
    if(!c.dm){const s=await send(c,`<a href="tg://user?id=${user.id}">${esc(uname(c,user))}</a>, ${text}`,{...thread(msg),reply_markup:{force_reply:true,selective:true,input_field_placeholder:hint||'Текст'}});
      db.setMsg(c.id,s.message_id,{kind:'ask',...data});return fade(c,s.message_id,fadeMs*3)}
    const s=await send(c,cap(text),{reply_markup:{force_reply:true,input_field_placeholder:hint||'Текст или голосовое'}});
    db.setMsg(c.id,s.message_id,{kind:'ask',...data});db.setMsg(c.id,0,{kind:'dm',chat:c.raw.id,th:c.th,ask:s.message_id,askAt:Date.now()})}
  // Ответ туда, откуда спросили: в личку, лично в группе или, если иначе нельзя, в общую ленту
  const say=async(c,m,text,o)=>{const q=m.q,kb=o?.reply_markup?.inline_keyboard||[];if(!c.dm&&(q||m.ephemeral_message_id))try{return await quiet(c,{text,kb},m,q?q.from:m.from,q)}catch{}
    if(!c.dm)return temp(c,text,kb,q?{...m,message_id:0}:m,q?q.from:m.from);
    return send(c,text,{...(m.message_id&&!q?{reply_parameters:{message_id:m.message_id,allow_sending_without_reply:true}}:{}),...thread(m),...o})};
  const unknown=(c,m,un)=>say(c,m,`Не знаю, кто это: ${un.map(tagName).join(', ')}. Сначала добавьте в /uchastniki, потом отправьте ещё раз.`);
  async function getText(c,m){ // текст ответа; null, если уже сообщили об ошибке
    const N=named(c,m),t=N.text.trim();if(N.un.length){await unknown(c,m,N.un);return null}if(t)return{text:t.slice(0,2000)};
    const v=m.voice;if(!v){await say(c,m,'Понимаю только текст и голосовые сообщения.');return null}
    if(!hear){await say(c,m,'Голосовые пока не подключены. Напишите то же самое текстом.');return null}
    if(v.duration>300){await say(c,m,'Голосовое длиннее пяти минут. Разделите его на части.');return null}
    const stop=spend(c);if(stop){await say(c,m,stop);return null}
    tg.call('sendChatAction',{chat_id:c.id,action:'typing',...thread(m)}).catch(()=>{});
    try{const x=(await hear(await tg.file(v.file_id),v.duration)).trim();if(x)return{text:x.slice(0,2000),heard:true};await say(c,m,'В голосовом не разобрал слов. Попробуйте ещё раз.')}
    catch(e){log('голос:',e.message);await say(c,m,'Не получилось распознать голосовое. Попробуйте ещё раз или напишите текстом.')}
    return null}
  // ---- чек на фото. arg: уточнение рядом с командой, by: кто прислал фото (обычно он и платил)
  const picOf=m=>m?.photo?.length?{...m.photo.at(-1),mime:'image/jpeg'}:/^image\/(jpeg|png|webp)$/.test(m?.document?.mime_type||'')?{...m.document,mime:m.document.mime_type}:null;
  const bills=new Map(); // тот же снимок второй раз не читаем
  async function readPic(c,m,pic,arg,by){
    if(!look){await say(c,m,'Чеки пока не подключены. Напишите сумму текстом.');return null}
    if(pic.file_size>8e6){await say(c,m,'Снимок слишком большой. Отправьте его как фото, а не файлом.');return null}
    let b=bills.get(pic.file_unique_id);
    if(!b){const stop=spend(c);if(stop){await say(c,m,stop);return null}
      const busy=()=>tg.call('sendChatAction',{chat_id:c.id,action:'typing',...thread(m)}).catch(()=>{});busy();const t=setInterval(busy,4500);
      try{b=await look(await tg.file(pic.file_id),pic.mime)}catch(e){log('чек:',e.message);await say(c,m,'Не получилось прочитать чек. Попробуйте ещё раз или напишите сумму текстом.');return null}finally{clearInterval(t)}
      if(!b){await say(c,m,'Не нашёл на фото чека с суммой. Снимите его целиком, чтобы был виден итог, или напишите сумму текстом.');return null}
      if(pic.file_unique_id){bills.set(pic.file_unique_id,b);if(bills.size>50)bills.delete(bills.keys().next().value)}}
    return{text:`${b.title} ${b.total/100}${arg?' '+arg:''}`.slice(0,2000),chk:{...b,arg:(arg||'').slice(0,1500),by:by&&c.mem.find(k=>k.tg===by.id&&!k.gone)?.id}}}
  const FOREIGN={'₽':/^(RUB|RUR|РУБ|₽|)$/i};
  // Что сверить глазами: итог против позиций, валюта
  function billNote(c,k){const o=[];if(!k.seen)o.push('Итога на фото не видно, сложил позиции.');else if(k.items.length&&k.sum!==k.total)o.push(`Итог в чеке ${money(c,k.total)}, а позиции дают ${money(c,k.sum)}. Возможно, не всё прочиталось.`);
    if(FOREIGN[c.cur]&&!FOREIGN[c.cur].test(k.cur))o.push(`В чеке другая валюта: ${esc(k.cur)}. Впишите сумму в ${c.cur}.`);return o.join('\n')}
  // Уточнение разбирается как обычная фраза про «Чек», потом подставляются название и сумма
  async function fromBill(c,me,k,a){const base=()=>({recs:[{kind:'exp',title:k.title,payer:k.by||me,parts:[],all:true,exc:[],amt:k.total}],people:[]});if(!k.arg)return{r:base(),i:0};
    const W=tailProject(c,`Чек ${k.total/100} ${k.arg}`),r=await understand({c,me,text:W.text,ask:a,log:e=>log('разбор:',e)}),q=r.recs?.find(q=>q.kind==='exp'&&/чек/i.test(q.title))||r.recs?.find(q=>q.kind==='exp');
    if(!q)return{r:base(),id:W.id,lost:true,i:0};q.title=k.title;if(!q.amt)q.amt=k.total;if(k.by&&k.by!==me&&q.payer===me&&!q.pays&&!/плат|купил|взял/i.test(k.arg))q.payer=k.by;return{r,id:W.id,i:r.recs.indexOf(q)}}

  // ---- кто что ел. d.eat {номер блюда: [кто]}, без отметки блюдо на всех (d.base)
  const eaten=d=>d.eat&&Object.keys(d.eat).length>0;
  function split(d){const r=d.chk&&d.recs[d.chk.i];if(!r||!d.eat)return;
    if(eaten(d)){r.custom=L.dishes(d.chk.items,d.eat,d.base,r.amt);r.parts=Object.keys(r.custom);r.all=false}else{delete r.custom;r.parts=d.base;r.all=d.all0;delete d.eat;delete d.base}}
  const ate=(c,d,i)=>d.eat?.[i]?list(c,d.eat[i],d.people):'на всех';
  const EAT=10;
  function eatView(c,d){const k=d.chk,r=d.recs[k.i],x=d.people;
    if(d.menu==='dish'){const q=k.items[d.cur],on=d.eat?.[d.cur]||[];return{text:`<b>${esc(q.name)}, ${money(c,q.amt)}</b>\n\nКто это ел? Если несколько человек, цена делится между ними поровну.\n\nСейчас: ${ate(c,d,d.cur)}`,
      kb:[...grid([...live(c),...x].map(m=>B((on.includes(m.id)?'✓ ':'')+m.name,`de:${d.cur}:${m.id}`)),3),[B((on.length?'':'✓ ')+'На всех','da:'+d.cur)],[B('Готово, к списку блюд','dl:'+Math.floor(d.cur/EAT))]]}}
    const n=Math.ceil(k.items.length/EAT),p=Math.min(d.page||0,n-1),s=r.custom||L.shares(r,c.cur),off=k.items.reduce((a,q)=>a+q.amt,0)-r.amt;
    return{text:`<b>${esc(r.title)}, ${money(c,r.amt)}: кто что ел</b>${n>1?`, страница ${p+1} из ${n}`:''}\n\nНажмите блюдо и отметьте, кто его ел. Остальное делится на всех: ${list(c,d.base||r.parts,x)}.${off?`\n\nПозиции отличаются от суммы на ${money(c,off)}, разницу разделил пропорционально.`:''}\n\n<b>Выходит с каждого</b>\n${Object.keys(s).map(i=>`${nm(c,i,x)}: ${money(c,s[i])}`).join('\n')}`,
      kb:[...k.items.slice(p*EAT,p*EAT+EAT).map((q,j)=>{const i=p*EAT+j;return[B(`${cut(q.name,24)}, ${money(c,q.amt)}: ${ate(c,d,i).replace(/&[a-z]+;/g,'')}`,'di:'+i)]}),...(n>1?[[...(p?[B('Назад','dl:'+(p-1))]:[]),...(p<n-1?[B('Дальше','dl:'+(p+1))]:[])]]:[]),[B('Добавить','dyes'),B('К чеку','dm:0')]]}}

  // Разбор расхода или проекта. into — карточка, которую заменяем
  // «Мясо 2400 на всех, баня»: проект назван в конце после запятой, в название расхода он не входит
  function tailProject(c,text){
    // «пластины на всех в каппы 3500»: «в каппы» тоже проект, а не часть названия
    for(const z of text.matchAll(/(?<=^|\s)(?:в|во|для)\s+([\p{L}-]{3,40})(?=[\s,.!]|$)/giu)){const p=c.prj.find(p=>!p.closed&&!/\s/.test(p.name.trim())&&(L.norm(p.name)===L.norm(z[1])||L.project(z[1],[p]).id)),rest=(text.slice(0,z.index)+text.slice(z.index+z[0].length)).replace(/\s+/g,' ').trim();if(p&&/\p{L}{3,}/u.test(rest))return{text:rest,id:p.id}}
    const m=text.match(/^([\s\S]*\d[\s\S]*?),\s*(?:проект\s+|в проекте\s+)?[«"]?([^,\d«»"]{2,40}?)[»"]?[.!\s]*$/iu);if(!m)return{text};const w=L.norm(m[2].trim());
    const p=c.prj.find(p=>!p.closed&&L.norm(p.name)===w)||(!/\s/.test(w)&&c.prj.find(p=>!p.closed&&L.project(w,[p]).id));return p?{text:m[1],id:p.id}:{text}}
  async function process(c,u,x,m,{project,into}={}){
    const me=ensure(c,u);if(!me)return whoami(c,u,{...x,project,into},m),true;db.save(c);
    const chk=x.chk,over=ask&&(!chk||chk.arg)?spend(c):null,a=over?null:ask;
    if(a)tg.call('sendChatAction',{chat_id:c.id,action:'typing',...thread(m)}).catch(()=>{});
    const F=chk&&await fromBill(c,me,chk,a),W=F?{id:F.id}:project?{text:x.text}:tailProject(c,x.text);
    const r=F?F.r:await understand({c,me,text:W.text,project,ask:a,log:e=>log('разбор:',e)});
    if(r.err){const g=r.err==='none'?`${project?'Не нашёл здесь проекта':'Не нашёл здесь расхода или перевода'}${x.heard?`. Услышал: «${esc(cut(x.text,300))}»`:''}. ${project?'Напишите название, а можно сразу людей и цены.':EX}`:esc(r.err);await say(c,m,g+(c.dm?'':'\nОтправьте команду ещё раз.'));return false}
    const d={kind:'draft',text:x.text,heard:x.heard,by:me,project,recs:r.recs,people:r.people,rough:r.rough,over,strange:r.strange,...(chk&&{chk:{...chk,i:F.i},lost:F.lost})};
    if(r.mk){d.mk=r.mk;let k=2;const n=d.mk.name;while(c.prj.some(p=>!p.closed&&L.norm(p.name)===L.norm(d.mk.name)))d.mk.name=n+' '+k++}
    else{const q=L.project(chk?chk.arg:x.text,c.prj);d.prj=W.id||q.id||c.active||null}
    if(d.mk&&!d.recs.length&&!into){const p=commit(c,d,uname(c,u)).p,t=`Проект «${esc(p.name)}» создан. Участвуют: ${list(c,p.parts)}. Новые расходы идут в него.`;await say(c,m,t,{reply_markup:{inline_keyboard:[[B('Добавить людей','pradd:'+p.id),B('Все проекты','prlist')]]}});return true}
    const v=draftView(c,d);
    if(into){const old=db.msg(c.id,into);if(!old||old.done){await say(c,m,'Эта запись уже решена. Чтобы изменить её, откройте /istoriya');return true}db.setMsg(c.id,into,d);await edit(c,into,v)}
    else await offer(c,m,d,v);
    return true}
  // Карточку проверки видит только автор. На обычное сообщение Telegram не даёт ответить лично, поэтому в ленте на время появляется кнопка
  async function offer(c,m,d,v){const z=m.q?m.q.from:m.from;if(c.dm){const s=await say(c,m,v.text,{reply_markup:{inline_keyboard:v.kb}});return db.setMsg(c.id,s.message_id,d)}
    if(m.q||m.ephemeral_message_id)try{const s=await quiet(c,v,m,z,m.q);return db.setMsg(c.id,keyOf(s,z),d)}catch{}
    const s=await temp(c,`${esc(uname(c,z))}, проверьте запись. Карточку увидите только вы.`,[[B('Проверить','chk')]],m.q?{...m,message_id:0}:m,z);db.setMsg(c.id,s.message_id,{kind:'tmp',uid:z.id,d});fade(c,s.message_id,fadeMs*20)}
  function commit(c,d,by){fill(c,d);const map={};
    for(const p of d.people){const old=c.mem.find(m=>L.norm(m.name)===L.norm(p.name));if(old)old.gone=false;const m=old||{id:nid(c,'m'),name:free(c,p.name),guest:true};if(!old)c.mem.push(m);map[p.id]=m.id}
    const I=i=>map[i]||i,K=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[I(k),v]));let p=null;
    if(d.mk){p={id:nid(c,'p'),name:d.mk.name,parts:d.mk.parts.map(I)};c.prj.push(p);c.active=p.id}else if(d.prj)p=prj(c,d.prj)||null;
    const out=d.recs.map(({un,...r})=>{const z={...r,id:nid(c,'r'),ts:Date.now(),by:d.by,ok:by,prj:p?.id||null};
      if(r.kind==='pay'){z.from=I(r.from);z.to=I(r.to)}else{z.parts=r.parts.map(I);if(r.payer)z.payer=I(r.payer);if(r.pays)z.pays=K(r.pays);if(r.custom)z.custom=K(r.custom);if(r.plan)z.plan=r.plan.map(I);
        if(p)for(const i of[...z.parts,...Object.keys(L.payOf(z))])if(c.mem.find(m=>m.id===i)?.guest&&!p.parts.includes(i))p.parts.push(i)}
      c.recs.push(z);return z});
    for(const z of out)z.sig=effect(c,z);db.save(c);return{recs:out,p}}
  // «Глеб 7000, Петя 5000», «Глеб и Петя по 7000» → {id:копейки}
  function sums(c,me,text){let t=L.digits(text),k=0;const o={},mem=live(c),bad=[];const N=L.nums(t);
    const names=s=>s.split(/[\s,;:.()]+/).filter(Boolean).map(w=>{const i=L.who(w,me,mem);if(!i&&/^\p{Lu}/u.test(w)&&!/^(По|И|За|Уже|Ещ[её]|Внес(ли|ла)?|Внёс|Оплатил[аи]?|Заплатил[аи]?)$/.test(w))bad.push(w);return i}).filter(Boolean);
    N.forEach((n,j)=>{const s=t.slice(k,n.i),l=names(s);k=n.i+n.n;if(!l.length&&j===N.length-1&&!Object.keys(o).length)l.push(...names(t.slice(k)));if(!l.length)l.push(me);
      const each=/(^|\s)по\s*$/i.test(s)||l.length===1,b=Math.floor(n.v/l.length);l.forEach((i,q)=>o[i]=(o[i]||0)+(each?n.v:b+(q<n.v-b*l.length?1:0)))});
    return bad.length?{err:`Не знаю, кто это: ${bad.map(esc).join(', ')}. Проверьте имя в /uchastniki`}:N.length?{o,names:names(t)}:{err:'',names:names(t)}}
  const DONE={amt(c,r,x){const n=x.v?{v:x.v}:L.nums(L.digits(x.text))[0];if(!n)return'Не нашёл суммы. Напишите число, например 2300.';if(r.kind==='exp'&&r.pays&&L.paidSum(r)>n.v)return`Уже оплачено ${money(c,L.paidSum(r))}, это больше новой суммы. Сначала измените оплату.`;r.amt=n.v;delete r.custom},
    title(c,r,x){r.title=cut(cap(x.text.replace(/\s+/g,' ').replace(/[.]+$/,'')),60)},
    cust(c,r,x,me){const s=sums(c,me,x.text);if(!s.o)return s.err||'Не нашёл сумм. Например: Глеб 1200, Петя 800.';const t=Object.values(s.o).reduce((a,b)=>a+b,0);if(t!==r.amt)return`По людям выходит ${money(c,t)}, а расход на ${money(c,r.amt)}. Напишите суммы так, чтобы они сошлись.`;r.custom=s.o;r.parts=Object.keys(s.o);r.all=false},
    pays(c,r,x,me){const s=sums(c,me,x.text);if(!s.o)return s.err||'Не нашёл сумм. Например: Глеб 7000, Петя 5000.';const t=Object.values(s.o).reduce((a,b)=>a+b,0);if(t>r.amt)return`Выходит ${money(c,t)}, а расход стоит ${money(c,r.amt)}. Проверьте суммы.`;r.pays=s.o;r.payer=Object.keys(s.o)[0]},
    bill(c,r,x,me){const s=sums(c,me,x.text),rest=L.restOf(r);let o=s.o;if(!o){if(s.err)return s.err;if(!/(вс[её]|полност|остат|осталь)/i.test(x.text)&&!s.names.length)return'Напишите, кто и сколько оплатил. Например: Марк 5000.';const l=s.names.length?s.names:[me],b=Math.floor(rest/l.length);o={};l.forEach((i,q)=>o[i]=b+(q<rest-b*l.length?1:0))}
      const t=Object.values(o).reduce((a,b)=>a+b,0);if(t>rest)return`Осталось оплатить ${money(c,rest)}, а выходит ${money(c,t)}. Проверьте сумму.`;r.pays={...L.payOf(r)};for(const i in o)r.pays[i]=(r.pays[i]||0)+o[i]}};
  async function answered(c,m,p,pid){ // ответ на вопрос бота
    const done=()=>{db.delMsg(c.id,pid);return del(c,pid)};
    if(p.what==='people'&&!m.voice){if(await addReply(c,m,(m.text||m.caption||'').slice(0,2000)))await done();return}
    const pic=p.what==='new'&&picOf(m),x=pic?await readPic(c,m,pic,(m.caption||'').trim(),m.from):await getText(c,m);if(!x)return;
    if(p.what==='dtitle'){const e=p.d.recs[p.d.chk?.i||0],t=x.text.replace(/\s+/g,' ').replace(/[.!\s]+$/,'').slice(0,60);if(!t||!e)return say(c,m,'Напишите название словами.');e.title=cap(t);await done();return offer(c,m,p.d,draftView(c,p.d))}
    if(p.what==='tagname'){const r=tagged(c,p.tag,x.text.split(/\s+/)[0]);if(r.bad)return say(c,m,esc(r.bad));db.save(c);await done();return say(c,m,`В списке: ${nm(c,r.id)}.`)}
    if(p.what==='new'||p.what==='project'||p.what==='text'){if(await process(c,m.from,x,m,{project:p.what==='project'||p.project,into:p.card}))await done();return}
    if(p.what==='name'){const n=cap(x.text.split(/\s+/)[0]);if(p.uid!==m.from.id)return;const old=c.mem.find(q=>q.tg===m.from.id);if(!nameOk(n))return say(c,m,'Имя одним словом, только буквы, от 2 до 20.');
      const twin=live(c).find(q=>q!==old&&!q.tg&&L.norm(q.name)===L.norm(n));if(twin&&old)merge(c,old,twin,m.from);else if(free(c,n,old?.id)!==n)return say(c,m,`Похожее имя уже есть. Напишите иначе, например ${esc(n)}К.`);else if(old)old.name=n;else c.mem.push({id:nid(c,'m'),name:n,tg:m.from.id});
      db.save(c);await done();return say(c,m,`Записал: ${esc(n)}.`)}
    if(p.what==='people'||p.what==='pradd'){const P=p.prj&&prj(c,p.prj),{ok,bad}=addPeople(c,x.text,!!P);if(P)for(const i of ok)if(!P.parts.includes(i))P.parts.push(i);db.save(c);
      if(!ok.length)return say(c,m,bad.map(esc).join('\n')||'Напишите имена через запятую.');await done();
      const note=`Добавлены: ${list(c,ok)}.${bad.length?'\n'+bad.map(esc).join('\n'):''}`,t=P?note+`\nВ «${esc(P.name)}» участвуют: ${list(c,P.parts)}. Уже записанные расходы не изменились.`:note;return say(c,m,t,{reply_markup:{inline_keyboard:[[P?B('Все проекты','prlist'):B('Кто участвует','mem')]]}})}
    const me=ensure(c,m.from);if(!me)return whoami(c,m.from,null,m);db.save(c);
    if(p.what==='damt'){const d=db.msg(c.id,p.card),n=L.nums(L.digits(x.text))[0];if(!d||d.done)return done();if(!n)return say(c,m,'Не нашёл суммы. Напишите число, например 2300.');d.recs[p.i].amt=n.v;split(d);db.setMsg(c.id,p.card,d);await done();return edit(c,p.card,draftView(c,d))}
    if(p.what==='other'){const s=sums(c,me,x.text),t=L.digits(x.text),l=t.split(/[\s,;:.()→-]+/).map(w=>L.who(w,me,live(c))).filter(Boolean),n=L.nums(t)[0];const a=l[0],b=l.find(i=>i!==a);
      let from=a,to=b;const one=owes(c,p.prj);if(!l.length&&n){const d=p.from?p:one.length===1?one[0]:null;if(d){from=d.from;to=d.to}}if(l.length&&!b&&a!==me){from=me;to=a}if(s.err&&!n||!n||!from||!to)return say(c,m,s.err||'Не понял. Напишите, кто, кому и сколько перевёл, например: Марк Глебу 500.');
      const r={id:nid(c,'r'),kind:'pay',from,to,amt:n.v,ts:Date.now(),by:me,ok:uname(c,m.from),prj:p.prj||null};c.recs.push(r);db.save(c);await done();if(c.dm){await post(raw(c),r,topic(c,m));const w=debtsView(c,p.prj,'Перевод записан.');return say(c,m,w.text,{reply_markup:{inline_keyboard:w.kb}})}return post(c,r,thread(m))}
    const r=rec(c,p.rec);if(!r||r.del){await done();return say(c,m,'Этой записи уже нет.')}
    const e=DONE[p.what](c,r,x,me);if(e)return say(c,m,e+' Ответьте на то же сообщение.');
    r.ed=uname(c,m.from);db.save(c);await done();const v=recView(c,r,'<b>Изменено</b>');const g0=r.sig;await changed(raw(c),r,topic(c,m));
    if(!c.dm)return r.sig===g0?say(c,m,'Записал.'):undefined; // правку долгов и так видно строкой в чате
    return say(c,m,v.text,{reply_markup:{inline_keyboard:v.kb}})}
  function merge(c,a,b,u){ // a и b один человек: записи a переходят к b
    const I=i=>i===a.id?b.id:i,K=o=>{const z={};for(const k in o)z[I(k)]=(z[I(k)]||0)+o[k];return z};
    for(const r of c.recs){if(r.kind==='pay'){r.from=I(r.from);r.to=I(r.to);if(r.from===r.to)r.del=true;continue}
      r.payer=I(r.payer);r.parts=[...new Set(r.parts.map(I))];if(r.pays)r.pays=K(r.pays);if(r.custom)r.custom=K(r.custom);if(r.plan)r.plan=[...new Set(r.plan.map(I))]}
    for(const p of c.prj)p.parts=[...new Set(p.parts.map(I))];c.mem=c.mem.filter(m=>m!==a);if(u)link(c,b,u);else{if(a.tg)b.tg=a.tg;if(a.un)b.un=a.un}}

  // ---- сумма кнопками: в чат ничего писать не нужно, набор видит только тот, кто нажимает
  let padN=Date.now()%1e6;const pads=new Map(),padVal=s=>Math.round(parseFloat((s||'0').replace(',','.'))*100)||0;
  const debtOf=(c,p)=>owes(c,p.p).find(q=>q.from===p.a&&q.to===p.b)?.amt||0;
  function padView(c,p){const v=padVal(p.s),r=p.r&&rec(c,p.r),k=d=>`kd:${p.n}:${d}`;let t='',all=0;
    if(p.op==='o'){const d=debtOf(c,p);t=`<b>Перевод: ${nm(c,p.a)} → ${nm(c,p.b)}</b>${d?`\nДолг: ${money(c,d)}`:''}`;if(d&&v)t+=v<=d?`\nОстанется: ${money(c,d-v)}`:`\nЭто больше долга на ${money(c,v-d)}`}
    if(p.op==='a')t=`<b>${esc(r?.title||'Перевод')}</b>\nСейчас: ${r?.amt?money(c,r.amt):'сумма не названа'}`;
    if(p.op==='d')t=`<b>Сколько стоит «${esc(p.title)}»?</b>`;
    if(p.op==='b'){all=r?L.restOf(r):0;t=`<b>${esc(r?.title||'')}: платит ${nm(c,p.a)}</b>\nОсталось оплатить: ${money(c,all)}`}
    return{text:`${t}\n\nСумма: <b>${p.s?esc(p.s.replace(/\B(?=(\d{3})+(?!\d))(?<!,\d*)/g,'\u00a0'))+'\u00a0'+c.cur:'наберите кнопками'}</b>`,
      kb:[...[[1,2,3],[4,5,6],[7,8,9]].map(l=>l.map(x=>B(String(x),k(x)))),[B(',',k('c')),B('0',k(0)),B('⌫',k('x'))],...(v?[[B('Записать '+money(c,v),k('ok'))]]:all?[[B('Вся сумма: '+money(c,all),k('all'))]]:[]),...(p.op==='o'?[[B('К списку долгов','debts:'+(p.p||0))]]:[])]}}
  const pickOther=(c,p)=>{const l=owes(c,p).slice(0,12);return{text:'<b>Какой это перевод?</b>\nВыберите, потом наберёте сумму кнопками.',kb:[...l.map(q=>[B(`${c.mem.find(m=>m.id===q.from)?.name} → ${c.mem.find(m=>m.id===q.to)?.name}, долг ${money(c,q.amt)}`,`ko:${q.from}:${q.to}:${p||0}`)]),[B('Другие люди',`kf:${p||0}`)],[B('Назад','debts:'+(p||0))]]}};

  // ---- события
  const VIEWS={dolgi:c=>debtsView(c,null),istoriya:c=>histView(c,0),proekt:c=>prjView(c),uchastniki:c=>people(c),tablo:c=>({text:boardText(c),kb:[[B('Перевод сделан','debts:0'),B('История','h:0:0')]]})};
  const HELLO=`Привет! Я считаю общие расходы и показываю, кто кому должен.\n\nПереписку я не читаю. Расход: смахните любое моё сообщение влево и ответьте на него${hear?', текстом или голосом':''}. Или после команды, одной строкой:\n<code>/rashod мясо 2300 на всех</code>${look?'\nЕсть чек? Ответьте мне его фотографией.':''}\n\n/tablo — расходы и долги одним сообщением, обновляется само\n/dolgi — отметить перевод\n/istoriya — все записи, здесь же можно изменить\n/proekt — выбрать или создать проект\n/uchastniki — кто участвует, добавить людей\n\nВ чат приходят только новые расходы, переводы и правки. Остальное видит тот, кто спросил.`;
  const helloKb=c=>({inline_keyboard:[[B('Записать расход','rnew')],[fromBtn(c)],[B('Добавить людей','memadd')],[B('Я участвую','join')]]});
  const SPENT=/(^|[^\p{L}])(за|о|про)?(платил|купил|взял|потратил|перев[её]л|скинул|вернул|отдал|долж(ен|на|ны)(?!\p{L}))/iu;
  const isGroup=ch=>ch.type==='group'||ch.type==='supergroup',okChat=id=>!allowed||allowed.includes(id);
  async function message(m){
    const ch=m.chat;if(m.pinned_message&&isGroup(ch)&&okChat(ch.id)){const c=db.chat(ch.id);if(c.board&&!c.board.pin&&c.board.id===m.pinned_message.message_id){c.board.pin=true;db.save(c)}return}
    if(!m.from||m.from.is_bot)return;
    if(!isGroup(ch))return ch.type==='private'?dm(m):undefined;
    if(m.migrate_to_chat_id){db.move(ch.id,m.migrate_to_chat_id);return}
    if(!okChat(ch.id)){if(/^\//.test(m.text||''))log(`чат ${ch.id} «${ch.title}» не в списке ALLOWED_CHATS`);return}
    const c=db.chat(ch.id,ch.title);seen(c,m.from);
    if(m.left_chat_member){const q=c.mem.find(q=>q.tg===m.left_chat_member.id);if(q){q.gone=true;db.save(c)}return}
    const N=named(c,m),cm=N.text.match(/^\/([a-z_]+)(?:@(\w+))?\s*([\s\S]*)$/i);
    if(cm){if(cm[2]&&cm[2].toLowerCase()!==username.toLowerCase())return;const arg=cm[3].trim(),q=cm[1].toLowerCase(),rp=m.reply_to_message;
      const show=()=>private_(c,q,m,m.from);
      if(arg&&N.un.length&&(q==='rashod'||q==='proekt'))return unknown(c,m,N.un);
      if(q==='rashod'||q==='proekt'){const project=q==='proekt',own=picOf(m),pic=!project&&(own||(look||!arg&&!rp?.caption)&&!rp?.from?.is_bot&&picOf(rp));
        if(pic){const x=await readPic(c,m,pic,arg,own?m.from:rp.from);if(x)await process(c,m.from,x,m);return}
        if(arg)return process(c,m.from,{text:arg.slice(0,2000)},m,{project});
        if(!project&&rp&&!rp.from?.is_bot&&(rp.text||rp.caption||rp.voice)){const x=await getText(c,{...rp,is_topic_message:m.is_topic_message});if(x)await process(c,rp.from,x,m);return}
        if(project)return show();
        if(!m.ephemeral_message_id)stat.plain++;return askHere(c,m,m.from)}
      if(q==='tablo'){if(!live2(c).length)return say(c,m,'Записей пока нет. Табло появится после первого расхода.');return place(c,thread(m).message_thread_id,true)}
      if(q==='dolgi'||q==='istoriya')return show();if(q==='uchastniki')return arg?addReply(c,m,(m.text||'').replace(/^\/\S+\s*/,'').slice(0,2000)):show();
      if(q==='start'||q==='help')return send(c,HELLO,{...thread(m),reply_markup:helloKb(c)});
      return}
    const p=m.reply_to_message&&db.msg(c.id,m.reply_to_message.message_id);if(p?.kind==='ask')return answered(c,m,p,m.reply_to_message.message_id);
    // Ответ на любое другое сообщение бота, например на табло: новый расход. На «спасибо» и вопросы молчим
    const rb=m.reply_to_message?.from;if(!rb?.is_bot||!sameUn(rb.username,username))return;
    const pic=picOf(m),t=m.text||(pic?'':m.caption)||'';if(!pic&&!m.voice&&!(t&&!/\?\s*$/.test(t)&&(L.nums(L.digits(t)).length||SPENT.test(t))))return;
    const x=pic?await readPic(c,m,pic,(m.caption||'').trim(),m.from):await getText(c,m);if(x)await process(c,m.from,x,m)}
  async function button(q){const m=q.message,u=q.from;let told=false;const tell=(text,alert)=>{told=true;return tg.call('answerCallbackQuery',{callback_query_id:q.id,...(text&&{text}),...(alert&&{show_alert:true})}).catch(()=>{})};
    try{
      if(m?.chat.type==='private'&&/^ct:/.test(q.data||''))return await dmButton(q);
      const pm=m?.chat.type==='private';if(!m||!pm&&(!isGroup(m.chat)||!okChat(m.chat.id)))return;let c;
      if(pm){const D=q.data||'',at=db.msg(m.chat.id,-m.message_id),st=db.msg(u.id,0);if(st?.ask)db.setMsg(u.id,0,{...st,ask:0}); // нажал кнопку: прежний вопрос больше не ждёт
        if(D==='dgrp'){const v=pickGroup(u.id);return await edit({id:u.id},m.message_id,v)}
        if(/^dg:/.test(D)){const g=+D.slice(3);if(!groups(u.id).includes(g))return await tell('Этой группы больше нет');db.setMsg(u.id,0,{kind:'dm',chat:g});const w=via(db.chat(g),u.id),d=db.msg(u.id,m.message_id);
          if(d?.kind==='draft'&&!d.done){db.setMsg(u.id,-m.message_id,{kind:'at',chat:g});return await process(w,u,{text:d.text,heard:d.heard,chk:d.chk&&{...d.chk,by:undefined}},{...m,from:u},{project:d.project,into:m.message_id})}
          return await edit({id:u.id},m.message_id,{text:`Группа: ${esc(w.title)}. Пишите или диктуйте расходы сюда.`})}
        if(!at||!okChat(at.chat)||goneFrom(db.chat(at.chat),u.id))return await tell('Кнопка устарела. Отправьте команду ещё раз.');c=via(db.chat(at.chat),u.id,at.th)}
      else c=db.chat(m.chat.id,m.chat.title);
      const mid=m.message_id,[a,x,y,z,w]=(q.data||'').split(':'),eid=m.ephemeral_message_id,tmp=isTmp(c,m),mine=!!eid||tmp,priv=mine||!!c.dm,K=eid?`e${eid}:${u.id}`:mid,o={user:u,msg:m,q},mq={...m,q,from:u};seen(c,u);const who=uname(c,u);
      const put=async v=>{if(!mine)return edit(c,mid,v);const z={...v,kb:hideable(v)};if(!eid){fade(c,mid);return edit(c,mid,z)}
        try{return await tg.call('editEphemeralMessageText',{chat_id:c.id,receiver_user_id:u.id,ephemeral_message_id:eid,text:z.text,parse_mode:'HTML',link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:z.kb}})}catch(e){log('личный ответ:',e.message);return whisper(c,v,m,u,q)}};
      const view=v=>c.dm&&y==='new'?send(c,v.text,{reply_markup:{inline_keyboard:v.kb}}):priv?put(v):whisper(c,v,m,u,q),G=raw(c),tp=topic(c,m),tellAll=(text,kb=[])=>send(G,text,{...tp,reply_markup:{inline_keyboard:kb}});
      const close=()=>eid?tg.call('deleteEphemeralMessage',{chat_id:c.id,receiver_user_id:u.id,ephemeral_message_id:eid}).catch(()=>{}):del(c,mid);
      if(a==='show'){if(!Object.hasOwn(VIEWS,x))return;await whisper(c,await VIEWS[x](c),m,u,q);if(tmp&&db.msg(c.id,mid)?.uid===u.id){db.delMsg(c.id,mid);await del(c,mid)}return}
      if(a==='hide'){if(eid)return tg.call('deleteEphemeralMessage',{chat_id:c.id,receiver_user_id:u.id,ephemeral_message_id:eid}).catch(()=>{});db.delMsg(c.id,mid);return del(c,mid)}
      if(a==='tag'){const d=db.msg(c.id,K);if(d?.kind!=='tag')return tell('Уже выбрано');const t=d.q[0],k=x!=='0'&&c.mem.find(m=>m.id===x);
        if(x!=='0'&&(!k||k.tg||k.un))return tell('Это имя уже занято',true);d.q.shift();
        if(k){tagged(c,t,k.name);if(t.user)rename(c,k,phoneName(t.user))}else if(t.user){const r=byTag(c,t);if(!r)tagged(c,t,free(c,cap(cleanName(t.user))))}db.save(c);const z=byTag(c,t);
        if(!k&&!t.user)await askName(c,t,o);else await tell(z?`${z.name}: запомнил`:undefined);
        const v=tagStep(c,d.q);if(d.q.length)db.setMsg(c.id,K,d);else db.delMsg(c.id,K);return v?put(v):close()}
      if(a==='join'){const i=ensure(c,u);db.save(c);if(!i)return whoami(c,u,null,m,q);await tell(`Вы в списке: ${c.mem.find(m=>m.id===i).name}`);return priv&&put(await people(c))}
      if(a==='iam'){const s=db.msg(c.id,K)||(mine?{uid:u.id}:null);if(!s)return tell('Уже выбрано');if(s.uid!==u.id)return tell('Этот вопрос не вам',true);
        if(!c.mem.some(m=>m.tg===u.id)){if(x==='0')join(c,u);else{const k=c.mem.find(m=>m.id===x);if(!k||k.tg||k.un)return tell('Это имя уже занято',true);link(c,k,u)}db.save(c)}
        await tell(`Запомнил, вы ${uname(c,u)}`);if(mine&&!s.then)return put(await people(c));db.delMsg(c.id,K);await close();if(s.then)await process(c,u,{text:s.then.text,heard:s.then.heard,chk:s.then.chk},c.dm?{...m,from:u}:mq,{project:s.then.project,into:s.then.into});return}
      if(a==='rnew')return askHere(c,mq,u);
      if(a==='chk'){const d=db.msg(c.id,mid);if(!d?.d)return tell('Эта карточка уже закрыта');if(d.uid!==u.id)return tell('Эта карточка не ваша',true);const s=await whisper(c,draftView(c,d.d),m,u,q);if(s?.ephemeral_message_id)db.setMsg(c.id,keyOf(s,u),d.d);else if(s?.message_id)db.setMsg(u.id,s.message_id,d.d);else return;db.delMsg(c.id,mid);return del(c,mid)}
      if(a==='memadd')return view({text:'<b>Добавить людей</b>\n\n<b>Из контактов:</b> имена будут как у вас в телефоне.\n\n<b>Через @:</b> отправьте в группе одной строкой\n<code>/uchastniki @ник Петя, @ник Марк</code>\n\n<b>Кого нет в Telegram:</b>\n<code>/uchastniki Паша</code>',kb:[[fromBtn(c)],[B('Кто участвует','mem')]]});
      if(a==='myname')return prompt(c,'как вас записать? Одно слово, так вас будут называть в расходах.',{what:'name',uid:u.id},{...o,hint:'Имя'});
      if(a==='memrm'){if(x){const k=c.mem.find(m=>m.id===x);if(!k||k.gone)return put(await people(c));const v=owes(c,null).find(q=>q.from===x||q.to===x);if(v)return tell(`Сначала закройте расчёт: ${c.mem.find(m=>m.id===v.from)?.name} → ${c.mem.find(m=>m.id===v.to)?.name}, ${money(c,v.amt)}`,true);k.gone=true;for(const p of c.prj)p.parts=p.parts.filter(i=>i!==x);db.save(c);return view(await people(c,`Из списка убрали: ${esc(k.name)}. Прошлые записи остались.`))}
        return view({text:'<b>Кого убрать из списка?</b>\nПрошлые записи останутся.',kb:[...grid(live(c).map(m=>B(m.name,'memrm:'+m.id)),3),[B('Назад','mem')]]})}
      if(a==='mem')return view(await people(c));
      if(a==='debts')return view(debtsView(c,y==='new'?null:x));
      if(a==='pay'){const p=prj(c,w)?w:null,amt=+z;if(!owes(c,p).some(q=>q.from===x&&q.to===y&&q.amt===amt)){await tell('Долги уже изменились, показываю свежие');return view(debtsView(c,p))}
        const r={id:nid(c,'r'),kind:'pay',from:x,to:y,amt,ts:Date.now(),by:c.mem.find(m=>m.tg===u.id)?.id||null,ok:who,prj:p};c.recs.push(r);db.save(c);await tell('Перевод записан');
        await view(debtsView(c,p));return post(G,r,tp)}
      if(a==='undo'){const r=rec(c,x);if(!r)return tell('Этой записи уже нет');if(r.del)return put(card(c,r));r.del=true;r.ed=who;if(!priv&&!r.card)r.card=mid;db.save(c);if(priv)await put(recView(c,r,'<b>Перевод отменён</b>'));return changed(G,r,tp)}
      // Клавиатура с суммой открывается лично; если Telegram не смог, спрашиваем текстом
      const openPad=async(st,ask)=>{const p={...st,s:'',n:(++padN).toString(36)};pads.set(c.id+':'+u.id,p);const v=padView(c,p);if(mine||c.dm&&!st.mid)return put(v);if(c.dm)return send(c,v.text,{reply_markup:{inline_keyboard:v.kb}});try{return await quiet(c,v,m,u,q)}catch{return ask()}};
      const other=(from,to,p)=>openPad({op:'o',a:from,b:to,p},()=>prompt(c,`сколько перевели: ${nm(c,from)} → ${nm(c,to)}?`,{what:'other',prj:p,from,to},{...o,hint:'500'}));
      if(a==='other'){const p=prj(c,x)?x:null,l=owes(c,p);return l.length===1?other(l[0].from,l[0].to,p):view(pickOther(c,p))}
      if(a==='ko')return other(x,y,prj(c,z)?z:null);
      if(a==='kf')return view({text:y?`<b>${nm(c,y)} → кому?</b>`:'<b>Кто перевёл?</b>',kb:[...grid(live(c).filter(k=>k.id!==y).map(k=>B(k.name,y?`ko:${y}:${k.id}:${x}`:`kf:${x}:${k.id}`)),3),[B('Назад','other:'+x)]]});
      if(a==='kb'){const r=rec(c,x);return r&&!r.del&&L.restOf(r)>0?openPad({op:'b',r:x,a:y},()=>prompt(c,`сколько оплатил(а) ${nm(c,y)}?`,{what:'bill',rec:x},{...o,hint:nm(c,y)+' 5000'})):tell('Уже всё оплачено')}
      if(a==='kd'){const key=c.id+':'+u.id,p=pads.get(key);if(!p||p.n!==x)return tell('Набор устарел, откройте его ещё раз');
        if(/^\d$/.test(y)){const[h,f]=p.s.split(',');if(f===undefined?h.length<8:f.length<2)p.s=(p.s==='0'?'':p.s)+y}else if(y==='c'){if(!p.s.includes(','))p.s=(p.s||'0')+','}else if(y==='x')p.s=p.s.slice(0,-1);
        if(y!=='ok'&&y!=='all'){if(p.busy)return;p.busy=true;try{let was;do{was=p.s;await put(padView(c,p))}while(p.s!==was&&pads.get(key)===p)}finally{p.busy=false}return}
        const r=p.r&&rec(c,p.r),v=y==='all'?(r?L.restOf(r):0):padVal(p.s);if(!v)return tell('Сначала наберите сумму');
        if(p.op==='o'){pads.delete(key);const z={id:nid(c,'r'),kind:'pay',from:p.a,to:p.b,amt:v,ts:Date.now(),by:c.mem.find(k=>k.tg===u.id)?.id||null,ok:who,prj:p.p||null};c.recs.push(z);db.save(c);await tell('Перевод записан');await put(debtsView(c,p.p));return post(G,z,tp)}
        if(p.op==='d'){const d=db.msg(c.id,p.mid);pads.delete(key);if(d?.kind==='draft'&&!d.done&&d.recs[p.i]){d.recs[p.i].amt=v;split(d);delete d.menu;db.setMsg(c.id,p.mid,d);if(p.mid===K)return put(draftView(c,d));await edit(c,p.mid,draftView(c,d))}return close()}
        if(!r||r.del){pads.delete(key);await tell('Этой записи уже нет');return close()}
        if(p.op==='a'){const e=DONE.amt(c,r,{v});if(e)return tell(e.replace(/\u00a0/g,' '),true)}
        else{const rest=L.restOf(r);if(v>rest)return tell(`Осталось оплатить ${money(c,rest)}`,true);r.pays={...L.payOf(r)};r.pays[p.a]=(r.pays[p.a]||0)+v}
        pads.delete(key);r.ed=who;db.save(c);if(p.mid)await edit(c,p.mid,recView(c,r,'<b>Сумма изменена</b>')),await close();else await put(p.op==='a'?recView(c,r,'<b>Сумма изменена</b>'):debtsView(c,null));return changed(G,r,tp)}
      if(a==='h')return view(histView(c,+x,y==='1'));
      if(a==='prlist')return view(prjView(c));
      if(a==='prnew')return prompt(c,!c.dm?'напишите название проекта ответом на это сообщение. Можно сразу с людьми: «Баня: Глеб, Петя».':'напишите название проекта или надиктуйте всё сразу: кто участвует, что сколько стоит и кто уже оплатил. Например: «Теннис в субботу. Участвуют я, Петя и новый участник Паша. Корт стоит 4000, Паша оплатил».',{what:'project'},{...o,hint:c.dm?'Название или весь проект':'Баня: Глеб, Петя'});
      if(a==='pr'){c.active=prj(c,x)?x:null;db.save(c);return view(prjView(c))}
      if(a==='pradd'){const P=prj(c,x);return P&&prompt(c,`кого добавить в «${esc(P.name)}»? Можно и тех, кого нет в чате. Напишите имена через запятую.`,{what:'pradd',prj:x},{...o,hint:'Паша, Олег'})}
      if(a==='prend'){const P=prj(c,x);if(P){P.closed=true;if(c.active===x)c.active=null;db.save(c)}return view(prjView(c,P&&`Проект «${esc(P.name)}» закрыт. Записи и долги сохранились.`))}
      if(a[0]==='d'&&a!=='del'){const d=db.msg(c.id,K);if(!d||d.kind!=='draft'||d.done)return tell('Эта карточка уже закрыта');const keep=()=>{db.setMsg(c.id,K,d);return put(draftView(c,d))};
        if(a==='dno'){db.delMsg(c.id,K);if(!c.dm)return close();return put({text:`Не добавлено: ${d.recs.map(r=>r.kind==='pay'?'перевод':esc(r.title)).join(', ')||esc(d.mk?.name||'')}`})}
        if(a==='dyes'){delete d.menu;draftView(c,d);if(d.recs.some(r=>!r.amt||r.un||L.restOf(r)<0||r.kind==='exp'&&!r.parts.length))return keep();const s=commit(c,d,who),one=s.recs.length===1&&!d.mk;db.setMsg(c.id,K,{kind:'draft',done:true});await tell('Записано');
          const v=one?card(c,s.recs[0]):{text:`${d.mk?`<b>Проект «${esc(s.p.name)}» создан.</b> Участвуют: ${list(c,s.p.parts)}.\n`:''}${s.recs.map(r=>short({...raw(c),prj:[]},{...r,ok:''})).join('\n')}\nЗаписано от: ${esc(who)}.`,kb:[...s.recs.slice(0,8).map(r=>[B('Изменить: '+r.title,'e:'+r.id)])]};
          if(!priv){if(one){s.recs[0].card=mid;db.save(c)}await put(v);return place(G,tp.message_thread_id)}
          if(c.dm)await put(one?recView(c,s.recs[0],'<b>Записано</b>'):{...v,text:'<b>Записано</b>\n\n'+v.text});else await close();
          if(one)return post(G,s.recs[0],tp);await tellAll(v.text,v.kb);return place(G,tp.message_thread_id)}
        if(a==='dtext')return prompt(c,`пришлите исправленный текст целиком или надиктуйте заново. Сейчас, нажмите, чтобы скопировать:\n<code>${esc(d.text)}</code>`,{what:'text',project:d.project,...(c.dm&&{card:mid})},{...o,hint:'Исправленный текст'}).then(()=>c.dm?0:(db.delMsg(c.id,K),close()));
        if(a==='dtitle')return prompt(c,'напишите новое название расхода.',{what:'dtitle',d},{...o,hint:'Название'}).then(()=>{db.delMsg(c.id,K);return close()});
        if(a==='damt')return d.recs[+x]&&openPad({op:'d',mid:K,i:+x,title:d.recs[+x].title},()=>prompt(c,`сколько стоит «${esc(d.recs[+x].title)}»?`,{what:'damt',card:mid,i:+x},{...o,hint:'2300'}));
        if(a==='dwho'){const r=d.recs[+x];if(r?.un){r.pays={...(r.pays||(r.payer?{[r.payer]:r.amt}:{}))};r.pays[y]=(r.pays[y]||0)+r.un;r.payer=r.payer||y;delete r.un}return keep()}
        if(a==='dpick'){d.pick=true;return keep()}if(a==='dprj'){d.prj=prj(c,x)?x:null;d.pick=false;delete d.menu;return keep()}
        if(a==='dm'){if(x==='0')delete d.menu;else d.menu=x;return keep()}
        const e0=d.recs[0],okId=[...live(c),...d.people].some(k=>k.id===x);
        if(a==='dpay'&&okId){e0.payer=x;delete e0.pays;delete e0.plan;delete e0.un;delete d.menu;return keep()}
        if(a==='dfor'&&okId){const l=e0.parts.includes(x)?e0.parts.filter(i=>i!==x):[...e0.parts,x];if(!l.length)return tell('Должен остаться хотя бы один человек',true);e0.parts=l;e0.all=false;delete e0.custom;delete d.eat;delete d.base;return keep()}
        const it=d.chk?.items;
        if(a==='dl'&&it){d.menu='eat';d.page=Math.max(0,+x||0);return keep()}
        if(/^d[iea]$/.test(a)&&it?.[+x]){const R=d.recs[d.chk.i];d.cur=+x;d.menu='dish';if(a==='di')return keep();
          if(!d.eat){d.eat={};d.base=R.parts;d.all0=!!R.all}
          if(a==='da')delete d.eat[+x];else{if(![...live(c),...d.people].some(k=>k.id===y))return;const l=d.eat[+x]||[],n=l.includes(y)?l.filter(i=>i!==y):[...l,y];if(n.length)d.eat[+x]=n;else delete d.eat[+x]}
          split(d);return keep()}
        if(a==='djoin'){const i=ensure(c,u);db.save(c);if(!i)return whoami(c,u,null,m,q);return keep()}
        return}
      const r=rec(c,x);if(!r)return tell('Этой записи уже нет');const mark=now=>{r.ed=who;db.save(c);if(priv&&!now)noteLater(G,r,tp)},both=async t=>{await put(priv?recView(c,r,t):card(c,r));if(priv)await changed(G,r,tp)};
      if(a==='back'){if(!r.del)return put(recView(c,r));r.del=false;mark(true);return both('<b>Запись возвращена</b>')}
      if(r.del)return put(recView(c,r,'<b>Запись удалена</b>'));
      if(a==='v')return put(recView(c,r));if(a==='del'){r.del=true;mark(true);return both('<b>Запись удалена</b>')}
      if(a==='bill')return L.restOf(r)>0?view({text:`<b>${esc(r.title)}: кто оплатил?</b>\nОсталось ${money(c,L.restOf(r))}`,kb:[...grid(live(c).map(k=>B(k.name,`kb:${x}:${k.id}`)),3),[B('Назад','debts:0')]]}):tell('Уже всё оплачено');
      if(a==='e'){const Q={amt:['напишите новую сумму.','2300'],title:['напишите новое название.','Название'],pays:['кто сколько внёс? Например: «Глеб 7000, Петя 5000» или «Глеб и Петя по 7000». Это заменит прежнюю оплату.','Глеб 7000, Петя 5000'],cust:[`сколько приходится на каждого? Всего ${money(c,r.amt)}. Например: Глеб 1200, Петя 800.`,'Глеб 1200, Петя 800']}[y];
        if(y==='amt')return openPad({op:'a',r:x,...(!mine&&{mid})},()=>prompt(c,Q[0],{what:y,rec:x},{...o,hint:Q[1]}));
        return Q?prompt(c,Q[0],{what:y,rec:x},{...o,hint:Q[1]}):view(editView(c,r,y))}
      if(r.kind!=='exp')return;
      if(a==='p'){if(!c.mem.some(m=>m.id===y))return;r.payer=y;delete r.pays;delete r.plan;mark();return put(editView(c,r))}
      if(a==='t'){const l=r.parts.includes(y)?r.parts.filter(i=>i!==y):[...r.parts,y];if(!l.length)return tell('Должен остаться хотя бы один человек',true);if(!c.mem.some(m=>m.id===y))return;r.parts=l;r.all=false;delete r.custom;mark();return put(editView(c,r,'for'))}
      if(a==='j'){r.prj=prj(c,y)?y:null;mark();return put(editView(c,r))}
    }finally{if(!told)await tell()}}
  async function member(e){const s=e.new_chat_member.status,was=e.old_chat_member.status;
    if(isGroup(e.chat)&&/^(left|kicked)$/.test(was)&&/^(member|administrator|restricted)$/.test(s)){
      if(!okChat(e.chat.id)){log(`бота добавили в чат ${e.chat.id} «${e.chat.title}», его нет в ALLOWED_CHATS`);return}
      const c=db.chat(e.chat.id,e.chat.title);db.save(c);await send(c,HELLO+'\n\nДля начала добавьте людей. Из контактов: имена будут как у вас в телефоне. «Добавить людей»: отметить через @ или вписать. Или пусть каждый нажмёт «Я участвую».',{reply_markup:helloKb(c)})}}
  async function handle(u){try{if(u.message)await message(u.message);else if(u.callback_query)await button(u.callback_query);else if(u.my_chat_member)await member(u.my_chat_member)}catch(e){log('ошибка:',e.stack||e)}}
  return{handle,COMMANDS}};
module.exports.COMMANDS=COMMANDS;
