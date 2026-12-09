import "server-only";

/**
 * 휴대폰 화면 (같은 Wi-Fi로 접속) — 외부 파일 없이 이 HTML 하나로 동작.
 * 휴대폰 기본 카메라·녹음 앱(<input capture>)으로 찍고, 4MB씩 나눠 PC로 보냅니다(끊기면 그 조각부터 다시).
 * 사진은 보내기 전에 휴대폰에서 긴 변 2400px로 줄입니다(글자는 읽히고 용량은 작게).
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const STYLE = `
:root{color-scheme:light dark;--bg:#f8fafc;--card:#fff;--fg:#0f172a;--muted:#475569;--line:#e2e8f0;--brand:#4f46e5;--brand-fg:#fff;--ok:#047857;--bad:#be123c}
@media (prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#111a2e;--fg:#e2e8f0;--muted:#94a3b8;--line:#1e293b;--brand:#818cf8;--brand-fg:#0b1220;--ok:#34d399;--bad:#fb7185}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 Pretendard,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;word-break:keep-all;
padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
main{max-width:30rem;margin:0 auto}h1{font-size:1.25rem;margin:.25rem 0}.muted{color:var(--muted);font-size:.9rem}
.btn{display:flex;align-items:center;gap:.75rem;width:100%;min-height:64px;margin:.6rem 0;padding:.9rem 1rem;border-radius:16px;border:1px solid var(--line);background:var(--card);color:var(--fg);font:inherit;font-weight:600;text-align:left;cursor:pointer}
.btn.primary{background:var(--brand);color:var(--brand-fg);border-color:transparent}.btn small{display:block;font-weight:400;font-size:.85rem;opacity:.85}
.btn:focus-visible{outline:3px solid var(--brand);outline-offset:2px}.ico{font-size:1.6rem;line-height:1}
input[type=file]{position:absolute;width:1px;height:1px;opacity:0}
ul{list-style:none;padding:0;margin:1rem 0}li{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:.75rem 1rem;margin:.5rem 0}
progress{width:100%;height:10px;accent-color:var(--brand)}.ok{color:var(--ok)}.bad{color:var(--bad)}
.note{border:1px solid var(--line);border-radius:14px;padding:.75rem 1rem;background:var(--card);font-size:.9rem}`;

const SCRIPT = `
const list=document.getElementById('list');
function row(name){const li=document.createElement('li');li.innerHTML='<b></b><div class="muted st">준비 중…</div><progress max="1" value="0"></progress>';li.querySelector('b').textContent=name;list.prepend(li);return li}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function shrinkPhoto(file){try{const bmp=await createImageBitmap(file);const s=Math.min(1,2400/Math.max(bmp.width,bmp.height));if(s===1&&file.size<4e6)return file;
const c=document.createElement('canvas');c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.85));return new File([blob],file.name.replace(/\\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'})}catch(e){return file}}
async function send(file,kind){
  const li=row(file.name||kind);const st=li.querySelector('.st');const bar=li.querySelector('progress');
  try{
    if(kind==='photo')file=await shrinkPhoto(file);
    if(file.size>1.5*1024**3)throw new Error('파일이 너무 커요(1.5GB 이하).');
    const ext=(file.name.split('.').pop()||'').toLowerCase();
    const guess={mov:'video/quicktime',mp4:'video/mp4',webm:'video/webm','3gp':'video/3gpp',m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',aac:'audio/aac',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',heic:'image/heic'}[ext];
    const mime=(file.type||'').split(';')[0]||guess||(kind==='video'?'video/mp4':kind==='audio'?'audio/mp4':'image/jpeg');
    if(kind==='video'&&mime.startsWith('audio/'))kind='audio';
    const start=await fetch('/api/upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:file.name,mime,size:file.size,kind})});
    const s=await start.json();if(!start.ok)throw new Error(s.error||'보내기를 시작하지 못했어요.');
    let i=0;const total=Math.ceil(file.size/s.chunkSize);
    while(i<total){
      let tries=0;
      for(;;){
        try{const r=await fetch('/api/upload/'+s.uploadId+'/'+i,{method:'PUT',body:file.slice(i*s.chunkSize,(i+1)*s.chunkSize)});
          const j=await r.json();if(r.status===409&&typeof j.next==='number'){i=j.next;break}
          if(!r.ok)throw new Error(j.error||('HTTP '+r.status));i=j.next;break}
        catch(e){tries++;if(tries>5)throw new Error('연결이 자주 끊겨요. Wi-Fi를 확인하고 다시 보내 주세요.');st.textContent='연결이 끊겨 다시 보내는 중… ('+tries+'/5)';await sleep(1000*2**tries)}
      }
      bar.value=i/total;st.textContent=Math.round(i/total*100)+'% 보냄';
    }
    const d=await fetch('/api/upload/'+s.uploadId+'/done',{method:'POST'});const dj=await d.json();if(!d.ok)throw new Error(dj.error||'마무리하지 못했어요.');
    bar.value=1;st.innerHTML='<span class="ok">✓ PC로 보냈어요.</span> PC 화면의 &lsquo;휴대폰에서 온 파일&rsquo;에서 분석을 시작하세요.';
  }catch(e){st.innerHTML='<span class="bad"></span>';st.firstChild.textContent='✗ '+e.message}
}
for(const inp of document.querySelectorAll('input[type=file]')){inp.addEventListener('change',()=>{for(const f of inp.files)send(f,inp.dataset.kind);inp.value=''})}
for(const b of document.querySelectorAll('[data-for]')){b.addEventListener('click',()=>document.getElementById(b.dataset.for).click())}`;

export function phonePage(p: { state: "ready"; device: string } | { state: "error"; message: string }): string {
  const body =
    p.state === "error"
      ? `<h1>임용 2차 AI 코치</h1><p class="bad">${esc(p.message)}</p><p class="muted">PC와 휴대폰이 같은 Wi-Fi에 연결되어 있어야 해요.</p>`
      : `<h1>답변을 찍어 PC로 보내기</h1>
<p class="muted">${esc(p.device)} 연결됨 · 같은 Wi-Fi에서만 PC로 바로 가요(인터넷에 올리지 않음)</p>
<button class="btn primary" data-for="v"><span class="ico">🎥</span><span>답변 영상 찍기<small>앞 카메라로 녹화 · 끝나면 자동으로 보내요</small></span></button>
<input id="v" type="file" accept="video/*" capture="user" data-kind="video">
<button class="btn" data-for="a"><span class="ico">🎙️</span><span>목소리만 녹음<small>면접 답변을 소리로만 (녹음 앱이 열려요)</small></span></button>
<input id="a" type="file" accept="audio/*" capture data-kind="audio">
<button class="btn" data-for="g"><span class="ico">📁</span><span>갤러리·파일에서 고르기<small>이미 찍어 둔 영상이나 녹음</small></span></button>
<input id="g" type="file" accept="video/*,audio/*" data-kind="video">
<button class="btn" data-for="i"><span class="ico">📷</span><span>구상 메모·지도안 사진<small>PC에서 문제지로 첨부돼요</small></span></button>
<input id="i" type="file" accept="image/*" capture="environment" multiple data-kind="photo">
<p class="note">휴대폰 기본 카메라·녹음 앱으로 찍어요. 보안 인증서를 설치할 필요가 없어요. 화면이 꺼지지 않게 해 두고, 다 보낼 때까지 이 페이지를 닫지 마세요.</p>
<ul id="list" aria-live="polite"></ul>
<script>${SCRIPT}</script>`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#4f46e5"><title>휴대폰 연결 · 임용 2차 AI 코치</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;
}
