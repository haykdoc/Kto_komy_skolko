'use strict';
const fs=require('node:fs'),path=require('node:path'),E=process.env;
const need=k=>{if(!E[k]){console.error(`Не задано ${k}. Заполните файл .env по образцу .env.example`);process.exit(1)}return E[k]};
const {COMMANDS}=require('./bot'),tg=require('./telegram')(need('TELEGRAM_TOKEN'),E.TELEGRAM_API||undefined);
const file=E.DB_FILE||'data/bot.db';fs.mkdirSync(path.dirname(file),{recursive:true});
const db=require('./store')(file),yk=E.YANDEX_API_KEY,fd=E.YANDEX_FOLDER_ID;
const ask=E.LLM_KEY?require('./llm')({key:E.LLM_KEY,model:need('LLM_MODEL'),base:need('LLM_URL'),auth:'Bearer'}):yk&&fd?require('./llm')({key:yk,project:fd,model:`gpt://${fd}/${E.YANDEX_MODEL||'aliceai-llm-flash'}`}):null;
const eye=E.LLM_KEY?E.VISION_MODEL&&{key:E.LLM_KEY,model:E.VISION_MODEL,base:E.LLM_URL,auth:'Bearer'}:yk&&fd&&{key:yk,project:fd,model:`gpt://${fd}/${E.YANDEX_VISION_MODEL||'qwen3.6-35b-a3b'}`};
const look=eye?require('./receipt')(require('./llm')({...eye,tokens:12000,wait:120000})):null;
const hear=yk?require('./voice')({key:yk}):null;
let version='';try{version=fs.readFileSync(path.join(__dirname,'../VERSION'),'utf8').trim().slice(0,7)}catch{}
const log=(...a)=>console.log(new Date().toISOString(),...a);
(async()=>{
  let me;for(;;){try{me=await tg.call('getMe');break}catch(e){if(e.code===401||e.code===404){console.error('Telegram не принял токен. Проверьте TELEGRAM_TOKEN.');process.exit(1)}log('нет связи с Telegram, пробую снова:',e.message);await tg.sleep(5000)}}
  const bot=require('./bot')({tg,db,ask,hear,look,username:me.username,version,tz:E.TZ_NAME||'Europe/Moscow',limit:+E.DAILY_LIMIT||100,monthLimit:+E.MONTH_LIMIT||500,allowed:E.ALLOWED_CHATS?E.ALLOWED_CHATS.split(',').map(Number):null,log});
  await tg.call('deleteWebhook');
  await tg.call('setMyCommands',{commands:COMMANDS.map(([command,description,own])=>({command,description,...(own&&{is_ephemeral:true})})),scope:{type:'all_group_chats'}});
  await tg.call('setMyCommands',{commands:[...COMMANDS.map(([command,description])=>({command,description})),{command:'gruppa',description:'Выбрать группу'},{command:'versiya',description:'Какая версия работает'}],scope:{type:'all_private_chats'}});
  log(`@${me.username} работает, версия ${version||'?'}. Разбор фраз: ${ask?'ИИ':'простые правила'}. Голосовые: ${hear?'включены':'выключены'}. Чеки: ${look?'включены':'выключены'}.`);
  db.clean();setInterval(()=>db.clean(),864e5).unref();
  let offset=0,stop=false;const end=()=>{if(stop)process.exit(0);stop=true;setTimeout(()=>{db.close();process.exit(0)},3000)};process.on('SIGTERM',end);process.on('SIGINT',end);
  while(!stop)try{
    const l=await tg.call('getUpdates',{offset,timeout:50,allowed_updates:['message','callback_query','my_chat_member']},65000);
    for(const u of l){offset=u.update_id+1;bot.handle(u)}
  }catch(e){if(stop)break;log('связь с Telegram:',e.message);await tg.sleep(e.code===409?15000:3000)}
})();
