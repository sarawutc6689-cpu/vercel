const db = supabase.createClient(CONFIG.SUPABASE_URL,CONFIG.ANON_KEY);
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ST = {inspector:'รอช่างตรวจ',manager:'รอผู้จัดการ',accountant:'รอบัญชี',acc_manager:'รอผู้จัดการบัญชี',approver:'รอผู้บริหาร',disposal:'รอจำหน่าย',done:'จำหน่ายแล้ว',rejected:'ไม่อนุมัติ'};
const day = d => d ? new Date(d).toLocaleDateString('th-TH') : '';
const baht = n => Number(n||0).toLocaleString('th-TH',{minimumFractionDigits:2});
let all = [], rows = [], acc = false;

function show(){
  const s=$('st').value, f=$('from').value, t=$('to').value;
  const list = all.filter(r=>{ const d=new Date(r.created_at).toLocaleDateString('en-CA');
    return (!s||r.status===s) && (!f||d>=f) && (!t||d<=t); });
  rows = [['เลขที่','วันที่ขอ','ผู้ขอ','แผนก','รหัสสินทรัพย์','รายการ','สถานะ','วันที่จำหน่าย',...(acc?['ราคาทุน']:[])],
    ...list.flatMap(r=>r.request_items.map(i=>[r.doc_no,day(r.created_at),r.profiles?.full_name,r.dept_code,i.asset_no,i.description,ST[r.status],day(r.disposal_date),...(acc?[Number(i.cost||0)]:[])]))];
  const card = (k,v) => `<div><small>${k}</small><b>${v}</b></div>`;
  $('stats').innerHTML = card('ใบคำขอ',list.length) + card('รายการสินทรัพย์',rows.length-1)
    + card('ระหว่างดำเนินการ',list.filter(r=>!['done','rejected'].includes(r.status)).length)
    + card('จำหน่ายแล้ว',list.filter(r=>r.status==='done').length) + card('ไม่อนุมัติ',list.filter(r=>r.status==='rejected').length)
    + (acc ? card('ราคาทุนรวม (ไม่รวมใบไม่อนุมัติ)', baht(list.filter(r=>r.status!=='rejected').flatMap(r=>r.request_items).reduce((a,i)=>a+Number(i.cost||0),0))) : '');
  $('tb').innerHTML = rows.map((r,n)=>`<tr>${r.map(c=>n?`<td>${esc(c)}</td>`:`<th>${esc(c)}</th>`).join('')}</tr>`).join('');
}
$('csv').onclick = () => {
  // นำหน้า ' กันข้อความถูกตีความเป็นสูตรใน Excel
  const cell = v => { let s=String(v??''); if(typeof v==='string' && /^[=+\-@]/.test(s)) s="'"+s; return `"${s.replace(/"/g,'""')}"`; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv'}));
  a.download = 'asset-disposal-report.csv'; a.click(); URL.revokeObjectURL(a.href);
};
$('print').onclick = () => window.print();
['from','to','st'].forEach(id => $(id).onchange = show);
$('st').insertAdjacentHTML('beforeend', Object.entries(ST).map(([k,v])=>`<option value="${k}">${v}</option>`).join(''));
(async()=>{
  const {data:{session}} = await db.auth.getSession();
  if(!session) return location.replace('./');
  const me = await db.from('profiles').select('roles').eq('id',session.user.id).single();
  if(me.error) return $('msg').textContent = me.error.message;
  acc = me.data.roles.some(x => x==='accountant' || x==='acc_manager');
  const q = await db.from('requests').select('id,doc_no,created_at,status,dept_code,disposal_date,profiles!requests_requester_fkey(full_name),request_items(asset_no,description)').order('id',{ascending:false}).limit(1000);
  if(q.error) return $('msg').textContent = q.error.message;
  all = q.data;
  if(acc && all.length){
    const c = await db.rpc('item_costs',{p_ids:all.map(r=>r.id)});
    if(c.error) return $('msg').textContent = c.error.message;
    const m = new Map(c.data.map(x=>[x.request_id+'|'+x.asset_no,x.cost]));
    all.forEach(r=>r.request_items.forEach(i=>i.cost=m.get(r.id+'|'+i.asset_no)));
  }
  show();
})();
