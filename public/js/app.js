let user = null;
let token = localStorage.getItem('mtm_token') || null;
let selectedCrime = 'other';

function getApiBase() {
  const isNative = window.location.protocol === 'capacitor:';
  if (!isNative) return '';
  return localStorage.getItem('mercy_api_url') || 'http://192.168.11.108:4000';
}

function api(url, opts = {}) {
  const base = getApiBase();
  const fullUrl = base + url;
  const h = opts.headers || {};
  if (token) h['Authorization'] = 'Bearer ' + token;
  if (!(opts.body instanceof FormData)) h['Content-Type'] = h['Content-Type'] || 'application/json';
  return fetch(fullUrl, { ...opts, headers: h });
}

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('tab-login').onclick = () => { document.getElementById('login-form').classList.add('active'); document.getElementById('register-form').classList.remove('active'); document.getElementById('tab-login').classList.add('active'); document.getElementById('tab-register').classList.remove('active'); };
  document.getElementById('tab-register').onclick = () => { document.getElementById('register-form').classList.add('active'); document.getElementById('login-form').classList.remove('active'); document.getElementById('tab-register').classList.add('active'); document.getElementById('tab-login').classList.remove('active'); };
  document.getElementById('login-form').onsubmit = doLogin;
  document.getElementById('register-form').onsubmit = doRegister;
  document.getElementById('btn-logout').onclick = doLogout;
  document.getElementById('hamburger').onclick = () => document.getElementById('sidebar').classList.toggle('open');
  document.querySelectorAll('.sb-link').forEach(l => l.onclick = (e) => { e.preventDefault(); goTo(l.dataset.section); document.getElementById('sidebar').classList.remove('open'); });
  document.getElementById('modal-bg').onclick = closeModal;
  document.getElementById('modal-x').onclick = closeModal;
  checkAuth();
});

function toast(msg, type = 'success') {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const d = document.createElement('div');
  d.className = 'toast toast-' + type;
  d.textContent = (type === 'success' ? '✓ ' : '✕ ') + msg;
  document.getElementById('toasts').appendChild(d);
  setTimeout(() => d.remove(), 3500);
}

function fmtDate(d) { return d ? new Date(d).toLocaleDateString('en-ZA', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'N/A'; }

function show(id) { document.querySelectorAll('.sec').forEach(s => s.classList.add('hidden')); document.getElementById('sec-' + id).classList.remove('hidden'); document.querySelectorAll('.sb-link').forEach(l => l.classList.toggle('active', l.dataset.section === id)); }
function hideAll() { document.querySelectorAll('.sec').forEach(s => s.classList.add('hidden')); }

// ===== AUTH =====
async function checkAuth() {
  if (!token) return showAuth();
  try {
    const r = await api('/api/auth/me');
    if (!r.ok) throw 0;
    const d = await r.json();
    user = d.user;
    showApp();
  } catch { token = null; localStorage.removeItem('mtm_token'); showAuth(); }
}

function showAuth() { document.getElementById('auth-section').classList.remove('hidden'); document.getElementById('app-container').classList.add('hidden'); }
function showApp() {
  document.getElementById('auth-section').classList.add('hidden');
  document.getElementById('app-container').classList.remove('hidden');
  document.querySelectorAll('.det-only').forEach(e => e.style.display = user.role === 'detective' ? '' : 'none');
  goTo('dashboard');
}

async function doLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const pw = document.getElementById('login-password').value;
  try {
    const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: pw }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.message || 'Login failed');
    token = d.token; localStorage.setItem('mtm_token', token); user = d.user;
    toast('Welcome back!'); showApp();
  } catch (err) { toast(err.message, 'error'); }
}

async function doRegister(e) {
  e.preventDefault();
  const consent = document.getElementById('reg-consent').checked;
  if (!consent) { toast('You must agree to the Privacy Policy to register', 'error'); return; }
  const body = { fullName: v('reg-fullname'), email: v('reg-email'), phone: v('reg-phone'), emergencyContact: v('reg-emergency'), password: v('reg-password'), role: v('reg-role'), consent: true };
  try {
    const r = await api('/api/auth/register', { method: 'POST', body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.message || 'Failed');
    token = d.token; localStorage.setItem('mtm_token', token); user = d.user;
    toast('Account created!'); showApp();
  } catch (err) { toast(err.message, 'error'); }
}

function doLogout() { token = null; user = null; localStorage.removeItem('mtm_token'); showAuth(); }
function v(id) { return document.getElementById(id).value.trim(); }

// ===== NAVIGATION =====
const CRIMES = { murder:'🔍',gangsterism:'⚔️',robbery:'💰',assault:'👊',domestic:'🏠',drug:'💊',corruption:'🏴',other:'📋',theft:'💰',burglary:'🏠',vandalism:'🔨',fraud:'📄',cybercrime:'💻' };

function goTo(section) {
  show(section);
  const loaders = { dashboard: loadDashboard, report: loadReport, record: loadRecord, cases: loadCases, ai: loadAI, users: loadUsers, activity: loadActivity, profile: loadProfile };
  if (loaders[section]) loaders[section]();
}

// ===== DASHBOARD =====
async function loadDashboard() {
  const el = document.getElementById('sec-dashboard');
  const isDet = user.role === 'detective';
  try {
    const r = await api(isDet ? '/api/dashboard/detective' : '/api/dashboard/citizen');
    const d = await r.json();
    let html = '<h2 style="font-family:Oswald;margin-bottom:1.5rem">Dashboard</h2><div class="stats-grid">';
    if (isDet) {
      html += statCard('Total Cases', d.totalCases || 0, 'var(--blue)') + statCard('Open', d.openCases || 0, 'var(--red)') + statCard('Investigating', d.investigatingCases || 0, 'var(--yellow)') + statCard('Solved', d.solvedCases || 0, 'var(--green)') + statCard('Users', d.totalUsers || 0, 'var(--purple)') + statCard('Evidence', d.totalEvidence || 0, '#f97316');
    } else {
      html += statCard('My Cases', d.myCases || 0, 'var(--blue)') + statCard('Open', d.openCases || 0, 'var(--red)') + statCard('Evidence', d.evidenceCount || 0, 'var(--green)');
    }
    html += '</div><div class="card"><h3>Recent Activity</h3>';
    if (d.recentActivity && d.recentActivity.length) {
      html += '<div class="timeline">' + d.recentActivity.map(a => '<div class="tl-item"><div class="tl-dot"></div><div class="tl-content"><p>' + a.action + '</p><span class="tl-time">' + fmtDate(a.timestamp) + '</span></div></div>').join('') + '</div>';
    } else { html += '<div class="empty">No recent activity</div>'; }
    html += '</div>';
    el.innerHTML = html;
  } catch { el.innerHTML = '<div class="empty">Failed to load dashboard</div>'; }
}

function statCard(label, val, color) { return '<div class="stat-card" style="border-left-color:' + color + '"><div class="stat-val" style="color:' + color + '">' + val + '</div><div class="stat-lbl">' + label + '</div></div>'; }

// ===== REPORT CRIME =====
function loadReport() {
  const el = document.getElementById('sec-report');
  el.innerHTML = '<h2 style="font-family:Oswald;margin-bottom:1rem">Report a Crime</h2>' +
    '<div class="crime-grid">' + Object.entries(CRIMES).map(([k, v]) => '<div class="crime-btn" data-type="' + k + '">' + v + ' ' + k + '</div>').join('') + '</div>' +
    '<div class="card"><form id="rpt-form">' +
    '<div class="fg"><label>Title</label><input type="text" id="rpt-title" required placeholder="Brief incident title"></div>' +
    '<div class="fg"><label>Description</label><textarea id="rpt-desc" required placeholder="Describe what happened..."></textarea></div>' +
    '<div class="fg"><label>Location</label><input type="text" id="rpt-loc" required placeholder="e.g. 123 Main St, Cape Town"></div>' +
    '<div class="fg"><label>Priority</label><div class="priority-row"><label><input type="radio" name="rpt-pri" value="low"><span> Low</span></label><label><input type="radio" name="rpt-pri" value="medium" checked><span> Medium</span></label><label><input type="radio" name="rpt-pri" value="high"><span> High</span></label><label><input type="radio" name="rpt-pri" value="critical"><span> Critical</span></label></div></div>' +
    '<div class="fg"><label>GPS</label><div class="gps-row"><button type="button" class="btn btn-secondary btn-sm" id="rpt-gps">Capture Location</button><span class="gps-display" id="rpt-gps-txt">Not captured</span></div></div>' +
    '<button type="submit" class="btn btn-primary">Submit Report</button></form></div>';
  el.querySelectorAll('.crime-btn').forEach(b => b.onclick = () => { el.querySelectorAll('.crime-btn').forEach(x => x.classList.remove('selected')); b.classList.add('selected'); selectedCrime = b.dataset.type; });
  document.getElementById('rpt-gps').onclick = () => captureGPS('rpt-gps-txt');
  document.getElementById('rpt-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/cases', { method: 'POST', body: JSON.stringify({ title: v('rpt-title'), description: v('rpt-desc'), crimeType: selectedCrime, location: v('rpt-loc'), priority: document.querySelector('input[name="rpt-pri"]:checked')?.value || 'medium' }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message); toast('Report submitted!'); goTo('report');
    } catch (err) { toast(err.message, 'error'); }
  };
}

function captureGPS(spanId) {
  navigator.geolocation.getCurrentPosition(p => { document.getElementById(spanId).textContent = 'Lat: ' + p.coords.latitude.toFixed(6) + ', Lng: ' + p.coords.longitude.toFixed(6); document.getElementById(spanId).dataset.lat = p.coords.latitude; document.getElementById(spanId).dataset.lng = p.coords.longitude; toast('Location captured'); }, () => toast('Location denied', 'error'));
}

// ===== EVIDENCE =====
let stream = null, recorder = null, chunks = [], recType = null, recTimer = null, recStart = 0;

function loadRecord() {
  const el = document.getElementById('sec-record');
  el.innerHTML = '<h2 style="font-family:Oswald;margin-bottom:1rem">Record Evidence</h2><div class="card">' +
    '<div class="fg"><label>Case</label><select id="ev-case"><option value="">Select a case...</option></select></div>' +
    '<div class="rec-area"><div class="rec-box"><label>Video</label><video id="ev-video" autoplay muted playsinline style="min-height:140px"></video><br><br><button type="button" class="btn btn-secondary btn-sm" id="btn-vid">Start Video</button></div>' +
    '<div class="rec-box"><label>Audio</label><audio id="ev-audio" controls style="min-height:60px"></audio><br><br><button type="button" class="btn btn-secondary btn-sm" id="btn-aud">Start Audio</button></div></div>' +
    '<div class="rec-controls"><span class="rec-timer" id="ev-timer" style="display:none">00:00</span><span class="rec-dot" id="ev-dot" style="display:none"></span><button type="button" class="btn btn-danger btn-sm" id="btn-stop" style="display:none">Stop</button></div>' +
    '<div class="evidence-actions"><label class="btn btn-secondary btn-sm"><input type="file" id="ev-photo" accept="image/*" capture="environment" hidden> 📷 Photo</label><label class="btn btn-secondary btn-sm"><input type="file" id="ev-doc" accept=".pdf,.doc,.docx,.txt" hidden> 📄 Document</label></div>' +
    '<div class="fg"><label>Description</label><textarea id="ev-desc" placeholder="Describe the evidence..."></textarea></div>' +
    '<div class="fg"><label>Tags</label><input type="text" id="ev-tags" placeholder="suspect, vehicle, night (comma separated)"></div>' +
    '<div class="fg"><label>GPS</label><div class="gps-row"><button type="button" class="btn btn-secondary btn-sm" id="ev-gps">Capture</button><span class="gps-display" id="ev-gps-txt">Not captured</span></div></div>' +
    '<button type="button" class="btn btn-primary" id="btn-sub-ev">Submit Evidence</button></div>';
  loadCaseSelect();
  document.getElementById('btn-vid').onclick = () => startRec('video');
  document.getElementById('btn-aud').onclick = () => startRec('audio');
  document.getElementById('btn-stop').onclick = stopRec;
  document.getElementById('ev-gps').onclick = () => captureGPS('ev-gps-txt');
  document.getElementById('ev-photo').onchange = (e) => uploadFile(e.target.files[0], 'photo');
  document.getElementById('ev-doc').onchange = (e) => uploadFile(e.target.files[0], 'document');
  document.getElementById('btn-sub-ev').onclick = submitEvidence;
}

async function loadCaseSelect() {
  try { const r = await api('/api/cases'); const c = await r.json(); const s = document.getElementById('ev-case'); c.forEach(cs => { const o = document.createElement('option'); o.value = cs.id; o.textContent = cs.title + ' (' + cs.status + ')'; s.appendChild(o); }); } catch {}
}

async function startRec(type) {
  try {
    stream = await navigator.mediaDevices.getUserMedia(type === 'video' ? { video: true, audio: true } : { audio: true });
    if (type === 'video') { document.getElementById('ev-video').srcObject = stream; } else { document.getElementById('ev-audio').srcObject = stream; }
    chunks = []; recType = type;
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    recorder.onstop = () => { stream.getTracks().forEach(t => t.stop()); };
    recorder.start();
    document.getElementById('btn-stop').style.display = '';
    document.getElementById('ev-timer').style.display = '';
    document.getElementById('ev-dot').style.display = '';
    recStart = Date.now();
    recTimer = setInterval(() => { const s = Math.floor((Date.now() - recStart) / 1000); document.getElementById('ev-timer').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }, 1000);
  } catch { toast('Microphone/camera access denied', 'error'); }
}

function stopRec() {
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  clearInterval(recTimer);
  document.getElementById('btn-stop').style.display = 'none';
  document.getElementById('ev-timer').style.display = 'none';
  document.getElementById('ev-dot').style.display = 'none';
}

async function submitEvidence() {
  const caseId = document.getElementById('ev-case').value;
  if (!caseId) { toast('Select a case', 'error'); return; }
  const fd = new FormData();
  fd.append('caseId', caseId); fd.append('description', v('ev-desc')); fd.append('tags', v('ev-tags'));
  const gps = document.getElementById('ev-gps-txt');
  if (gps.dataset.lat) { fd.append('latitude', gps.dataset.lat); fd.append('longitude', gps.dataset.lng); }
  if (chunks.length) { fd.append('file', new Blob(chunks, { type: recType === 'video' ? 'video/webm' : 'audio/webm' }), recType + '.webm'); fd.append('type', recType); }
  try { const r = await api('/api/evidence', { method: 'POST', body: fd }); const d = await r.json(); if (!r.ok) throw new Error(d.message); toast('Evidence submitted!'); chunks = []; recType = null; } catch (err) { toast(err.message, 'error'); }
}

async function uploadFile(file, type) {
  const caseId = document.getElementById('ev-case').value;
  if (!caseId) { toast('Select a case first', 'error'); return; }
  const fd = new FormData(); fd.append('file', file); fd.append('caseId', caseId); fd.append('type', type); fd.append('description', v('ev-desc')); fd.append('tags', v('ev-tags'));
  try { const r = await api('/api/evidence', { method: 'POST', body: fd }); const d = await r.json(); if (!r.ok) throw new Error(d.message); toast('Uploaded!'); } catch (err) { toast(err.message, 'error'); }
}

// ===== CASES =====
async function loadCases() {
  const el = document.getElementById('sec-cases');
  try {
    const r = await api('/api/cases'); const cases = await r.json();
    el.innerHTML = '<h2 style="font-family:Oswald;margin-bottom:1rem">My Cases</h2><div class="filter-bar"><button class="filter-btn active" data-f="all">All</button><button class="filter-btn" data-f="open">Open</button><button class="filter-btn" data-f="investigating">Investigating</button><button class="filter-btn" data-f="solved">Solved</button><button class="filter-btn" data-f="closed">Closed</button></div><div id="cases-list"></div>';
    function render(list) { document.getElementById('cases-list').innerHTML = list.length ? list.map(c => '<div class="case-card"><div class="case-head"><span class="case-icon">' + (CRIMES[c.crimeType] || '📋') + '</span><div class="case-info"><h4>' + c.title + '</h4><small>' + c.crimeType + ' • ' + fmtDate(c.createdAt) + '</small></div><div><span class="badge badge-' + c.status + '">' + c.status + '</span> <span class="priority-dot priority-' + c.priority + '"></span></div></div><p class="case-desc">' + (c.description || '').substring(0, 200) + '</p><div class="case-actions"><button class="btn btn-secondary btn-sm" onclick="viewCase(\'' + c.id + '\')">Evidence</button>' + (user.role === 'detective' ? '<select class="status-select" onchange="updateCase(\'' + c.id + '\',this.value)"><option value="open"' + (c.status === 'open' ? ' selected' : '') + '>Open</option><option value="investigating"' + (c.status === 'investigating' ? ' selected' : '') + '>Investigating</option><option value="solved"' + (c.status === 'solved' ? ' selected' : '') + '>Solved</option><option value="closed"' + (c.status === 'closed' ? ' selected' : '') + '>Closed</option></select>' : '') + '</div></div>').join('') : '<div class="empty">No cases found</div>'; }
    render(cases);
    el.querySelectorAll('.filter-btn').forEach(b => b.onclick = () => { el.querySelectorAll('.filter-btn').forEach(x => x.classList.remove('active')); b.classList.add('active'); const f = b.dataset.f; render(f === 'all' ? cases : cases.filter(c => c.status === f)); });
  } catch { el.innerHTML = '<div class="empty">Failed to load cases</div>'; }
}

async function viewCase(id) {
  try {
    const r = await api('/api/cases/' + id); const d = await r.json(); const c = d.case; const ev = d.evidence || [];
    const el = document.getElementById('sec-cases');
    el.innerHTML = '<h2 style="font-family:Oswald;margin-bottom:1rem">' + (CRIMES[c.crimeType] || '📋') + ' ' + c.title + '</h2><button class="btn btn-secondary btn-sm" onclick="loadCases()" style="margin-bottom:1rem">← Back</button><div class="card"><p>' + c.description + '</p><br><span class="badge badge-' + c.status + '">' + c.status + '</span></div><div class="card"><h3>Evidence (' + ev.length + ')</h3>' + (ev.length ? '<div class="ev-grid">' + ev.map(e => '<div class="ev-card" onclick=\'viewEvidence(' + JSON.stringify(e) + ')\'><div class="ev-icon">' + (e.type === 'video' ? '🎬' : e.type === 'audio' ? '🎙️' : e.type === 'photo' ? '📷' : '📄') + '</div><p>' + (e.description || 'No description') + '</p><small>' + fmtDate(e.createdAt) + '</small></div>').join('') + '</div>' : '<div class="empty">No evidence yet</div>') + '</div>';
  } catch { toast('Failed to load case', 'error'); }
}

function viewEvidence(e) {
  let media = '';
  if (e.type === 'video' && e.fileUrl) media = '<video src="' + e.fileUrl + '" controls style="width:100%;border-radius:8px"></video>';
  else if (e.type === 'audio' && e.fileUrl) media = '<audio src="' + e.fileUrl + '" controls style="width:100%"></audio>';
  else if (e.type === 'photo' && e.fileUrl) media = '<img src="' + e.fileUrl + '" style="width:100%;border-radius:8px">';
  else media = '<div class="empty">No media</div>';
  document.getElementById('modal-body').innerHTML = media + '<div style="margin-top:1rem"><p><strong>Description:</strong> ' + (e.description || 'N/A') + '</p><p><strong>Date:</strong> ' + fmtDate(e.createdAt) + '</p><p><strong>Tags:</strong> ' + (e.tags || 'None') + '</p></div>';
  document.getElementById('modal').classList.remove('hidden');
}

async function updateCase(id, status) {
  try { await api('/api/cases/' + id, { method: 'PUT', body: JSON.stringify({ status }) }); toast('Updated'); } catch { toast('Failed', 'error'); }
}

function closeModal() { document.getElementById('modal').classList.add('hidden'); }

// ===== AI =====
function loadAI() {
  const el = document.getElementById('sec-ai');
  el.innerHTML = '<h2 style="font-family:Oswald;margin-bottom:1rem">AI Investigator</h2><div class="card">' +
    '<div class="fg"><label>Search</label><input type="text" id="ai-q" placeholder="Search cases, evidence, suspects..."></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem"><div class="fg"><label>Crime Type</label><select id="ai-crime"><option value="">All</option>' + Object.keys(CRIMES).map(k => '<option value="' + k + '">' + k + '</option>').join('') + '</select></div><div class="fg"><label>Status</label><select id="ai-stat"><option value="">All</option><option value="open">Open</option><option value="investigating">Investigating</option><option value="solved">Solved</option></select></div><div class="fg"><label>Date From</label><input type="date" id="ai-from"></div><div class="fg"><label>Date To</label><input type="date" id="ai-to"></div></div>' +
    '<div class="fg"><label>Location</label><input type="text" id="ai-loc" placeholder="Filter by location"></div>' +
    '<div class="fg"><label>Keywords</label><input type="text" id="ai-keys" placeholder="blue car, mask, 10pm"></div>' +
    '<button class="btn btn-primary" id="btn-ai">🔍 Search</button></div><div id="ai-results"></div>';
  document.getElementById('btn-ai').onclick = doAISearch;
}

async function doAISearch() {
  const el = document.getElementById('ai-results');
  el.innerHTML = '<div style="text-align:center;padding:2rem"><div class="spinner"></div></div>';
  try {
    const r = await api('/api/ai/search', { method: 'POST', body: JSON.stringify({ query: v('ai-q'), crimeType: v('ai-crime'), dateFrom: v('ai-from'), dateTo: v('ai-to'), status: v('ai-stat'), location: v('ai-loc'), keywords: v('ai-keys') }) });
    const d = await r.json();
    if (!d.results || !d.results.length) { el.innerHTML = '<div class="empty">No results found</div>'; return; }
    el.innerHTML = d.results.map(r => {
      const conf = r.confidence || 0; const col = conf > 70 ? 'var(--green)' : conf > 40 ? 'var(--yellow)' : 'var(--red)';
      return '<div class="ai-result"><h4>' + (CRIMES[r.crimeType] || '📋') + ' ' + r.title + '</h4><div class="confidence-bar"><div class="confidence-fill" style="width:' + conf + '%;background:' + col + '"></div></div><small>' + conf + '% match</small><p class="ai-reason">' + (r.reasoning || '') + '</p><span class="badge badge-' + r.status + '">' + r.status + '</span>' + (r.crossReferenced?.length ? '<div class="cross-ref"><h5>Cross-Referenced</h5>' + r.crossReferenced.map(c => '<div class="cross-item">' + c.title + ' — ' + c.matchReason + '</div>').join('') + '</div>' : '') + '</div>';
    }).join('');
  } catch (err) { el.innerHTML = '<div class="empty">Search failed: ' + err.message + '</div>'; }
}

// ===== USERS =====
async function loadUsers() {
  const el = document.getElementById('sec-users');
  try {
    const r = await api('/api/users/registered'); const users = await r.json();
    el.innerHTML = '<h2 style="font-family:Oswald;margin-bottom:1rem">Registered Users</h2><div class="fg"><input type="text" id="usr-q" placeholder="Search users..."></div><div class="tbl-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Joined</th></tr></thead><tbody id="usr-tbody"></tbody></table></div>';
    function render(list) { document.getElementById('usr-tbody').innerHTML = list.map(u => '<tr><td>' + u.fullName + '</td><td>' + u.email + '</td><td>' + u.phone + '</td><td><span class="badge badge-' + u.role + '">' + u.role + '</span></td><td>' + fmtDate(u.createdAt) + '</td></tr>').join(''); }
    render(users);
    document.getElementById('usr-q').oninput = (e) => { const q = e.target.value.toLowerCase(); render(users.filter(u => (u.fullName + u.email + u.phone).toLowerCase().includes(q))); };
  } catch { el.innerHTML = '<div class="empty">Failed to load users</div>'; }
}

// ===== ACTIVITY =====
async function loadActivity() {
  const el = document.getElementById('sec-activity');
  try {
    const r = await api('/api/activity'); const logs = await r.json();
    el.innerHTML = '<h2 style="font-family:Oswald;margin-bottom:1rem">Activity Log</h2>' + (logs.length ? '<div class="timeline">' + logs.map(l => '<div class="tl-item"><div class="tl-dot"></div><div class="tl-content"><p>' + l.action + '</p><span class="tl-time">' + fmtDate(l.timestamp) + '</span></div></div>').join('') + '</div>' : '<div class="empty">No activity</div>');
  } catch { el.innerHTML = '<div class="empty">Failed to load</div>'; }
}

// ===== PROFILE =====
function loadProfile() {
  if (!user) return;
  const el = document.getElementById('sec-profile');
  el.innerHTML = '<h2 style="font-family:Oswald;margin-bottom:1rem">Profile</h2><div class="card profile-header"><div class="profile-avatar">' + (user.fullName || '?').charAt(0).toUpperCase() + '</div><h3>' + (user.fullName || '') + '</h3><p style="color:var(--txt2)">' + user.email + '</p><br><span class="badge badge-' + user.role + '">' + user.role + '</span></div><div style="background:rgba(233,69,96,0.1);border:1px solid rgba(233,69,96,0.3);border-radius:8px;padding:0.6rem;margin-bottom:1rem;font-size:0.8rem;color:var(--txt2);text-align:center"><strong style="color:var(--red)">Community Platform</strong> — Not affiliated with SAPS or any government agency</div><div class="card"><h3>Edit Profile</h3><form id="prof-form"><div class="fg"><label>Name</label><input type="text" id="pf-name" value="' + (user.fullName || '') + '"></div><div class="fg"><label>Phone</label><input type="tel" id="pf-phone" value="' + (user.phone || '') + '"></div><div class="fg"><label>Emergency Contact</label><input type="text" id="pf-emg" value="' + (user.emergencyContact || '') + '"></div><button type="submit" class="btn btn-primary">Save</button></form></div><div class="card" style="border:1px solid rgba(233,69,96,0.3)"><h3 style="color:var(--red)">Your Data Rights (POPIA)</h3><p style="color:var(--txt2);font-size:0.9rem;line-height:1.6;margin-bottom:1rem">Under the Protection of Personal Information Act, you have the right to access and delete your data.</p><button class="btn btn-secondary" id="btn-export-data" style="margin-right:0.5rem">📥 Export My Data</button><button class="btn btn-danger" id="btn-delete-account">🗑 Delete My Account</button></div>';
  document.getElementById('prof-form').onsubmit = async (e) => { e.preventDefault(); try { await api('/api/auth/me', { method: 'PUT', body: JSON.stringify({ fullName: v('pf-name'), phone: v('pf-phone'), emergencyContact: v('pf-emg') }) }); toast('Profile updated'); } catch { toast('Failed', 'error'); } };
  document.getElementById('btn-export-data').onclick = exportData;
  document.getElementById('btn-delete-account').onclick = requestDeleteAccount;
}

async function exportData() {
  try {
    const r = await api('/api/auth/export-data');
    if (!r.ok) throw new Error('Export failed');
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'mercy-data-export.json'; a.click();
    URL.revokeObjectURL(url);
    toast('Data exported successfully');
  } catch (err) { toast(err.message, 'error'); }
}

function requestDeleteAccount() {
  document.getElementById('modal-body').innerHTML = '<h3 style="color:var(--red);font-family:Oswald;margin-bottom:1rem">⚠️ Delete Account</h3><p style="color:var(--txt2);margin-bottom:1rem">This will <strong style="color:var(--red)">permanently delete</strong> all your data including:</p><ul style="color:var(--txt2);font-size:0.9rem;padding-left:1.5rem;margin-bottom:1.5rem"><li>Your profile and personal information</li><li>All cases you reported</li><li>All evidence you uploaded (files will be deleted)</li><li>All activity history</li></ul><p style="color:var(--txt2);margin-bottom:1rem">This action cannot be undone.</p><div class="fg"><label style="color:var(--txt)">Enter your password to confirm</label><input type="password" id="del-password" required placeholder="Your password"></div><button class="btn btn-danger" id="btn-confirm-delete" style="width:100%">Permanently Delete My Account</button>';
  document.getElementById('modal').classList.remove('hidden');
  document.getElementById('btn-confirm-delete').onclick = async () => {
    const pw = document.getElementById('del-password').value;
    if (!pw) { toast('Password is required', 'error'); return; }
    try {
      const r = await api('/api/auth/delete-account', { method: 'DELETE', body: JSON.stringify({ password: pw }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed');
      toast('Account deleted permanently');
      token = null; user = null; localStorage.removeItem('mtm_token');
      closeModal(); showAuth();
    } catch (err) { toast(err.message, 'error'); }
  };
}
