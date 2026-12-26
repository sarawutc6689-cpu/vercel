// ใส่ค่าจาก Supabase > Project Settings > API (ใช้ anon/publishable key เท่านั้น ห้ามใช้ service_role)
const db = supabase.createClient(CONFIG.SUPABASE_URL,CONFIG.ANON_KEY);
// URL ของ Apps Script web app (ลงท้ายด้วย /exec)
const DRIVE_URL = CONFIG.DRIVE_URL;
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const baht = n => Number(n||0).toLocaleString('th-TH',{minimumFractionDigits:2});
const years = d => d ? Math.floor((Date.now()-new Date(d))/31557600000) : '-';
const LABEL = {inspector:'ช่างตรวจ',manager:'ผู้จัดการ',accountant:'บัญชี',acc_manager:'ผู้จัดการบัญชี',approver:'ผู้บริหาร',disposal:'จำหน่ายจริง'};
const stepsOf = r => Object.keys(LABEL).filter(k => k!=='approver' || r.kind!=='tool');
let selfOk = false, me, cart = new Map(), timer;
const fail = e => { $('msg').textContent = e ? e.message : ''; return !!e; };

const isAcc = () => !!me?.roles.some(x => x==='accountant' || x==='acc_manager');
function table(items, removable){
  if(!items.length) return '';
  return `<table><tr><th>รหัส</th><th>รายการ</th><th>แผนก / สถานที่</th>${isAcc()?'<th>ราคาทุน</th>':''}<th>ปีที่ใช้</th></tr>${items.map(a=>
  `<tr><td>${esc(a.asset_no)}</td><td>${esc(a.description)}</td><td>${esc(a.dept_code)} ${esc(a.location)}</td>${isAcc()?`<td>${baht(a.cost)}</td>`:''}<td>${years(a.date_acquired)}</td>${removable?`<td><button class="no" data-rm="${esc(a.asset_no)}">ลบ</button></td>`:''}</tr>`).join('')}
  <tr><th colspan="3">รวม ${items.length} รายการ</th>${isAcc()?`<th>${baht(items.reduce((s,a)=>s+Number(a.cost),0))}</th>`:''}</tr></table>`;
}
const drawCart = () => $('cart').innerHTML = table([...cart.values()], true);

let shown = 8, seq = 0;
async function search(){
  const t = $('q').value.replace(/[,()%*"\\]/g,' ').trim(), my = ++seq;
  if(t.length<2) return $('found').innerHTML='';
  const {data,error,count} = await db.from('assets').select('asset_no,description,dept_code,location,date_acquired',{count:'exact'}).eq('status','Active')
    .or(`asset_no.ilike.%${t}%,description.ilike.%${t}%`).order('asset_no').limit(shown);
  if(my!==seq || fail(error)) return;  // ทิ้งผลของคำค้นเก่า
  if(isAcc() && data.length){
    const c = await db.rpc('asset_costs',{p_assets:data.map(a=>a.asset_no)});
    if(my!==seq || fail(c.error)) return;
    const m = new Map(c.data.map(x=>[x.asset_no,x.cost]));
    data.forEach(a => a.cost = m.get(a.asset_no));
  }
  $('found').innerHTML = !data.length ? '<p>ไม่พบสินทรัพย์</p>' :
    `<p>พบทั้งหมด ${count} รายการ แสดง ${data.length} รายการ</p>` + data.map(a=>
    `<p><button data-add="${esc(a.asset_no)}">เพิ่ม</button> ${esc(a.asset_no)} ${esc(a.description)}<br>
    <small>แผนก ${esc(a.dept_code||'-')} · สถานที่ ${esc(a.location||'-')}${isAcc()?` · ราคาทุน ${baht(a.cost)} บาท`:''}</small></p>`).join('')
    + (data.length<count ? '<p><button data-more="1">ดูเพิ่ม</button></p>' : '');
  $('found').onclick = e => {
    if(e.target.dataset.more){ e.target.disabled = true; shown += 20; return search(); }
    const a = data.find(x=>x.asset_no===e.target.dataset.add); if(a){cart.set(a.asset_no,a); drawCart();}
  };
}
if($('q')) $('q').oninput = () => { clearTimeout(timer); shown = 8; seq++; timer = setTimeout(search,300); };
if($('cart')) $('cart').onclick = e => { if(e.target.dataset.rm){cart.delete(e.target.dataset.rm); drawCart();} };

if($('send')) $('send').onclick = async()=>{
  $('send').disabled = true;
  try{
    let path = null; const files = [...$('photo').files];
    if(!cart.size || !$('reason').value.trim() || !$('insp').value) throw new Error('เลือกสินทรัพย์ ใส่สาเหตุ และเลือกช่างให้ครบ');
    if(files.length<1 || files.length>4) throw new Error('ต้องแนบรูปถ่าย 1-4 รูป');
    if(files.some(f=>f.size > 5*1024*1024)) throw new Error('รูปแต่ละรูปต้องไม่เกิน 5 MB');
    const ids = [];
    for(const f of files) ids.push(await upload(f));
    path = ids.join(',');
    fail(null);
    const {error} = await db.rpc('create_request',{p_reason:$('reason').value,p_assets:[...cart.keys()],p_photo:path,p_inspector:$('insp').value||null});
    if(fail(error)) return;
    cart.clear(); drawCart(); $('reason').value=$('photo').value=$('q').value=''; $('found').innerHTML='';
    $('done').innerHTML = 'ส่งคำขอแล้ว <a href="track.html">ติดตามสถานะ</a>';
    notes();
  } catch(e) { fail(e); } finally { $('send').disabled = false; }
};

async function upload(file){
  if(file.size > 5*1024*1024) throw new Error('รูปต้องไม่เกิน 5 MB');
  const data = await new Promise((ok,no)=>{ const r = new FileReader(); r.onload=()=>ok(r.result.split(',')[1]); r.onerror=no; r.readAsDataURL(file); });
  const {data:{session}} = await db.auth.getSession();
  const res = await fetch(DRIVE_URL,{method:'POST',headers:{'Content-Type':'text/plain'},
    body:JSON.stringify({token:session.access_token,type:file.type,data})});
  const out = await res.json();
  if(out.error) throw new Error(out.error);
  return out.id;
}

// โน้ตแปะ: เลขที่ใบที่ยังไม่เสร็จ (เฉพาะใบที่มีสิทธิ์เห็น)
async function notes(){
  if(!$('notes')) return;
  const {data,error} = await db.from('requests').select('doc_no')
    .not('status','in','(done,rejected)').order('id',{ascending:false}).limit(100);
  if(fail(error)) return;
  $('notes').innerHTML = (data.length ? '<h2>เลขที่เอกสารคงค้าง</h2>' : '') + data.map(r=>`<a class="note" href="track.html">${esc(r.doc_no)}</a>`).join('');
}

async function load(){
  if(!$('list')) return;
  const {data,error} = await db.from('requests')
    .select('*,profiles!requests_requester_fkey(full_name),insp:profiles!requests_inspector_fkey(full_name),request_items(request_id,asset_no,description,dept_code,location,date_acquired),approvals(*,profiles(full_name))').order('id',{ascending:false}).limit(500);
  if(fail(error)) return;
  if(isAcc() && data.length){
    const c = await db.rpc('item_costs',{p_ids:data.map(r=>r.id)});
    if(fail(c.error)) return;
    const m = new Map(c.data.map(x=>[x.request_id+'|'+x.asset_no, x.cost]));
    data.forEach(r => r.request_items.forEach(i => i.cost = m.get(r.id+'|'+i.asset_no)));
  }
  const only = $('st').value, word = $('find').value.trim().toLowerCase();
  data.splice(0, data.length, ...data.filter(r =>
    (!only || (only==='mine' ? (me.roles.includes(r.status) && (r.status!=='manager'||r.dept_code===me.dept_code) && (r.status!=='inspector'||r.inspector===me.id)) || (r.status==='disposal'&&me.roles.includes('accountant')) : only==='open' ? !['done','rejected'].includes(r.status) : r.status===only))
    && (!word || JSON.stringify([r.doc_no,r.reason,r.profiles,r.request_items]).toLowerCase().includes(word))));
  $('list').innerHTML = data.map(r=>{
    const steps = stepsOf(r);
    const ok = s => r.approvals.some(a=>a.step===s && a.action==='approve');
    const mine = me.roles.includes(r.status) && r.status!=='disposal' && (r.requester!==me.id || (r.status==='inspector' && selfOk)) && (r.status!=='manager'||r.dept_code===me.dept_code) && (r.status!=='inspector'||r.inspector===me.id);
    return `<article data-id="${r.id}"><strong>เลขที่ ${esc(r.doc_no ?? r.id)}</strong> วันที่ ${new Date(r.created_at).toLocaleDateString('th-TH')} แผนก ${esc(r.dept_code)} โดย ${esc(r.profiles?.full_name)}
    ${r.status==='rejected'?'<span class="rej">ไม่อนุมัติ</span>':''}
    <p>ประเภท: ${r.kind==='tool'?'เครื่องมือเครื่องใช้':'ทรัพย์สิน'}</p>
    <ol>${steps.map(k=>`<li class="${ok(k)?'ok':k===r.status?'now':''}">${ok(k)?'✓ ':''}${LABEL[k]}</li>`).join('')}</ol>
    <p>สาเหตุ: ${esc(r.reason)}<br>ช่างผู้ตรวจสอบ: ${esc(r.insp?.full_name ?? '-')}${r.inspector===r.requester?' <span class="rej">(ผู้ขอตรวจเอง)</span>':''}</p><div class="scroll">${table(r.request_items)}</div>
    ${r.approvals.sort((a,b)=>a.id-b.id).map(a=>`<div>${esc(a.profiles?.full_name)} ${a.action==='approve'?'ผ่าน':'ไม่อนุมัติ'} ${new Date(a.created_at).toLocaleDateString('th-TH')} ${esc(a.comment)}</div>`).join('')}
    ${r.photo_path?`<p>${r.photo_path.split(',').map((id,i)=>`<button data-photo="${esc(id)}">ดูรูป ${i+1}</button>`).join(' ')}</p>`:''}
    ${mine?'<input name="c" placeholder="ความเห็น (ช่างต้องใส่ทุกครั้ง ขั้นอื่นใส่เมื่อไม่อนุมัติ)"><button data-ok="1">อนุมัติ</button> <button class="no" data-ok="0">ไม่อนุมัติ</button>':''}
    ${r.status==='disposal'&&me.roles.includes('accountant')?'<select name="m"><option>ขาย</option><option>ทำลาย</option><option>บริจาค</option></select><input name="a" type="number" min="0" placeholder="ราคาขาย (ไม่มีใส่ 0)"><input name="d" type="date"><button data-dis="1">บันทึกการจำหน่าย</button>':''}
    <p><a href="fom.html?id=${r.id}">พิมพ์ใบ FOM 001 CBG</a></p>
    </article>`}).join('') || '<p>ยังไม่มีใบคำขอ</p>';
}
// คืนค่าเหตุผล หรือ null ถ้ายกเลิก
function askReason(title, text){
  const d = $('rej'), t = $('rejText');
  $('rejNo').textContent = title; t.value = text; d.returnValue = '';
  const check = () => $('rejOk').disabled = !t.value.trim();
  t.oninput = check; check();
  $('rejOk').onclick = () => d.close('ok');
  $('rejCancel').onclick = () => d.close();
  d.showModal(); t.focus();
  return new Promise(done => d.addEventListener('close', () => done(d.returnValue==='ok' ? t.value.trim() : null), {once:true}));
}
if($('list')) $('list').onclick = async e => {
  const b = e.target.closest('button'); if(!b) return;
  if(b.dataset.photo){ window.open(`https://drive.google.com/file/d/${encodeURIComponent(b.dataset.photo)}/view`,'_blank','noopener'); return; }
  const box = b.closest('article'), v = n => box.querySelector(`[name=${n}]`).value, id = Number(box.dataset.id);
  let comment = b.dataset.dis ? '' : v('c');
  if(b.dataset.ok==='0'){
    comment = await askReason(box.querySelector('strong').textContent, comment);
    if(comment===null) return;
  }
  b.disabled = true;
  const {error} = b.dataset.dis
    ? await db.rpc('dispose',{p_id:id,p_method:v('m'),p_amount:v('a')===''?null:Number(v('a')),p_date:v('d')||null})
    : await db.rpc('act',{p_id:id,p_approve:b.dataset.ok==='1',p_comment:comment});
  if(fail(error)) b.disabled = false; else load();
};

async function start(){
  const {data:{session}} = await db.auth.getSession();
  $('login').hidden = !!session; $('app').hidden = !session;
  if(!session) return;
  const {data,error} = await db.from('profiles').select('*').eq('id',session.user.id).single();
  if(fail(error)) return;
  me = data; $('sync').hidden = !me.is_admin; $('who').textContent = `${me.full_name} (${me.roles.join(', ') || 'pending'}, แผนก ${me.dept_code ?? '-'})`;
  if($('insp')){
  selfOk = (await db.rpc('can_self_inspect')).data === true;
  const t = await db.from('profiles').select('id,full_name,dept_code').contains('roles',['inspector']).order('full_name');
  if(fail(t.error)) return;
  $('insp').innerHTML = '<option value="">-- เลือกช่าง --</option>' +
    t.data.filter(x=>selfOk || x.id!==me.id).map(x=>`<option value="${x.id}">${esc(x.full_name)} (${esc(x.dept_code ?? '-')})</option>`).join('');
  }
  notes();
  load();
}
$('in').onclick = async()=>{ const {error} = await db.auth.signInWithPassword({email:$('email').value,password:$('pass').value}); if(!fail(error)) start(); };
$('sync').onclick = async()=>{
  $('sync').disabled = true;
  const {data,error} = await db.functions.invoke('sync-employees');
  $('sync').disabled = false;
  if(error){ const d = await error.context?.json?.().catch(()=>null); return fail(new Error(d?.error ?? error.message)); }
  fail(null); alert(`ซิงก์แล้ว ${data.synced} คน ปิดสถานะ ${data.deactivated} คน`); start();
};
$('out').onclick = async()=>{ await db.auth.signOut(); location.reload(); };
start();
if($('st')){ $('st').onchange = load; $('find').onchange = load; }
