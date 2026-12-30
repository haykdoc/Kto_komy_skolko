'use strict';
const test=require('node:test'),A=require('node:assert/strict'),http=require('node:http'),{spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const serve=f=>new Promise(r=>{const s=http.createServer(async(q,p)=>{const b=[];for await(const x of q)b.push(x);f(q,Buffer.concat(b),(o,c=200)=>{p.statusCode=c;p.end(typeof o==='string'?o:JSON.stringify(o))})}).listen(0,'127.0.0.1',()=>r({s,url:'http://127.0.0.1:'+s.address().port}))});
test('SpeechKit: короткое и длинное',async()=>{let n=0;const {s,url}=await serve((q,b,ok)=>{A.equal(q.headers.authorization,'Api-Key K');
    if(q.url.startsWith('/speech'))return ok({result:'короткое '+b.length});if(q.url.endsWith('Async')){const j=JSON.parse(b);A.equal(Buffer.from(j.content,'base64').length,50);return ok({id:'op',done:false})}
    if(q.url==='/operations/op')return ok({done:++n>1});ok('{"result":{"final":{"alternatives":[{"text":"две"}]}}}\n{"result":{"finalRefinement":{"normalizedText":{"alternatives":[{"text":"Корт 2000."}]}}}}\n{"result":{"finalRefinement":{"normalizedText":{"alternatives":[{"text":"Да."}]}}}}')});
  const v=require('../src/voice')({key:'K',base:url,ops:url,pause:5});A.equal(await v(Buffer.alloc(40),5),'короткое 40');A.equal(await v(Buffer.alloc(50),45),'Корт 2000. Да.');s.close()});
test('запуск целиком и сохранение после перезапуска',async()=>{
  const q=[],sent=[];let mid=50,id=1;const {s,url}=await serve((r,b,ok)=>{const m=r.url.split('/').pop(),j=b.length?JSON.parse(b):{};
    if(r.url.endsWith('/chat/completions')){A.equal(r.headers.authorization,'Bearer k');return ok({choices:[{message:{content:'```json\n{"kind":"expenses","members":"all","items":[{"title":"Мясо","amount":2300,"paid":[{"names":["Глеб"],"amount":null,"each":null}],"plan":null,"for":"all","shares":null}]}\n```'}}]})}
    if(m==='getMe')return ok({ok:true,result:{username:'raschet_bot'}});if(m==='getUpdates'){return setTimeout(()=>ok({ok:true,result:q.filter(u=>u.update_id>=j.offset)}),20)}
    sent.push([m,j]);ok({ok:true,result:m==='sendMessage'?{message_id:++mid}:true})});
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bot-')),run=()=>spawn(process.execPath,['--no-warnings','src/index.js'],{cwd:path.join(__dirname,'..'),env:{PATH:process.env.PATH,TELEGRAM_TOKEN:'t',TELEGRAM_API:url,DB_FILE:dir+'/b.db',LLM_KEY:'k',LLM_URL:url,LLM_MODEL:'m'}});
  const wait=async f=>{for(let i=0;i<150;i++){const x=sent.find(f);if(x)return x;await new Promise(r=>setTimeout(r,20))}throw Error('не дождались: '+JSON.stringify(sent).slice(-500))};
  const chat={id:-7,type:'group',title:'Г'},from={id:1,first_name:'Глеб'},push=u=>q.push({update_id:id++,...u});
  let p=run();try{await wait(x=>x[0]==='setMyCommands');push({message:{message_id:1,chat,from,text:'/rashod мясо 2300'}});await wait(x=>/Мясо/.test(x[1].text));push({callback_query:{id:'1',from,message:{message_id:mid,chat},data:'dyes'}});await wait(x=>x[0]==='editMessageText'&&/Оплата: Глеб/.test(x[1].text));
    const e=new Promise(r=>p.on('exit',r));p.kill('SIGTERM');p.kill('SIGTERM');await e;q.length=0;sent.length=0;p=run();push({message:{message_id:9,chat,from,text:'/istoriya'}});const h=await wait(x=>/История/.test(x[1].text));A.match(h[1].text,/Мясо/)}finally{p.kill('SIGKILL');s.close();s.closeAllConnections()}});
