{
// Saves the early access form. Lives in apps/coach-web/src/app/api/early-access.
const SAVE='https://coach.my-gi.app/api/early-access';
const $=i=>document.getElementById(i),all=s=>[...document.querySelectorAll(s)];
let st={role:'Student',on:'',sent:false};
const paint=()=>{
  all('.pick').forEach(p=>[...p.children].forEach(b=>b.setAttribute('aria-pressed',st[p.dataset.key]===b.textContent)));
  const runs=st.role==='Coach'||st.role==='Gym owner';
  $('trains').hidden=runs;$('runs').hidden=!runs;
  $('form').hidden=st.sent;all('.say p').forEach(x=>x.hidden=st.sent||runs);$('in').hidden=!(st.sent&&st.on==='Yes');$('not').hidden=!(st.sent&&st.on!=='Yes');
};
const views=['home','features','early-access'];
const menu=o=>{$('drop').classList.toggle('open',o);$('menu').setAttribute('aria-expanded',o)};
const show=()=>{
  const h=location.hash.slice(1)||'home',v=views.includes(h)?h:($(h)?.closest('main')?.id.slice(2)||'home');
  views.forEach(x=>$('v-'+x).hidden=x!==v);
  all('.links a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+h));
  menu(false);
  if(views.includes(h))scrollTo({top:0,behavior:'instant'});else requestAnimationFrame(()=>$(h)?.scrollIntoView());
};
addEventListener('hashchange',show);
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]');if(!a)return;
  if(a.getAttribute('href')==='#early-access'){st={role:a.dataset.role||'Student',on:'',sent:false};paint()}
  if(a.getAttribute('href')===(location.hash||'#home')){e.preventDefault();show()}
});
$('menu').addEventListener('click',()=>menu(!$('drop').classList.contains('open')));
all('.pick button').forEach(b=>b.addEventListener('click',()=>{st[b.parentNode.dataset.key]=b.textContent;paint()}));
$('form').addEventListener('submit',async e=>{
  e.preventDefault();
  if($('trains').hidden||$('send').disabled)return;
  const oops=m=>{$('oops').textContent=m;$('oops').hidden=!m},busy=b=>{$('send').disabled=b;$('send').textContent=b?'SAVING…':'GET EARLY ACCESS'};
  oops('');busy(true);
  let ok=false,message='We couldn’t save that just now. Check your connection and try again.';
  try{
    const r=await fetch(SAVE,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:$('name').value,email:$('email').value,gym:$('gym').value,role:st.role.toLowerCase(),gymOnMyGi:{Yes:'yes','Not yet':'no'}[st.on]||'unsure',hasIphone:$('phone').checked,website:$('website').value})});
    const d=await r.json().catch(()=>({}));
    ok=r.ok&&d.ok===true;if(!ok&&d.message)message=d.message;
  }catch{}
  busy(false);
  if(!ok){oops(message);return}
  st.sent=true;$('form').reset();paint();scrollTo({top:0,behavior:'instant'});
});
$('copy').addEventListener('click',async()=>{let ok=true;try{await navigator.clipboard.writeText($('msg').textContent)}catch{ok=false}$('copy').textContent=ok?'COPIED':'PRESS AND HOLD THE TEXT TO COPY';setTimeout(()=>$('copy').textContent='COPY MESSAGE',2500)});
paint();show();
}
