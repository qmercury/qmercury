"use strict";
const $=id=>document.getElementById(id);
const api=(window.QBRIDGE_API_ORIGIN||'').replace(/\/$/,'');
const validApi=/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/i.test(api);
let role=null,token='',sessionId='',expires=0,after=0,chosenFile=null,pollTimer=null,countTimer=null,generation=0,polling=false,busy=false,shown=new Set();
function status(s){$('status').textContent=s||'';}
function show(name){for(const s of ['join','owner','chat'])$(s+'-screen').hidden=(s!==name);}
function invalidate(){generation++;clearInterval(pollTimer);clearInterval(countTimer);pollTimer=countTimer=null;polling=false;sessionId='';expires=0;after=0;shown.clear();$('message-list').replaceChildren();$('message-body').value='';$('message-title').value='';clearFile();$('new-code').hidden=true;$('code-value').textContent='';$('session-list').replaceChildren();if(role==='guest'){token='';role=null;}}
async function call(path,data,auth=token){
 if(!validApi)throw Error('개인 서버가 아직 연결되지 않았습니다.');
 const response=await fetch(api+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(data),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 const value=await response.json();if(!response.ok){const e=Error(value.error||'서버 응답 오류');e.code=response.status;throw e;}return value;
}
function ownerPath(action){return role==='owner'?'/api/owner/'+action:'/api/'+action;}
async function copy(text){try{await navigator.clipboard.writeText(text);status('복사했습니다.');}catch{status('복사할 내용을 직접 선택해 복사하세요.');}}
function btn(text,fn){const b=document.createElement('button');b.type='button';b.className='quiet';b.textContent=text;b.addEventListener('click',fn);return b;}
function fmt(t){return new Date(t*1000).toLocaleString('ko-KR',{hour:'2-digit',minute:'2-digit'});}
function resetStream(){shown.clear();after=0;$('message-list').replaceChildren();const p=document.createElement('p');p.className='empty';p.textContent='아직 메시지가 없습니다.';$('message-list').append(p);}
function openSession(id,exp){
 const previousRole=role,previousToken=token;invalidate();role=previousRole;token=previousToken;sessionId=id;expires=exp;resetStream();show('chat');$('role-label').textContent=role==='owner'?'개인 관리자':'임시 접속';$('compose-heading').textContent=role==='owner'?'답변 또는 명령어 발행':'실행 결과 보내기';$('close-session').hidden=role!=='owner';$('kind').value=role==='owner'?'code':'text';status('');
 count();poll();pollTimer=setInterval(poll,3500);countTimer=setInterval(count,1000);
}
function expired(){const wasOwner=role==='owner';invalidate();show(wasOwner?'owner':'join');status('공유가 종료되었거나 만료되었습니다.');if(wasOwner)loadSessions().catch(e=>status(e.message));}
function count(){const seconds=Math.max(0,expires-Math.floor(Date.now()/1000));$('remaining').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' 남음';if(!seconds)expired();}
function render(m){
 if(shown.has(m.id))return;shown.add(m.id);$('message-list').querySelector('.empty')?.remove();
 const div=document.createElement('article');div.className='message '+(m.side==='owner'?'owner':'guest');
 const head=document.createElement('div');head.className='message-head';const title=document.createElement('strong');title.textContent=m.title||(m.side==='owner'?'관리자':'접속 컴퓨터')+(m.kind==='file'?' · 첨부':'');head.append(title);const meta=document.createElement('span');meta.className='meta';meta.textContent=fmt(m.created);head.append(meta);div.append(head);
 if(m.kind==='file'){const p=document.createElement('p');p.textContent=m.name;div.append(p,btn('다운로드',()=>download(m.id)));}else{const p=document.createElement(m.kind==='code'?'pre':'p');p.textContent=m.body||'';div.append(p,btn('복사',()=>copy(m.body||'')));}
 $('message-list').append(div);
}
async function poll(){if(polling||!sessionId)return;const gen=generation;polling=true;try{const r=await call(ownerPath('messages'),{id:sessionId,after});if(gen!==generation)return;for(const m of r.messages){render(m);after=Math.max(after,m.id);}if(r.expires)expires=r.expires;}catch(e){if(gen!==generation)return;if(e.code===410||e.code===401)expired();else status('동기화 실패: '+e.message);}finally{if(gen===generation)polling=false;}}
async function download(id){try{const gen=generation,r=await call(ownerPath('file'),{id:sessionId,message_id:id});if(gen!==generation)return;const bytes=Uint8Array.from(atob(r.body),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download=r.name||'attachment';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){status(e.message)}}
function clearFile(){chosenFile=null;$('file-input').value='';$('attachment-name').textContent='최대 512KB · 이미지/로그';$('remove-file').hidden=true;}
function choose(f){if(!f)return;if(f.size>512000){status('첨부 파일은 512KB 이하만 가능합니다. 더 큰 이미지는 크기를 줄여 주세요.');clearFile();return;}chosenFile=f;$('attachment-name').textContent=f.name+' ('+Math.ceil(f.size/1024)+' KB)';$('remove-file').hidden=false;}
async function encodeFile(f){const b=new Uint8Array(await f.arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);}
$('join-form').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;$('join-button').disabled=true;try{const r=await call('/api/join',{code:$('pin').value},'');$('pin').value='';role='guest';token=r.token;openSession(r.id,r.expires);}catch(e){status(e.message)}finally{busy=false;$('join-button').disabled=!validApi;}});
$('owner-toggle').addEventListener('click',()=>{invalidate();token='';role='owner';$('owner-key').value='';$('owner-login').hidden=false;$('owner-panel').hidden=true;show('owner');status('관리자 키는 본인 기기에서만 입력하세요.');});
$('owner-logout').addEventListener('click',()=>{invalidate();token='';role=null;show('join');status('');});
$('owner-login').addEventListener('submit',async e=>{e.preventDefault();try{token=$('owner-key').value;$('owner-key').value='';await loadSessions();$('owner-login').hidden=true;$('owner-panel').hidden=false;status('');}catch(e){token='';status(e.message);}});
async function loadSessions(){const r=await call('/api/owner/sessions',{}),list=$('session-list');list.replaceChildren();if(!r.sessions.length){list.textContent='활성 공유가 없습니다.';return;}for(const s of r.sessions){const div=document.createElement('div');div.className='session-item';const t=document.createElement('span');t.textContent='종료 '+fmt(s.expires);div.append(t,btn('열기',()=>openSession(s.id,s.expires)));list.append(div);}}
$('refresh-sessions').addEventListener('click',()=>loadSessions().catch(e=>status(e.message)));
$('start-session').addEventListener('click',async()=>{if(busy)return;busy=true;try{const s=await call('/api/owner/start',{minutes:Number($('minutes').value)});$('code-value').textContent=s.code;$('new-code').hidden=false;await loadSessions();status('코드를 먼저 복사하여 다른 컴퓨터에 입력하세요.');}catch(e){status(e.message)}finally{busy=false;}});
$('copy-code').addEventListener('click',()=>copy($('code-value').textContent));
$('leave').addEventListener('click',()=>{const wasOwner=role==='owner';invalidate();show(wasOwner?'owner':'join');status('접속을 종료했습니다.');if(wasOwner)loadSessions().catch(e=>status(e.message));});
$('close-session').addEventListener('click',async()=>{if(!confirm('공유를 종료하고 서버의 메시지를 삭제할까요?'))return;try{await call('/api/owner/close',{id:sessionId});expired();}catch(e){status(e.message)}});
$('file-input').addEventListener('change',e=>choose(e.target.files[0]));
$('remove-file').addEventListener('click',clearFile);
$('compose').addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])][0];if(f)choose(f);});
$('compose').addEventListener('submit',async e=>{e.preventDefault();if(busy||!sessionId)return;const gen=generation;busy=true;$('send').disabled=true;try{const title=$('message-title').value,body=$('message-body').value;if(!body.trim()&&!chosenFile)throw Error('보낼 내용을 입력하세요.');if(body.trim())await call(ownerPath('post'),{id:sessionId,kind:$('kind').value,title,body});if(gen!==generation)return;$('message-body').value='';if(chosenFile){const f=chosenFile,encoded=await encodeFile(f);if(gen!==generation)return;await call(ownerPath('post'),{id:sessionId,kind:'file',title,body:encoded,name:f.name,mime:f.type||'application/octet-stream'});clearFile();}$('message-title').value='';status('전달했습니다.');await poll();}catch(e){status(e.message)}finally{busy=false;$('send').disabled=false;}});
window.addEventListener('pagehide',()=>{token='';role=null;invalidate();$('owner-key').value='';$('pin').value='';show('join');});
if(!validApi){$('setup').hidden=false;$('join-button').disabled=true;$('owner-toggle').disabled=true;}
