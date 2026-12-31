'use strict';
// Проверка ключей без запуска бота: npm run check
const E=process.env;let bad=0;const say=(ok,t,c=1)=>{if(!ok)bad=Math.max(bad,c);console.log((ok?'OK      ':'ОШИБКА  ')+t)};
(async()=>{
  if(!E.TELEGRAM_TOKEN)say(false,'TELEGRAM_TOKEN не задан',2);
  else try{const m=await require('./telegram')(E.TELEGRAM_TOKEN,E.TELEGRAM_API||undefined).call('getMe',{},15000);say(true,`Telegram: @${m.username}`);say(!m.can_read_all_group_messages,m.can_read_all_group_messages?'Режим приватности выключен. Включите: @BotFather, /setprivacy, Enable':'Переписку бот не читает');say(m.can_join_groups,'Бота можно добавлять в группы')}
  catch(e){say(false,`Telegram: ${e.message}${e.code?'':'. Похоже, с этого сервера Telegram недоступен, нужен сервер за пределами России'}`,2)}
  const k=E.YANDEX_API_KEY,f=E.YANDEX_FOLDER_ID;
  if(!k||!f)console.log('—       YANDEX_API_KEY или YANDEX_FOLDER_ID не заданы: голосовые или разбор ИИ будут выключены');
  if(k&&f)try{const a=await require('./llm')({key:k,project:f,model:`gpt://${f}/${E.YANDEX_MODEL||'aliceai-llm-flash'}`})('Ответь только JSON: {"ok":true}');say(a.ok===true,'Разбор фраз (ИИ) отвечает')}catch(e){say(false,'Разбор фраз: '+e.message)}
  if(k&&f)try{const z=require('node:zlib'),part=(t,d)=>{const b=Buffer.concat([Buffer.from(t),d]),n=Buffer.alloc(4),s=Buffer.alloc(4);n.writeUInt32BE(d.length);s.writeUInt32BE(z.crc32(b));return Buffer.concat([n,b,s])},h=Buffer.alloc(13);h.writeUInt32BE(64,0);h.writeUInt32BE(64,4);h[8]=8; // белый квадрат 64×64
    const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),part('IHDR',h),part('IDAT',z.deflateSync(Buffer.concat(Array(64).fill(Buffer.concat([Buffer.alloc(1),Buffer.alloc(64,255)]))))),part('IEND',Buffer.alloc(0))]);
    const a=await require('./llm')({key:k,project:f,model:`gpt://${f}/${E.YANDEX_VISION_MODEL||'qwen3.6-35b-a3b'}`,tokens:3000,wait:60000})([{type:'text',text:'Какого цвета картинка? Ответь только JSON: {"color":"слово"}'},{type:'image_url',image_url:{url:'data:image/png;base64,'+png.toString('base64')}}]);say(!!a.color,'Чтение чеков отвечает')}catch(e){say(false,'Чтение чеков: '+e.message)}
  if(k)try{const r=await fetch('https://stt.api.cloud.yandex.net/speech/v1/stt:recognize?lang=ru-RU&format=lpcm&sampleRateHertz=8000',{method:'POST',headers:{Authorization:'Api-Key '+k},body:Buffer.alloc(16000),signal:AbortSignal.timeout(20000)});say(r.ok,r.ok?'Распознавание голоса отвечает':`Распознавание голоса: ${r.status} ${(await r.text()).slice(0,200)}`)}catch(e){say(false,'Распознавание голоса: '+e.message)}
  process.exit(bad)})();
