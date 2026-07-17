let currentUser = null;
let authToken = localStorage.getItem('mercy_token') || null;
let activeRecording = null;
let recordingInterval = null;
let recordingStartTime = null;
let caseCache = null;

document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initMobileMenu();
  initReportForm();
  initEvidenceForm();
  initAIForm();
  initProfileForm();
  checkAuth();
});

function apiCall(url, options = {}) {
  const headers = options.headers || {};
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }

  return fetch(url, { ...options, headers });
}

function showToast(message, type = 'success') {
  const existing = document.querySelector('.toast-notification');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = `toast-notification toast-${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${type === 'success' ? '✓' : '✕'}</span>
    <span class="toast-message">${message}</span>
  `;
  toast.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    z-index: 10000;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 20px;
    border-radius: 8px;
    color: #fff;
    font-size: 14px;
    font-weight: 500;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    animation: toastIn 0.3s ease-out;
    background: ${type === 'success' ? '#22c55e' : '#ef4444'};
  `;

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'toastOut 0.3s ease-in forwards';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

function formatDate(date) {
  if (!date) return 'N/A';
  const d = new Date(date);
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function showSection(sectionId) {
  document.querySelectorAll('.app-section').forEach(s => s.classList.add('hidden'));

  const target = document.getElementById(sectionId);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.remove('active');
    if (item.dataset.section === sectionId) {
      item.classList.add('active');
    }
  });

  const loaders = {
    dashboardSection: loadDashboard,
    casesSection: loadMyCases,
    aiSection: () => requireDetective(),
    usersSection: () => { requireDetective(); loadUsers(); },
    activitySection: loadActivity,
    profileSection: loadProfile,
    evidenceSection: loadCaseDropdown
  };

  if (loaders[sectionId]) loaders[sectionId]();
}

function requireDetective() {
  const detectiveElements = document.querySelectorAll('.detective-only');
  const isDetective = currentUser && currentUser.role === 'detective';

  detectiveElements.forEach(el => {
    el.style.display = isDetective ? '' : 'none';
  });
}

function initNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const section = item.dataset.section;
      if (section) showSection(section);

      const sidebar = document.getElementById('sidebar');
      const overlay = document.getElementById('sidebarOverlay');
      if (sidebar) sidebar.classList.remove('open');
      if (overlay) overlay.classList.add('hidden');
    });
  });
}

function initMobileMenu() {
  const hamburger = document.getElementById('hamburgerBtn');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');

  if (hamburger && sidebar) {
    hamburger.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      if (overlay) overlay.classList.toggle('hidden');
    });
  }

  if (overlay) {
    overlay.addEventListener('click', () => {
      sidebar.classList.remove('open');
      overlay.classList.add('hidden');
    });
  }
}

const CRIME_ICONS = {
  murder: '🔍',
  gangsterism: '⚔️',
  robbery: '💰',
  assault: '👊',
  domestic: '🏠',
  drug: '💊',
  corruption: '🏴',
  other: '📋'
};

function getCrimeIcon(type) {
  return CRIME_ICONS[(type || '').toLowerCase()] || '📋';
}

function getStatusBadge(status) {
  const colors = {
    open: '#f59e0b',
    investigating: '#3b82f6',
    solved: '#22c55e',
    closed: '#6b7280',
    pending: '#8b5cf6'
  };
  const bg = colors[(status || '').toLowerCase()] || '#6b7280';
  return `<span class="status-badge" style="background:${bg}">${status || 'Unknown'}</span>`;
}

function getPriorityBadge(priority) {
  const colors = {
    low: '#22c55e',
    medium: '#f59e0b',
    high: '#ef4444',
    critical: '#dc2626'
  };
  const bg = colors[(priority || '').toLowerCase()] || '#6b7280';
  return `<span class="priority-badge" style="background:${bg}">${priority || 'N/A'}</span>`;
}

async function loadDashboard() {
  if (!currentUser) return;

  const container = document.getElementById('dashboardContent');
  if (!container) return;

  container.innerHTML = '<div class="loading-spinner">Loading dashboard...</div>';

  try {
    const endpoint = currentUser.role === 'detective' ? '/api/dashboard/detective' : '/api/dashboard/citizen';
    const res = await apiCall(endpoint);
    if (!res.ok) throw new Error('Failed to load dashboard');
    const data = await res.json();

    if (currentUser.role === 'detective') {
      renderDetectiveDashboard(container, data);
    } else {
      renderCitizenDashboard(container, data);
    }
  } catch (err) {
    container.innerHTML = `<div class="error-state">Failed to load dashboard: ${err.message}</div>`;
  }
}

function renderCitizenDashboard(container, data) {
  container.innerHTML = `
    <div class="dashboard-header">
      <h2>Welcome back, ${currentUser.name}</h2>
      <p class="dashboard-subtitle">Report crimes, track cases, and help keep your community safe.</p>
    </div>
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon">📋</div>
        <div class="stat-value">${data.totalCases || 0}</div>
        <div class="stat-label">My Reports</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">🔍</div>
        <div class="stat-value">${data.openCases || 0}</div>
        <div class="stat-label">Open Cases</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">✅</div>
        <div class="stat-value">${data.solvedCases || 0}</div>
        <div class="stat-label">Solved</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">📎</div>
        <div class="stat-value">${data.totalEvidence || 0}</div>
        <div class="stat-label">Evidence Submitted</div>
      </div>
    </div>
    ${data.recentCases && data.recentCases.length > 0 ? `
    <div class="dashboard-section">
      <h3>Recent Cases</h3>
      <div class="recent-cases-list">
        ${data.recentCases.map(c => `
          <div class="recent-case-item" onclick="showSection('casesSection')">
            <span class="case-crime-icon">${getCrimeIcon(c.crimeType)}</span>
            <div class="case-info">
              <strong>${escapeHTML(c.title)}</strong>
              <span class="case-date">${formatDate(c.createdAt)}</span>
            </div>
            ${getStatusBadge(c.status)}
          </div>
        `).join('')}
      </div>
    </div>
    ` : ''}
  `;
}

function renderDetectiveDashboard(container, data) {
  const totalCases = data.totalCases || 0;
  const breakdown = data.statusBreakdown || {};
  const priorities = data.priorityBreakdown || {};
  const maxPriority = Math.max(...Object.values(priorities), 1);

  container.innerHTML = `
    <div class="dashboard-header">
      <h2>Detective Dashboard</h2>
      <p class="dashboard-subtitle">Investigate cases and manage evidence for ${currentUser.name}</p>
    </div>
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon">📋</div>
        <div class="stat-value">${totalCases}</div>
        <div class="stat-label">Total Cases</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">🔍</div>
        <div class="stat-value">${breakdown.investigating || 0}</div>
        <div class="stat-label">Investigating</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">✅</div>
        <div class="stat-value">${breakdown.solved || 0}</div>
        <div class="stat-label">Solved</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">⏳</div>
        <div class="stat-value">${breakdown.open || 0}</div>
        <div class="stat-label">Pending Action</div>
      </div>
    </div>
    <div class="dashboard-row">
      <div class="dashboard-section half">
        <h3>Case Status Breakdown</h3>
        <div class="status-breakdown">
          ${Object.entries(breakdown).map(([status, count]) => `
            <div class="breakdown-row">
              <span class="breakdown-label">${status}</span>
              <div class="breakdown-bar-container">
                <div class="breakdown-bar" style="width:${totalCases > 0 ? (count / totalCases * 100) : 0}%;background:${getStatusBarColor(status)}"></div>
              </div>
              <span class="breakdown-count">${count}</span>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="dashboard-section half">
        <h3>Priority Distribution</h3>
        <div class="priority-chart">
          ${Object.entries(priorities).map(([priority, count]) => `
            <div class="chart-bar-wrapper">
              <div class="chart-bar" style="height:${maxPriority > 0 ? (count / maxPriority * 100) : 0}%;background:${getPriorityBarColor(priority)}">
                <span class="chart-bar-value">${count}</span>
              </div>
              <span class="chart-bar-label">${priority}</span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
    ${data.recentCases && data.recentCases.length > 0 ? `
    <div class="dashboard-section">
      <h3>Recent Cases Needing Attention</h3>
      <div class="recent-cases-list">
        ${data.recentCases.map(c => `
          <div class="recent-case-item" onclick="showSection('casesSection')">
            <span class="case-crime-icon">${getCrimeIcon(c.crimeType)}</span>
            <div class="case-info">
              <strong>${escapeHTML(c.title)}</strong>
              <span class="case-date">${formatDate(c.createdAt)}</span>
            </div>
            ${getStatusBadge(c.status)}
          </div>
        `).join('')}
      </div>
    </div>
    ` : ''}
  `;
}

function getStatusBarColor(status) {
  const colors = { open: '#f59e0b', investigating: '#3b82f6', solved: '#22c55e', closed: '#6b7280', pending: '#8b5cf6' };
  return colors[(status || '').toLowerCase()] || '#6b7280';
}

function getPriorityBarColor(priority) {
  const colors = { low: '#22c55e', medium: '#f59e0b', high: '#ef4444', critical: '#dc2626' };
  return colors[(priority || '').toLowerCase()] || '#6b7280';
}

function initReportForm() {
  const form = document.getElementById('reportCaseForm');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await submitCase();
  });
}

function getGPSLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser'));
      return;
    }

    const statusEl = document.getElementById('gpsStatus');
    if (statusEl) statusEl.textContent = 'Acquiring location...';

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const latEl = document.getElementById('caseLatitude');
        const lngEl = document.getElementById('caseLongitude');
        if (latEl) latEl.value = latitude.toFixed(6);
        if (lngEl) lngEl.value = longitude.toFixed(6);
        if (statusEl) statusEl.textContent = `Location acquired: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        resolve({ latitude, longitude });
      },
      (error) => {
        let msg = 'Unable to retrieve location';
        switch (error.code) {
          case error.PERMISSION_DENIED:
            msg = 'Location permission denied. Please enable location access.';
            break;
          case error.POSITION_UNAVAILABLE:
            msg = 'Location information unavailable.';
            break;
          case error.TIMEOUT:
            msg = 'Location request timed out.';
            break;
        }
        if (statusEl) statusEl.textContent = msg;
        reject(new Error(msg));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  });
}

async function submitCase() {
  const title = document.getElementById('caseTitle')?.value.trim();
  const description = document.getElementById('caseDescription')?.value.trim();
  const crimeType = document.getElementById('caseCrimeType')?.value;
  const priority = document.getElementById('casePriority')?.value;
  const location = document.getElementById('caseLocation')?.value.trim();
  const latitude = document.getElementById('caseLatitude')?.value;
  const longitude = document.getElementById('caseLongitude')?.value;

  if (!title || !description || !crimeType || !priority) {
    showToast('Please fill in all required fields', 'error');
    return;
  }

  const submitBtn = document.getElementById('submitCaseBtn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting...';
  }

  try {
    const res = await apiCall('/api/cases', {
      method: 'POST',
      body: JSON.stringify({
        title,
        description,
        crimeType,
        priority,
        location: location || '',
        latitude: latitude ? parseFloat(latitude) : undefined,
        longitude: longitude ? parseFloat(longitude) : undefined
      })
    });

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || 'Failed to submit case');
    }

    showToast('Case reported successfully! Law enforcement will be notified.', 'success');
    document.getElementById('reportCaseForm')?.reset();
    const gpsStatus = document.getElementById('gpsStatus');
    if (gpsStatus) gpsStatus.textContent = '';
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Report';
    }
  }
}

function initEvidenceForm() {
  const form = document.getElementById('evidenceForm');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await submitEvidence();
  });

  const videoPreview = document.getElementById('videoPreview');
  const audioPreview = document.getElementById('audioPreview');
  if (videoPreview) videoPreview.onloadedmetadata = () => videoPreview.play();
  if (audioPreview) audioPreview.onloadedmetadata = () => audioPreview.play();
}

let mediaChunks = [];
let mediaRecorder = null;
let currentStream = null;

async function startVideoRecording() {
  try {
    currentStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    const preview = document.getElementById('videoPreview');
    if (preview) {
      preview.srcObject = currentStream;
      preview.style.display = 'block';
    }
    mediaChunks = [];
    mediaRecorder = new MediaRecorder(currentStream, { mimeType: getSupportedMimeType('video') });

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) mediaChunks.push(e.data);
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(mediaChunks, { type: mediaRecorder.mimeType });
      attachBlobToForm(blob, 'video');
    };

    mediaRecorder.start();
    activeRecording = 'video';
    startRecordingTimer();
    updateRecordingUI(true, 'Recording Video');
    showToast('Video recording started', 'success');
  } catch (err) {
    showToast('Could not access camera/microphone: ' + err.message, 'error');
  }
}

async function startAudioRecording() {
  try {
    currentStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const preview = document.getElementById('audioPreview');
    if (preview) {
      preview.srcObject = currentStream;
      preview.style.display = 'block';
    }
    mediaChunks = [];
    mediaRecorder = new MediaRecorder(currentStream, { mimeType: getSupportedMimeType('audio') });

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) mediaChunks.push(e.data);
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(mediaChunks, { type: mediaRecorder.mimeType });
      attachBlobToForm(blob, 'audio');
    };

    mediaRecorder.start();
    activeRecording = 'audio';
    startRecordingTimer();
    updateRecordingUI(true, 'Recording Audio');
    showToast('Audio recording started', 'success');
  } catch (err) {
    showToast('Could not access microphone: ' + err.message, 'error');
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  }

  if (currentStream) {
    currentStream.getTracks().forEach(track => track.stop());
    currentStream = null;
  }

  const videoPreview = document.getElementById('videoPreview');
  const audioPreview = document.getElementById('audioPreview');
  if (videoPreview) { videoPreview.srcObject = null; videoPreview.style.display = 'none'; }
  if (audioPreview) { audioPreview.srcObject = null; audioPreview.style.display = 'none'; }

  activeRecording = null;
  stopRecordingTimer();
  updateRecordingUI(false, 'Recording Stopped');
  showToast('Recording saved', 'success');
}

function attachBlobToForm(blob, type) {
  const file = new File([blob], `recording_${Date.now()}.${type === 'video' ? 'webm' : 'webm'}`, { type: blob.type });
  const fileInput = document.getElementById('evidenceFile');
  if (fileInput) {
    const dt = new DataTransfer();
    dt.items.add(file);
    fileInput.files = dt.files;
    const label = document.getElementById('evidenceFileLabel');
    if (label) label.textContent = `Recording: ${file.name}`;
  }
}

function getSupportedMimeType(baseType) {
  const types = baseType === 'video'
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp3', 'audio/wav'];

  for (const type of types) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function startRecordingTimer() {
  recordingStartTime = Date.now();
  const timerEl = document.getElementById('recordingTimer');
  const dotEl = document.getElementById('recordingDot');

  if (dotEl) dotEl.classList.add('recording-active');

  recordingInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - recordingStartTime) / 1000);
    const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const secs = String(elapsed % 60).padStart(2, '0');
    if (timerEl) timerEl.textContent = `${mins}:${secs}`;
  }, 1000);
}

function stopRecordingTimer() {
  clearInterval(recordingInterval);
  recordingInterval = null;
  const timerEl = document.getElementById('recordingTimer');
  const dotEl = document.getElementById('recordingDot');
  if (timerEl) timerEl.textContent = '00:00';
  if (dotEl) dotEl.classList.remove('recording-active');
}

function updateRecordingUI(isRecording, text) {
  const statusEl = document.getElementById('recordingStatus');
  if (statusEl) statusEl.textContent = text;

  const startVidBtn = document.getElementById('startVideoBtn');
  const startAudBtn = document.getElementById('startAudioBtn');
  const stopBtn = document.getElementById('stopRecordingBtn');

  if (startVidBtn) startVidBtn.disabled = isRecording;
  if (startAudBtn) startAudBtn.disabled = isRecording;
  if (stopBtn) stopBtn.disabled = !isRecording;
}

async function submitEvidence() {
  const caseId = document.getElementById('evidenceCaseId')?.value;
  const description = document.getElementById('evidenceDescription')?.value.trim();
  const tags = document.getElementById('evidenceTags')?.value.trim();
  const fileInput = document.getElementById('evidenceFile');
  const locationName = document.getElementById('evidenceLocationName')?.value.trim();

  if (!caseId) {
    showToast('Please select a case', 'error');
    return;
  }
  if (!description) {
    showToast('Please provide a description', 'error');
    return;
  }

  const formData = new FormData();
  formData.append('caseId', caseId);
  formData.append('description', description);
  if (tags) formData.append('tags', tags);
  if (locationName) formData.append('locationName', locationName);

  try {
    const coords = await getGPSLocation().catch(() => ({ latitude: null, longitude: null }));
    if (coords.latitude !== null) formData.append('latitude', coords.latitude);
    if (coords.longitude !== null) formData.append('longitude', coords.longitude);
  } catch (_) {}

  if (fileInput && fileInput.files.length > 0) {
    formData.append('file', fileInput.files[0]);
  }

  const submitBtn = document.getElementById('submitEvidenceBtn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Uploading...';
  }

  try {
    const res = await apiCall('/api/evidence', {
      method: 'POST',
      body: formData
    });

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || 'Failed to submit evidence');
    }

    showToast('Evidence submitted successfully!', 'success');
    document.getElementById('evidenceForm')?.reset();
    const fileLabel = document.getElementById('evidenceFileLabel');
    if (fileLabel) fileLabel.textContent = 'Choose file or record media';
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Evidence';
    }
  }
}

async function loadCaseDropdown() {
  const select = document.getElementById('evidenceCaseId');
  if (!select) return;

  try {
    const res = await apiCall('/api/cases');
    if (!res.ok) throw new Error('Failed to load cases');
    const data = await res.json();
    const cases = data.cases || data || [];

    select.innerHTML = '<option value="">Select a case...</option>';
    cases.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c._id || c.id;
      opt.textContent = `${getCrimeIcon(c.crimeType)} ${c.title} (${c.status})`;
      select.appendChild(opt);
    });
  } catch (err) {
    select.innerHTML = '<option value="">Failed to load cases</option>';
  }
}

function showEvidencePreview(evidence) {
  const modal = document.getElementById('evidenceModal');
  if (!modal) return;

  const body = modal.querySelector('.modal-body') || modal;
  let content = '';

  if (evidence.fileUrl || evidence.url) {
    const url = evidence.fileUrl || evidence.url;
    if (evidence.fileType === 'video' || url.match(/\.(mp4|webm|ogg)$/i)) {
      content = `<video controls class="evidence-preview-media" src="${url}"></video>`;
    } else if (evidence.fileType === 'audio' || url.match(/\.(mp3|wav|ogg|m4a)$/i)) {
      content = `<audio controls class="evidence-preview-media" src="${url}"></audio>`;
    } else if (evidence.fileType === 'image' || url.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
      content = `<img src="${url}" class="evidence-preview-media" alt="Evidence" />`;
    } else {
      content = `<a href="${url}" target="_blank" class="evidence-download-link">Download File</a>`;
    }
  }

  content += `
    <div class="evidence-details">
      <p><strong>Description:</strong> ${escapeHTML(evidence.description || 'No description')}</p>
      ${evidence.tags ? `<p><strong>Tags:</strong> ${escapeHTML(evidence.tags)}</p>` : ''}
      ${evidence.locationName ? `<p><strong>Location:</strong> ${escapeHTML(evidence.locationName)}</p>` : ''}
      <p><strong>Submitted:</strong> ${formatDate(evidence.createdAt)}</p>
    </div>
  `;

  const contentEl = body.querySelector('.modal-content') || body;
  contentEl.innerHTML = content;
  modal.classList.remove('hidden');
  modal.classList.add('modal-open');
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId || 'evidenceModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('modal-open');
    const video = modal.querySelector('video');
    const audio = modal.querySelector('audio');
    if (video) video.pause();
    if (audio) audio.pause();
  }
}

async function loadMyCases() {
  const container = document.getElementById('casesContent');
  if (!container) return;

  container.innerHTML = '<div class="loading-spinner">Loading cases...</div>';

  try {
    const res = await apiCall('/api/cases');
    if (!res.ok) throw new Error('Failed to load cases');
    const data = await res.json();
    const cases = data.cases || data || [];
    caseCache = cases;
    renderCasesList(cases);
  } catch (err) {
    container.innerHTML = `<div class="error-state">Failed to load cases: ${err.message}</div>`;
  }
}

function renderCasesList(cases) {
  const container = document.getElementById('casesContent');
  if (!container) return;

  if (!cases || cases.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">📋</span>
        <h3>No Cases Found</h3>
        <p>You haven't reported any cases yet. Start by reporting a crime.</p>
        <button class="btn btn-primary" onclick="showSection('reportSection')">Report a Crime</button>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="cases-grid">
      ${cases.map(c => `
        <div class="case-card" onclick="expandCase('${c._id || c.id}')">
          <div class="case-card-header">
            <span class="case-type-icon">${getCrimeIcon(c.crimeType)}</span>
            <div class="case-card-badges">
              ${getStatusBadge(c.status)}
              ${getPriorityBadge(c.priority)}
            </div>
          </div>
          <h3 class="case-card-title">${escapeHTML(c.title)}</h3>
          <p class="case-card-desc">${escapeHTML((c.description || '').substring(0, 120))}${(c.description || '').length > 120 ? '...' : ''}</p>
          <div class="case-card-footer">
            <span class="case-card-date">${formatDate(c.createdAt)}</span>
            <span class="case-card-type">${c.crimeType || 'Other'}</span>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

async function expandCase(caseId) {
  const modal = document.getElementById('caseDetailModal');
  if (!modal) return;

  modal.classList.remove('hidden');
  modal.classList.add('modal-open');
  const content = modal.querySelector('.modal-content') || modal;
  content.innerHTML = '<div class="loading-spinner">Loading case details...</div>';

  try {
    const res = await apiCall(`/api/cases/${caseId}`);
    if (!res.ok) throw new Error('Failed to load case');
    const data = await res.json();
    const c = data.case || data;

    let evidenceHTML = '';
    const evidenceList = c.evidence || c.evidenceItems || [];
    if (evidenceList.length > 0) {
      evidenceHTML = `
        <div class="case-evidence-section">
          <h4>Evidence (${evidenceList.length})</h4>
          <div class="evidence-grid">
            ${evidenceList.map(ev => `
              <div class="evidence-item" onclick='showEvidencePreview(${JSON.stringify(ev).replace(/'/g, "&#39;")})'>
                <span class="evidence-icon">${getEvidenceIcon(ev.fileType)}</span>
                <span class="evidence-desc">${escapeHTML((ev.description || '').substring(0, 50))}</span>
                <span class="evidence-date">${formatDate(ev.createdAt)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    let detectiveActions = '';
    if (currentUser && currentUser.role === 'detective') {
      detectiveActions = `
        <div class="detective-actions">
          <h4>Update Case Status</h4>
          <div class="status-update-form">
            <select id="caseStatusSelect">
              <option value="open" ${c.status === 'open' ? 'selected' : ''}>Open</option>
              <option value="investigating" ${c.status === 'investigating' ? 'selected' : ''}>Investigating</option>
              <option value="solved" ${c.status === 'solved' ? 'selected' : ''}>Solved</option>
              <option value="closed" ${c.status === 'closed' ? 'selected' : ''}>Closed</option>
            </select>
            <button class="btn btn-primary" onclick="updateCaseStatus('${c._id || c.id}')">Update Status</button>
          </div>
          <h4>Assign Detective</h4>
          <div class="assign-form">
            <select id="detectiveSelect"></select>
            <button class="btn btn-secondary" onclick="assignDetective('${c._id || c.id}')">Assign</button>
          </div>
        </div>
      `;
    }

    content.innerHTML = `
      <div class="case-detail">
        <div class="case-detail-header">
          <span class="case-type-icon large">${getCrimeIcon(c.crimeType)}</span>
          <div>
            <h2>${escapeHTML(c.title)}</h2>
            <div class="case-badges">
              ${getStatusBadge(c.status)}
              ${getPriorityBadge(c.priority)}
              <span class="case-type-tag">${c.crimeType || 'Other'}</span>
            </div>
          </div>
        </div>
        <div class="case-detail-body">
          <p class="case-description">${escapeHTML(c.description || '')}</p>
          ${c.location ? `<p class="case-location"><strong>Location:</strong> ${escapeHTML(c.location)}</p>` : ''}
          ${c.latitude && c.longitude ? `<p class="case-coords"><strong>Coordinates:</strong> ${c.latitude}, ${c.longitude}</p>` : ''}
          <p class="case-reporter"><strong>Reported by:</strong> ${escapeHTML(c.reporter?.name || c.reportedBy?.name || 'Anonymous')}</p>
          <p class="case-date"><strong>Date reported:</strong> ${formatDate(c.createdAt)}</p>
          ${c.assignedDetective ? `<p class="case-detective"><strong>Assigned to:</strong> ${escapeHTML(c.assignedDetective.name || 'Unassigned')}</p>` : ''}
        </div>
        ${evidenceHTML}
        ${detectiveActions}
      </div>
      <button class="modal-close-btn" onclick="closeModal('caseDetailModal')">✕</button>
    `;

    if (currentUser && currentUser.role === 'detective') {
      loadDetectiveDropdown();
    }
  } catch (err) {
    content.innerHTML = `<div class="error-state">Failed to load case: ${err.message}</div>`;
  }
}

function getEvidenceIcon(fileType) {
  const icons = {
    video: '🎬',
    audio: '🎵',
    image: '🖼️',
    document: '📄'
  };
  return icons[(fileType || '').toLowerCase()] || '📎';
}

async function loadDetectiveDropdown() {
  const select = document.getElementById('detectiveSelect');
  if (!select) return;

  try {
    const res = await apiCall('/api/users/registered');
    if (!res.ok) throw new Error('Failed to load detectives');
    const data = await res.json();
    const users = data.users || data || [];
    const detectives = users.filter(u => u.role === 'detective');

    select.innerHTML = '<option value="">Select detective...</option>';
    detectives.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d._id || d.id;
      opt.textContent = d.name;
      select.appendChild(opt);
    });
  } catch (_) {}
}

async function updateCaseStatus(caseId) {
  const status = document.getElementById('caseStatusSelect')?.value;
  if (!status) {
    showToast('Please select a status', 'error');
    return;
  }

  try {
    const res = await apiCall(`/api/cases/${caseId}`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });

    if (!res.ok) throw new Error('Failed to update status');
    showToast('Case status updated', 'success');
    closeModal('caseDetailModal');
    loadMyCases();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function assignDetective(caseId) {
  const detectiveId = document.getElementById('detectiveSelect')?.value;
  if (!detectiveId) {
    showToast('Please select a detective', 'error');
    return;
  }

  try {
    const res = await apiCall(`/api/cases/${caseId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ detectiveId })
    });

    if (!res.ok) throw new Error('Failed to assign detective');
    showToast('Detective assigned successfully', 'success');
    closeModal('caseDetailModal');
    loadMyCases();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function initAIForm() {
  const form = document.getElementById('aiSearchForm');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await aiSearch();
  });
}

async function aiSearch() {
  const container = document.getElementById('aiResults');
  if (!container) return;

  const query = document.getElementById('aiQuery')?.value.trim();
  const crimeType = document.getElementById('aiCrimeType')?.value;
  const dateFrom = document.getElementById('aiDateFrom')?.value;
  const dateTo = document.getElementById('aiDateTo')?.value;
  const status = document.getElementById('aiStatus')?.value;
  const location = document.getElementById('aiLocation')?.value.trim();
  const keywords = document.getElementById('aiKeywords')?.value.trim();

  if (!query) {
    showToast('Please enter a search query', 'error');
    return;
  }

  container.innerHTML = '<div class="loading-spinner">AI is investigating...</div>';

  const searchBtn = document.getElementById('aiSearchBtn');
  if (searchBtn) {
    searchBtn.disabled = true;
    searchBtn.textContent = 'Searching...';
  }

  try {
    const res = await apiCall('/api/ai/search', {
      method: 'POST',
      body: JSON.stringify({ query, crimeType, dateFrom, dateTo, status, location, keywords })
    });

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || 'AI search failed');
    }

    const data = await res.json();
    renderAIResults(data.results || data);
  } catch (err) {
    container.innerHTML = `<div class="error-state">AI Search failed: ${err.message}</div>`;
  } finally {
    if (searchBtn) {
      searchBtn.disabled = false;
      searchBtn.textContent = 'Search';
    }
  }
}

function renderAIResults(results) {
  const container = document.getElementById('aiResults');
  if (!container) return;

  if (!results || results.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🔍</span>
        <h3>No Results Found</h3>
        <p>The AI investigator found no matching cases for your query.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = results.map((result, idx) => {
    const relevance = result.relevance || result.score || 0;
    const relevanceColor = relevance >= 80 ? '#22c55e' : relevance >= 50 ? '#f59e0b' : '#ef4444';
    const c = result.case || result;

    const matchedEvidence = result.matchedEvidence || result.evidence || [];
    const crossReferenced = result.crossReferenced || result.crossReferences || [];
    const timeline = result.timeline || [];

    return `
      <div class="ai-result-card">
        <div class="ai-result-header">
          <span class="case-crime-icon">${getCrimeIcon(c.crimeType)}</span>
          <div class="ai-result-title-block">
            <h3>${escapeHTML(c.title || 'Untitled')}</h3>
            <div class="ai-result-badges">
              ${getStatusBadge(c.status)}
              ${getPriorityBadge(c.priority)}
            </div>
          </div>
          <div class="relevance-score" style="border-color:${relevanceColor}">
            <div class="relevance-bar" style="width:${relevance}%;background:${relevanceColor}"></div>
            <span class="relevance-text">${relevance}% match</span>
          </div>
        </div>

        ${result.reasoning ? `
        <div class="ai-reasoning">
          <strong>AI Analysis:</strong>
          <p>${escapeHTML(result.reasoning)}</p>
        </div>
        ` : ''}

        ${matchedEvidence.length > 0 ? `
        <div class="ai-matched-evidence">
          <h4>Matched Evidence (${matchedEvidence.length})</h4>
          <div class="evidence-grid">
            ${matchedEvidence.map(ev => `
              <div class="evidence-item" onclick='showEvidencePreview(${JSON.stringify(ev).replace(/'/g, "&#39;")})'>
                <span class="evidence-icon">${getEvidenceIcon(ev.fileType)}</span>
                <span class="evidence-desc">${escapeHTML(ev.description || '')}</span>
              </div>
            `).join('')}
          </div>
        </div>
        ` : ''}

        ${crossReferenced.length > 0 ? `
        <div class="ai-cross-references">
          <h4>Cross-Referenced Cases (${crossReferenced.length})</h4>
          <div class="cross-ref-list">
            ${crossReferenced.map(cr => `
              <div class="cross-ref-item">
                <span class="case-crime-icon small">${getCrimeIcon(cr.crimeType)}</span>
                <div class="cross-ref-info">
                  <strong>${escapeHTML(cr.title || '')}</strong>
                  ${getStatusBadge(cr.status)}
                </div>
                ${cr.relevance ? `<span class="cross-ref-score">${cr.relevance}%</span>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
        ` : ''}

        ${timeline.length > 0 ? `
        <div class="ai-timeline">
          <h4>Timeline</h4>
          <div class="vertical-timeline">
            ${timeline.map(t => `
              <div class="timeline-item">
                <div class="timeline-dot" style="background:${getStatusBarColor(t.status || '')}"></div>
                <div class="timeline-content">
                  <span class="timeline-date">${formatDate(t.date || t.createdAt)}</span>
                  <p class="timeline-text">${escapeHTML(t.description || t.event || '')}</p>
                  ${t.status ? getStatusBadge(t.status) : ''}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

async function loadUsers() {
  const container = document.getElementById('usersContent');
  if (!container) return;

  container.innerHTML = '<div class="loading-spinner">Loading users...</div>';

  try {
    const res = await apiCall('/api/users/registered');
    if (!res.ok) throw new Error('Failed to load users');
    const data = await res.json();
    const users = data.users || data || [];
    renderUsersTable(users);
  } catch (err) {
    container.innerHTML = `<div class="error-state">Failed to load users: ${err.message}</div>`;
  }
}

function renderUsersTable(users) {
  const container = document.getElementById('usersContent');
  if (!container) return;

  container.innerHTML = `
    <div class="users-controls">
      <input type="text" id="userSearchInput" class="search-input" placeholder="Search by name, email, or role..." oninput="filterUsers()" />
    </div>
    <div class="table-responsive">
      <table class="users-table" id="usersTable">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Role</th>
            <th>Joined</th>
          </tr>
        </thead>
        <tbody>
          ${users.map(u => `
            <tr class="user-row" data-search="${escapeHTML((u.name + ' ' + u.email + ' ' + u.role).toLowerCase())}">
              <td>${escapeHTML(u.name || '')}</td>
              <td>${escapeHTML(u.email || '')}</td>
              <td>${escapeHTML(u.phone || 'N/A')}</td>
              <td>${u.role === 'detective' ? '<span class="role-badge detective">Detective</span>' : '<span class="role-badge citizen">Citizen</span>'}</td>
              <td>${formatDate(u.createdAt)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function filterUsers() {
  const query = document.getElementById('userSearchInput')?.value.toLowerCase() || '';
  const rows = document.querySelectorAll('.user-row');
  rows.forEach(row => {
    const search = row.dataset.search || '';
    row.style.display = search.includes(query) ? '' : 'none';
  });
}

async function loadActivity() {
  const container = document.getElementById('activityContent');
  if (!container) return;

  container.innerHTML = '<div class="loading-spinner">Loading activity log...</div>';

  try {
    const res = await apiCall('/api/activity');
    if (!res.ok) throw new Error('Failed to load activity');
    const data = await res.json();
    const logs = data.activities || data.logs || data || [];
    renderActivityLog(logs);
  } catch (err) {
    container.innerHTML = `<div class="error-state">Failed to load activity: ${err.message}</div>`;
  }
}

function renderActivityLog(logs) {
  const container = document.getElementById('activityContent');
  if (!container) return;

  if (!logs || logs.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">📝</span>
        <h3>No Activity Yet</h3>
        <p>Your activity log will appear here as you interact with the system.</p>
      </div>
    `;
    return;
  }

  const activityIcons = {
    case_created: '📋',
    case_updated: '✏️',
    case_solved: '✅',
    case_assigned: '👤',
    evidence_added: '📎',
    evidence_submitted: '📎',
    user_registered: '🆕',
    status_change: '🔄',
    login: '🔑',
    logout: '🚪',
    search: '🔍',
    default: '📌'
  };

  container.innerHTML = `
    <div class="activity-timeline">
      ${logs.map(log => {
        const action = (log.action || log.type || 'default').toLowerCase();
        const icon = activityIcons[action] || activityIcons.default;
        return `
          <div class="activity-item">
            <div class="activity-icon">${icon}</div>
            <div class="activity-content">
              <p class="activity-text">${escapeHTML(log.message || log.description || action)}</p>
              <span class="activity-time">${formatDate(log.createdAt || log.timestamp)}</span>
              ${log.user ? `<span class="activity-user">by ${escapeHTML(log.user.name || log.user)}</span>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function loadProfile() {
  const container = document.getElementById('profileContent');
  if (!container) return;

  if (!currentUser) {
    container.innerHTML = '<div class="error-state">Not authenticated</div>';
    return;
  }

  container.innerHTML = `
    <div class="profile-card">
      <div class="profile-header">
        <div class="profile-avatar">${(currentUser.name || 'U').charAt(0).toUpperCase()}</div>
        <h2>${escapeHTML(currentUser.name || '')}</h2>
        <span class="role-badge ${currentUser.role}">${currentUser.role === 'detective' ? 'Detective' : 'Citizen'}</span>
      </div>
      <form id="profileForm" class="profile-form">
        <div class="form-group">
          <label for="profileName">Name</label>
          <input type="text" id="profileName" value="${escapeHTML(currentUser.name || '')}" />
        </div>
        <div class="form-group">
          <label for="profileEmail">Email</label>
          <input type="email" id="profileEmail" value="${escapeHTML(currentUser.email || '')}" readonly />
        </div>
        <div class="form-group">
          <label for="profilePhone">Phone</label>
          <input type="tel" id="profilePhone" value="${escapeHTML(currentUser.phone || '')}" />
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    </div>
  `;

  document.getElementById('profileForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await updateProfile();
  });
}

async function updateProfile() {
  const name = document.getElementById('profileName')?.value.trim();
  const phone = document.getElementById('profilePhone')?.value.trim();

  if (!name) {
    showToast('Name is required', 'error');
    return;
  }

  try {
    const res = await apiCall('/api/auth/me', {
      method: 'PUT',
      body: JSON.stringify({ name, phone })
    });

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || 'Failed to update profile');
    }

    const data = await res.json();
    if (data.user) currentUser = { ...currentUser, ...data.user };
    else currentUser = { ...currentUser, name, phone };

    showToast('Profile updated successfully', 'success');
    loadProfile();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function escapeHTML(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
