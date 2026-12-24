import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from './qbridge-worker.mjs';
const admin='owner_test_key_0123456789012345678901234567';
const origin='https://qbridge.personal.workers.dev';
function environment(){
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./qbridge-schema.sql',import.meta.url),'utf8'));
 const prepare=q=>({bind(...args){const stmt=db.prepare(q);return {first:async()=>stmt.get(...args)||null,all:async()=>({results:stmt.all(...args)}),run:async()=>{const r=stmt.run(...args);return {meta:{changes:r.changes,last_row_id:r.lastInsertRowid}}}}}});
 return {db,ADMIN_TOKEN:admin,FRONTEND_ORIGIN:'https://qmercury.github.io',OAUTH_CLIENT_ID:'qbridge-chatgpt',OAUTH_REDIRECT_URI:'https://chatgpt.com/connector_platform_oauth_redirect',DB:{prepare,async batch(stmts){db.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}};
}
async function req(env,path,data,tok,extra={}){
 const headers={...extra,...(data!==undefined?{'Content-Type':'application/json'}:{}),...(tok?{Authorization:'Bearer '+tok}:{})};
 const r=await worker.fetch(new Request(origin+path,{method:data===undefined?'GET':'POST',headers,...(data!==undefined?{body:JSON.stringify(data)}:{})}),env);
 return {status:r.status,headers:r.headers,data:await r.json()};
}
test('owner/guest bidirectional messages, file, copies, access revocation',async()=>{
 const e=environment();
 assert.equal((await req(e,'/api/owner/start',{minutes:30})).status,401);
 const s=(await req(e,'/api/owner/start',{minutes:30},admin)).data;assert.match(s.code,/^\d{6}$/);
 const j=await req(e,'/api/join',{code:s.code});assert.equal(j.status,200);const token=j.data.token;
 assert.equal((await req(e,'/api/owner/sessions',{},token)).status,401);
 assert.equal((await req(e,'/api/owner/post',{id:s.id,kind:'code',body:'python --version'},admin)).status,200);
 const get=await req(e,'/api/messages',{},token);assert.equal(get.data.messages[0].body,'python --version');assert.equal(get.headers.get('cache-control'),'no-store, private, max-age=0');
 assert.equal((await req(e,'/api/post',{kind:'text',body:'error: not found'},token)).status,200);
 const messages=(await req(e,'/api/owner/messages',{id:s.id},admin)).data.messages;assert.equal(messages[1].body,'error: not found');
 const file=await req(e,'/api/post',{kind:'file',body:btoa('log data'),name:'x.txt',mime:'text/plain'},token);assert.equal(file.status,200);
 assert.equal((await req(e,'/api/owner/file',{id:s.id,message_id:file.data.id},admin)).data.body,btoa('log data'));
 assert.equal((await req(e,'/api/post',{kind:'file',body:'A'.repeat(700000),name:'bad'},token)).status,413);
 assert.equal((await req(e,'/api/owner/close',{id:s.id},admin)).status,200);
 assert.equal((await req(e,'/api/messages',{},token)).status,410);
 assert.equal(e.db.prepare('SELECT count(*) as n FROM messages').get().n,0);
 assert.equal((await req(e,'/api/join',{code:s.code})).status,403);
});
test('server-side expiry, cross-session isolation, CORS and throttling',async()=>{
 const e=environment(),s=(await req(e,'/api/owner/start',{minutes:10},admin)).data,s2=(await req(e,'/api/owner/start',{minutes:10},admin)).data;
 const token=(await req(e,'/api/join',{code:s.code})).data.token;
 await req(e,'/api/owner/post',{id:s2.id,kind:'text',body:'private'},admin);
 assert.equal((await req(e,'/api/messages',{id:s2.id},token)).data.messages.length,0);
 assert.equal((await req(e,'/api/messages',{},token,{Origin:'https://evil.example'})).status,403);
 e.db.prepare('UPDATE sessions SET expires=0 WHERE id=?').run(s.id);
 assert.equal((await req(e,'/api/post',{kind:'text',body:'late'},token)).status,410);
 for(let i=0;i<7;i++)await req(e,'/api/join',{code:'999999'});
 assert.equal((await req(e,'/api/join',{code:'999999'})).status,429);
 let pending;await worker.scheduled({},e,{waitUntil(p){pending=p}});await pending;
 assert.equal(e.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,1);
});
test('MCP requires auth, lists tools and relays text',async()=>{
 const e=environment();
 const call=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
 assert.equal((await req(e,'/mcp',call(1,'tools/list'))).status,401);
 const defs=(await req(e,'/mcp',call(1,'tools/list'),admin)).data.result.tools;assert.equal(defs.length,6);
 const res=await req(e,'/mcp',call(2,'tools/call',{name:'create_session',arguments:{minutes:30}}),admin);
 const s=JSON.parse(res.data.result.content[0].text);assert.match(s.code,/^\d{6}$/);
 const p=await req(e,'/mcp',call(3,'tools/call',{name:'publish_message',arguments:{session_id:s.id,kind:'code',body:'echo test'}}),admin);assert.equal(JSON.parse(p.data.result.content[0].text).ok,true);
});
test('OAuth PKCE, single use and scoped access',async()=>{
 const e=environment();const verifier='a'.repeat(43),challenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url');
 const params={response_type:'code',client_id:e.OAUTH_CLIENT_ID,redirect_uri:e.OAUTH_REDIRECT_URI,state:'teststate',code_challenge:challenge,code_challenge_method:'S256',resource:origin+'/mcp',scope:'qbridge'};
 const r=await worker.fetch(new Request(origin+'/oauth/authorize?'+new URLSearchParams(params)),e);assert.equal(r.status,200);const csrf=(await r.text()).match(/name="csrf" value="([^"]+)"/)[1];
 const auth=await worker.fetch(new Request(origin+'/oauth/authorize',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,key:admin})}),e);assert.equal(auth.status,303);
 const code=new URL(auth.headers.get('Location')).searchParams.get('code');
 const tokenReq=(verifier)=>new Request(origin+'/oauth/token',{method:'POST',body:new URLSearchParams({client_id:e.OAUTH_CLIENT_ID,grant_type:'authorization_code',code,redirect_uri:e.OAUTH_REDIRECT_URI,code_verifier:verifier,resource:origin+'/mcp'})});
 assert.equal((await worker.fetch(tokenReq('b'.repeat(43)),e)).status,400);
 const tr=await worker.fetch(tokenReq(verifier),e);assert.equal(tr.status,200);const t=await tr.json();
 assert.equal((await worker.fetch(tokenReq(verifier),e)).status,400);
 assert.equal((await req(e,'/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},t.access_token)).status,200);
 assert.equal((await req(e,'/api/owner/sessions',{},t.access_token)).status,401);
});
