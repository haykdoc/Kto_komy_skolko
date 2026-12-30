'use strict';
const {DatabaseSync}=require('node:sqlite');
// Всё хранится по чатам, а user_chat заранее связывает людей с чатами для будущего мини-приложения
module.exports=function store(file){
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,title TEXT,data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS user_chat(user_id INTEGER,chat_id INTEGER,PRIMARY KEY(user_id,chat_id));
  CREATE TABLE IF NOT EXISTS msg(chat_id INTEGER,message_id INTEGER,ts INTEGER,data TEXT NOT NULL,PRIMARY KEY(chat_id,message_id));
  CREATE TABLE IF NOT EXISTS usage(chat_id INTEGER,day TEXT,n INTEGER,PRIMARY KEY(chat_id,day));`);
  const q=s=>db.prepare(s),cache=new Map();
  const S={get:q('SELECT data FROM chat WHERE id=?'),put:q('INSERT INTO chat VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,data=excluded.data'),
    uc:q('INSERT OR IGNORE INTO user_chat VALUES(?,?)'),mg:q('SELECT data FROM msg WHERE chat_id=? AND message_id=?'),mp:q('INSERT OR REPLACE INTO msg VALUES(?,?,?,?)'),md:q('DELETE FROM msg WHERE chat_id=? AND message_id=?'),
    old:q('DELETE FROM msg WHERE ts<?'),use:q('INSERT INTO usage VALUES(?,?,1) ON CONFLICT(chat_id,day) DO UPDATE SET n=n+1 RETURNING n')};
  return{
    chat(id,title){let c=cache.get(id);
      if(!c){const r=S.get.get(id);c=r?JSON.parse(r.data):{id,title:title||'',cur:'₽',seq:0,mem:[],prj:[],recs:[],active:null};cache.set(id,c)}
      if(title&&c.title!==title)c.title=title;return c},
    save(c){c=c.raw||c;S.put.run(c.id,c.title,JSON.stringify(c));for(const m of c.mem)if(m.tg)S.uc.run(m.tg,c.id)},
    msg:(c,m)=>{const r=S.mg.get(c,m);return r&&JSON.parse(r.data)},
    setMsg:(c,m,d)=>S.mp.run(c,m,Date.now(),JSON.stringify(d)),
    delMsg:(c,m)=>S.md.run(c,m),
    byTok:t=>db.prepare("SELECT id FROM chat WHERE json_extract(data,'$.tok')=?").get(t)?.id,
    boards:()=>db.prepare("SELECT id FROM chat WHERE json_extract(data,'$.board.id') IS NOT NULL").all().map(r=>r.id),
    chatsOf:u=>db.prepare('SELECT chat_id FROM user_chat WHERE user_id=?').all(u).map(r=>r.chat_id),
    tmp:()=>db.prepare(`SELECT chat_id,message_id FROM msg WHERE data LIKE '{"kind":"tmp"%'`).all(),
    clean:()=>S.old.run(Date.now()-30*864e5),
    used:(c,day)=>db.prepare('SELECT n FROM usage WHERE chat_id=? AND day=?').get(c,day)?.n||0,
    usedMonth:m=>db.prepare('SELECT COALESCE(SUM(n),0) n FROM usage WHERE day LIKE ?').get(m+'-%').n,
    use:c=>S.use.get(c,new Date().toISOString().slice(0,10)).n,
    move(a,b){db.exec('BEGIN');try{for(const t of['chat','user_chat','msg','usage'])db.prepare(`UPDATE OR REPLACE ${t} SET ${t==='chat'?'id':'chat_id'}=? WHERE ${t==='chat'?'id':'chat_id'}=?`).run(b,a);db.prepare("UPDATE msg SET data=json_set(data,'$.chat',?) WHERE json_extract(data,'$.chat')=?").run(b,a);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
      cache.delete(a);cache.delete(b);const r=S.get.get(b);if(r){const c=JSON.parse(r.data);c.id=b;for(const x of c.recs)delete x.card;delete c.board;cache.set(b,c);this.save(c)}},
    close:()=>db.close()}};
