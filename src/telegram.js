'use strict';
module.exports=function telegram(token,base='https://api.telegram.org'){
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function call(method,body={},wait=30000){
    for(let i=0;;i++){
      const r=await fetch(`${base}/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(wait)});
      const j=await r.json().catch(()=>({ok:false,description:'HTTP '+r.status}));
      if(j.ok)return j.result;
      if(j.error_code===429&&i<3){await sleep((j.parameters?.retry_after||1)*1000);continue}
      if(/message is not modified/.test(j.description||''))return null;
      const e=new Error(`${method}: ${j.description}`);e.code=j.error_code;e.params=j.parameters;throw e}}
  async function file(id){const f=await call('getFile',{file_id:id}),r=await fetch(`${base}/file/bot${token}/${f.file_path}`,{signal:AbortSignal.timeout(60000)});
    if(!r.ok)throw new Error('файл не скачался: '+r.status);return Buffer.from(await r.arrayBuffer())}
  return{call,file,sleep}};
