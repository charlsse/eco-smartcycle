'use strict';
const $ = id => document.getElementById(id);
let csrf = '', tab = 'overview', page = 1, total = 0, rows = [], editing = null, generation = 0;
const names = {overview:'Community overview',residents:'Resident management',devices:'Device access',transactions:'Recycling transactions',maintenance:'Kiosk maintenance',audit:'Audit log'};
const descriptions = {overview:'Every contribution moves your community forward.',residents:'Review registrations and manage community access.',devices:'Manage which registered machines can access the central authority.',transactions:'Trace recycling contributions and Eco-Points.',maintenance:'Protected live sensor readings and operator recovery guidance.',audit:'A durable record of account activity and administrative changes.'};
const number = v => Number(v || 0).toLocaleString();
const date = v => v ? new Date(v).toLocaleString() : '—';
const escape = v => String(v ?? '—').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const badge = v => `<span class="badge ${/^[a-z]+$/.test(v) ? v : ''}">${escape(v)}</span>`;
function message(text, error = false) { $('message').textContent = text; $('message').className = error ? 'error' : ''; }
async function api(path, method = 'GET', body) {
  const response = await fetch('/admin-api/' + path, {method, credentials:'same-origin', headers:{Accept:'application/json', ...(body ? {'Content-Type':'application/json','X-CSRF-TOKEN':csrf} : {})}, ...(body ? {body:JSON.stringify(body)} : {})});
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401) showSession(null);
    throw Error(data.error?.message || data.message || Object.values(data.errors || {}).flat().join(' ') || 'The request could not be completed.');
  }
  if (data.csrfToken) csrf = data.csrfToken;
  return data;
}
function showSession(admin) {
  $('login').hidden = !!admin; $('app').hidden = !admin;
  if (admin) $('identity').textContent = admin.email;
  else { generation++; $('records').replaceChildren(); $('stats').replaceChildren(); $('edit-dialog').close(); }
}
function renderStats(s) {
  $('stats').innerHTML = [[ 'Material collected', `${(Number(s.grams)/1000).toLocaleString(undefined,{maximumFractionDigits:2})} kg`, `${number(s.deposits)} recorded contributions` ], ['Community residents',number(s.residents),`${number(s.pending)} awaiting approval`],['Enabled devices',number(s.devices),'Registered central API clients'],['Confirmed Eco-Points',number(s.points),'Confirmed central ledger']].map(([label,value,help]) => `<article class="stat"><div class="stat-label">${label}</div><strong>${value}</strong><p>${help}</p></article>`).join('');
}
function table(headers, body) {
  return `<div class="table-scroll"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}
async function load() {
  const request = ++generation;
  $('refresh').disabled = true;
  $('records').innerHTML = '<div class="empty">Loading records…</div>';
  $('pagination').hidden = true;
  try {
    if (tab === 'maintenance') {
      if (!['127.0.0.1','localhost','[::1]'].includes(location.hostname)) {
        $('records').textContent = 'Live hardware maintenance is available only on the kiosk computer. Hosted administration does not connect to sensors or operate actuators.';
        return;
      }
      const data = await api('maintenance');
      if (request !== generation) return;
      const h = data.hardware || {};
      $('records').innerHTML = table(['CHECK','LIVE READING'], Object.entries({Connection:h.connection,Calibration:h.calibrated?'Reviewed':'Required',Fault:h.fault || 'None',IR:h.presence===true?'Blocked':h.presence===false?'Clear':'Unavailable','HX711 raw':h.raw ?? 'Unavailable','Weight (g)':h.weightGrams ?? 'Unavailable','Passage distance (cm)':h.distanceCm ?? 'Unavailable',Passage:h.passage ?? 'Unavailable'}).map(([label,value])=>`<tr><td>${escape(label)}</td><td>${escape(value)}</td></tr>`).join('')) + '<p>Keep servo power disconnected. Use Refresh for current readings. For an interrupted session, inspect the opening and scale, clear the ultrasonic path, then use the existing reviewed recovery command in the local project terminal:</p><code>cd apps/local-api<br>../../.tools/php/php.exe artisan smartcycle:serial-end kiosk-development --opening-reviewed --actuator-disconnected</code><p>Do not reset while a bottle is present. Transaction records are retained. A confirmed deposit requires normal completion and reconciliation.</p>';
      return;
    }
    const data = await api(`data?tab=${tab}&page=${page}&search=${encodeURIComponent($('search').value)}`);
    if (request !== generation) return;
    renderStats(data.stats); rows = data.rows || []; total = data.total || 0;
    $('updated').textContent = 'Updated ' + new Date().toLocaleTimeString();
    if (tab === 'overview') {
      const max = Math.max(1,...data.trend.map(d=>Number(d.deposits)));
      $('records').innerHTML = data.trend.length ? `<div class="chart">${data.trend.map(d=>`<div class="chart-row"><span>${escape(d.day)}</span><meter class="activity-meter" min="0" max="${max}" value="${Number(d.deposits)}" aria-label="${number(d.deposits)} contributions"></meter><span>${number(d.deposits)} · ${number(d.kg)} kg</span></div>`).join('')}</div><div class="activity-foot">Most recent 7 days with recorded activity · Dates in UTC</div>` : '<div class="empty"><b>A fresh start for your community</b>Recycling activity will appear here after the first recorded contribution.</div>';
    } else if (!rows.length) $('records').innerHTML = '<div class="empty"><b>No records found</b>Try another search, or check back after activity is recorded.</div>';
    else if (tab === 'residents') $('records').innerHTML = table(['RESIDENT','MOBILE','STATUS','ECO-POINTS','JOINED','ACTION'],rows.map((r,i)=>`<tr><td>${escape(r.name)}<small>${escape(r.email)}</small></td><td>${escape(r.mobile)}<small>${r.mobile_verified_at?'Mobile verified':'Mobile unverified'}</small></td><td>${badge(r.status)}</td><td>${number(r.points)}</td><td>${escape(date(r.created_at))}</td><td><button class="secondary" data-edit="${i}">Manage</button></td></tr>`).join(''));
    else if (tab === 'devices') $('records').innerHTML = table(['DEVICE ID','ACCESS','ACTION'],rows.map((r,i)=>`<tr><td>${escape(r.id)}</td><td>${badge(Number(r.enabled)?'enabled':'disabled')}</td><td><button class="secondary" data-edit="${i}">Manage access</button></td></tr>`).join(''));
    else if (tab === 'transactions') $('records').innerHTML = table(['TRANSACTION','RESIDENT','DEVICE','WEIGHT','POINTS','STATUS','DATE'],rows.map(r=>`<tr><td title="${escape(r.id)}">${escape(r.id)}</td><td>${escape(r.resident)}<small>${escape(r.resident_id)}</small></td><td>${escape(r.device_id)}</td><td>${number(r.weight_grams)} g</td><td>${r.points===null?'—':number(r.points)}</td><td>${badge(r.status)}</td><td>${escape(date(Number(r.occurred_at)))}</td></tr>`).join(''));
    else $('records').innerHTML = table(['TIME','ACTOR','ACTION','SUBJECT'],rows.map(r=>`<tr><td>${escape(date(r.created_at))}</td><td>${escape(r.actor)}</td><td title="${escape(r.action)}">${escape(r.action)}</td><td>${escape(r.subject)}</td></tr>`).join(''));
    $('pagination').hidden = tab === 'overview';
    $('page-info').textContent = `${number(total)} records · Page ${page} of ${Math.max(1,Math.ceil(total/25))}`;
    $('previous').disabled = page <= 1; $('next').disabled = page*25 >= total;
  } catch (error) { if (request === generation) { message(error.message,true); $('records').innerHTML='<div class="empty">Unable to load records. Use Refresh to try again.</div>'; } }
  finally { if (request === generation) $('refresh').disabled = false; }
}
function navigate(next) {
  tab = next; page = 1; $('search').value = ''; message('');
  document.querySelectorAll('[data-tab]').forEach(el=>{el.classList.toggle('active',el.dataset.tab===tab);el.setAttribute('aria-current',el.dataset.tab===tab?'page':'false');});
  $('page-title').textContent=names[tab]; $('page-description').textContent=descriptions[tab];
  $('breadcrumb').textContent=tab[0].toUpperCase()+tab.slice(1);
  $('section-title').textContent=tab==='overview'?'Recycling activity':names[tab];
  $('section-description').textContent=tab==='overview'?'Recorded contributions across your community.':'Search records and review current status.';
  $('tools').hidden=tab==='overview'; $('export').hidden=tab!=='transactions';
  load();
}
document.querySelectorAll('[data-tab]').forEach(el=>el.addEventListener('click',()=>navigate(el.dataset.tab)));
$('login-form').addEventListener('submit',async event=>{
  event.preventDefault(); const button=event.currentTarget.querySelector('button'); button.disabled=true; $('login-error').textContent='';
  try { const fields=new FormData(event.currentTarget); const data=await api('login','POST',{email:fields.get('email'),password:fields.get('password')}); $('login-form').reset(); showSession(data.admin); navigate('overview'); }
  catch(error){$('login-error').textContent=error.message;} finally{button.disabled=false;}
});
$('logout').addEventListener('click',async()=>{try{await api('logout','POST',{});showSession(null);}catch(error){message(error.message,true);}});
$('refresh').addEventListener('click',load);
$('search-form').addEventListener('submit',event=>{event.preventDefault();page=1;load();});
$('previous').addEventListener('click',()=>{if(page>1){page--;load();}});
$('next').addEventListener('click',()=>{if(page*25<total){page++;load();}});
$('records').addEventListener('click',event=>{
  const button=event.target.closest('[data-edit]'); if(!button)return;
  editing={...rows[Number(button.dataset.edit)],kind:tab};
  $('edit-title').textContent=tab==='residents'?'Manage resident':'Manage device access';
  $('edit-subtitle').textContent=editing.name||editing.id;
  $('status-label').hidden=tab!=='residents';$('enabled-label').hidden=tab!=='devices';
  $('status').value=editing.status||'pending';$('enabled').value=String(editing.enabled??1);
  $('reason').value='';$('edit-error').textContent='';$('edit-dialog').showModal();
});
$('cancel-edit').addEventListener('click',()=>$('edit-dialog').close());
$('edit-form').addEventListener('submit',async event=>{
  event.preventDefault(); if(!editing)return; $('save-edit').disabled=true;
  try{await api(`${editing.kind}/${encodeURIComponent(editing.id)}`,'PATCH',{reason:$('reason').value,...(editing.kind==='residents'?{status:$('status').value}:{enabled:$('enabled').value==='1'})});$('edit-dialog').close();message('Access updated. The change has been recorded in the audit log.');await load();}
  catch(error){$('edit-error').textContent=error.message;}finally{$('save-edit').disabled=false;}
});
api('session').then(data=>{showSession(data.admin);if(data.admin)navigate('overview');}).catch(error=>{showSession(null);$('login-error').textContent=error.message;});
