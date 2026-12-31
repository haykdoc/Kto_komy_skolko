'use strict';
// Любой сервис с интерфейсом OpenAI chat/completions; по умолчанию Yandex AI Studio
module.exports=function llm({key,model,project,auth='Api-Key',base='https://ai.api.cloud.yandex.net/v1',tokens=3000,wait=25000}){
  return async prompt=>{ // строка или части с картинкой
    const r=await fetch(base+'/chat/completions',{method:'POST',headers:{'content-type':'application/json',Authorization:`${auth} ${key}`,...(project&&{'OpenAI-Project':project})},body:JSON.stringify({model,messages:[{role:'user',content:prompt}],temperature:0,max_tokens:tokens}),signal:AbortSignal.timeout(wait)});
    const t=await r.text();if(!r.ok)throw new Error(`ИИ ${r.status}: ${t.slice(0,300)}`);
    const s=JSON.parse(t).choices?.[0]?.message?.content?.replace(/^[\s\S]*<\/think>/,'')||'',a=s.indexOf('{'),b=s.lastIndexOf('}');
    if(a<0||b<a)throw new Error('ИИ ответил не JSON');return JSON.parse(s.slice(a,b+1))}};
