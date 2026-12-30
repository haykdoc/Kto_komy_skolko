'use strict';
// Yandex SpeechKit: до 30 секунд сразу, длиннее через отложенное распознавание
module.exports=function voice({key,base='https://stt.api.cloud.yandex.net',ops='https://operation.api.cloud.yandex.net',pause=1500}){
  const h={Authorization:'Api-Key '+key};
  const ask=async(url,o={})=>{const r=await fetch(url,{...o,headers:{...h,...o.headers},signal:AbortSignal.timeout(30000)}),t=await r.text();if(!r.ok)throw new Error(`SpeechKit ${r.status}: ${t.slice(0,300)}`);return t};
  return async(buf,sec)=>{
    if(sec<29&&buf.length<1e6)return JSON.parse(await ask(`${base}/speech/v1/stt:recognize?lang=ru-RU&topic=general&format=oggopus`,{method:'POST',body:buf})).result||'';
    const op=JSON.parse(await ask(`${base}/stt/v3/recognizeFileAsync`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({content:buf.toString('base64'),recognitionModel:{model:'general',audioFormat:{containerAudio:{containerAudioType:'OGG_OPUS'}},textNormalization:{textNormalization:'TEXT_NORMALIZATION_ENABLED'},languageRestriction:{restrictionType:'WHITELIST',languageCode:['ru-RU']}}})}));
    for(let i=0;;i++){if(i>80)throw new Error('SpeechKit: не дождались ответа');await new Promise(r=>setTimeout(r,pause));const s=JSON.parse(await ask(`${ops}/operations/${op.id}`));if(s.error)throw new Error('SpeechKit: '+s.error.message);if(s.done)break}
    const out=(await ask(`${base}/stt/v3/getRecognition?operation_id=${op.id}`)).split('\n').filter(x=>x.trim()).map(x=>{const j=JSON.parse(x);return j.result||j});
    const say=k=>out.map(k).filter(Boolean).map(a=>a.alternatives?.[0]?.text||'').join(' ').trim();
    return say(x=>x.finalRefinement?.normalizedText)||say(x=>x.final)}};
