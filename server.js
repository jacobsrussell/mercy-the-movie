const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 4000;
const DB_PATH = path.join(__dirname, 'data', 'db.json');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const PUBLIC_DIR = path.join(__dirname, 'public');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /video|audio|image|application/;
    if (allowed.test(file.mimetype)) cb(null, true);
    else cb(new Error('File type not supported'));
  }
});

app.use(express.json());
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(PUBLIC_DIR));

function readDB() {
  try {
    if (!fs.existsSync(DB_PATH)) {
      const dir = path.dirname(DB_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const defaultDB = { users: [], cases: [], evidence: [], aiSearchHistory: [], activityLog: [] };
      fs.writeFileSync(DB_PATH, JSON.stringify(defaultDB, null, 2));
      return defaultDB;
    }
    const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    if (!db.cases) db.cases = [];
    if (!db.evidence) db.evidence = [];
    if (!db.aiSearchHistory) db.aiSearchHistory = [];
    if (!db.activityLog) db.activityLog = [];
    return db;
  } catch {
    return { users: [], cases: [], evidence: [], aiSearchHistory: [], activityLog: [] };
  }
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function logActivity(db, userId, action, details) {
  db.activityLog.push({
    id: uuidv4(),
    userId,
    action,
    details,
    timestamp: new Date().toISOString()
  });
  if (db.activityLog.length > 2000) db.activityLog = db.activityLog.slice(-2000);
}

const sessions = {};

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token || !sessions[token]) return res.status(401).json({ error: 'Unauthorized' });
  req.user = sessions[token];
  next();
}

function detectiveMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token || !sessions[token]) return res.status(401).json({ error: 'Unauthorized' });
  const db = readDB();
  const user = db.users.find(u => u.id === sessions[token].id);
  if (!user || user.role !== 'detective') return res.status(403).json({ error: 'Detective access required' });
  req.user = { id: user.id, email: user.email, fullName: user.fullName, role: user.role };
  next();
}

function sanitizeUser(user) {
  const { password, ...safe } = user;
  return safe;
}

function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(msg);
  });
}

function broadcastCaseUpdate(caseData) {
  broadcast({ type: 'case_update', data: caseData, timestamp: new Date().toISOString() });
}

function broadcastEvidenceUpdate(evidenceData) {
  broadcast({ type: 'evidence_update', data: evidenceData, timestamp: new Date().toISOString() });
}

async function ensureAdminAccount() {
  const db = readDB();
  const adminExists = db.users.find(u => u.email === 'admin@mercy.gov');
  if (!adminExists) {
    const hashedPassword = await bcrypt.hash('admin123', 10);
    const adminUser = {
      id: uuidv4(),
      email: 'admin@mercy.gov',
      password: hashedPassword,
      fullName: 'Mercy Administrator',
      phone: '',
      role: 'detective',
      avatar: 'https://api.dicebear.com/7.x/bottts/svg?seed=mercy-admin',
      createdAt: new Date().toISOString(),
      isActive: true,
      emergencyContact: '',
      consent: true,
      consentDate: new Date().toISOString(),
      dataRetentionConsent: true
    };
    db.users.push(adminUser);
    writeDB(db);
    console.log('Admin account created: admin@mercy.gov / admin123');
  }
}

const clients = new Map();

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const token = url.searchParams.get('token');
  if (!token || !sessions[token]) {
    ws.close(1008, 'Unauthorized');
    return;
  }
  const user = sessions[token];
  clients.set(user.id, ws);

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
      }
    } catch (e) {}
  });

  ws.on('close', () => {
    clients.delete(user.id);
  });
});

// ===== AUTH ROUTES =====

app.post('/api/auth/register', async (req, res) => {
  const { email, password, fullName, phone, role, emergencyContact, consent } = req.body;
  if (!email || !password || !fullName) {
    return res.status(400).json({ error: 'Email, password, and full name are required' });
  }
  if (!consent) {
    return res.status(400).json({ error: 'You must consent to the Privacy Policy and data processing under POPIA to register' });
  }
  const userRole = (role === 'detective') ? 'detective' : 'citizen';
  const db = readDB();
  if (db.users.find(u => u.email === email)) {
    return res.status(400).json({ error: 'Email already registered' });
  }
  const hashedPassword = await bcrypt.hash(password, 10);
  const user = {
    id: uuidv4(),
    email,
    password: hashedPassword,
    fullName,
    phone: phone || '',
    role: userRole,
    avatar: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(email)}`,
    createdAt: new Date().toISOString(),
    isActive: true,
    emergencyContact: emergencyContact || '',
    consent: true,
    consentDate: new Date().toISOString(),
    dataRetentionConsent: true
  };
  db.users.push(user);
  logActivity(db, user.id, 'user_registered', `${user.fullName} registered as ${user.role} (POPIA consent given)`);
  writeDB(db);
  const token = uuidv4();
  sessions[token] = { id: user.id, email: user.email, role: user.role };
  res.json({ token, user: sanitizeUser(user) });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
  const db = readDB();
  const user = db.users.find(u => u.email === email);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (!user.isActive) return res.status(403).json({ error: 'Account is deactivated' });
  const token = uuidv4();
  sessions[token] = { id: user.id, email: user.email, role: user.role };
  logActivity(db, user.id, 'user_login', `${user.fullName} logged in`);
  writeDB(db);
  res.json({ token, user: sanitizeUser(user) });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const db = readDB();
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(sanitizeUser(user));
});

app.post('/api/auth/logout', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (token && sessions[token]) {
    const db = readDB();
    logActivity(db, sessions[token].id, 'user_logout', 'User logged out');
    writeDB(db);
    delete sessions[token];
  }
  res.json({ success: true });
});

// ===== POPIA ROUTES =====

app.put('/api/auth/me', authMiddleware, async (req, res) => {
  const db = readDB();
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const { fullName, phone, address, emergencyContact } = req.body;
  if (fullName) user.fullName = fullName;
  if (phone !== undefined) user.phone = phone;
  if (address !== undefined) user.address = address;
  if (emergencyContact !== undefined) user.emergencyContact = emergencyContact;
  user.updatedAt = new Date().toISOString();
  logActivity(db, user.id, 'profile_updated', 'Profile updated');
  writeDB(db);
  res.json(sanitizeUser(user));
});

app.get('/api/auth/export-data', authMiddleware, (req, res) => {
  const db = readDB();
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const userCases = db.cases.filter(c => c.reporterId === user.id);
  const userEvidence = db.evidence.filter(e => e.userId === user.id);
  const userActivity = db.activityLog.filter(l => l.userId === user.id);
  const exportData = {
    exportDate: new Date().toISOString(),
    personalInformation: {
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      emergencyContact: user.emergencyContact,
      role: user.role,
      accountCreated: user.createdAt,
      consentGiven: user.consent,
      consentDate: user.consentDate
    },
    cases: userCases,
    evidence: userEvidence,
    activityLog: userActivity,
    dataProcessingInfo: {
      purpose: 'Crime reporting, evidence management, and investigation',
      legalBasis: 'Consent under POPIA',
      retentionPeriod: 'Until account deletion or as required for active investigations',
      crossBorderTransfer: 'Data may be stored on servers outside South Africa (Render US servers)'
    }
  };
  logActivity(db, user.id, 'data_exported', 'User requested full data export under POPIA');
  writeDB(db);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="mercy-data-export-${user.id.slice(0, 8)}.json"`);
  res.json(exportData);
});

app.delete('/api/auth/delete-account', authMiddleware, async (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ error: 'Password confirmation is required to delete your account' });
  const db = readDB();
  const userIndex = db.users.findIndex(u => u.id === req.user.id);
  if (userIndex === -1) return res.status(404).json({ error: 'User not found' });
  const user = db.users[userIndex];
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.status(401).json({ error: 'Incorrect password' });
  const userId = user.id;
  const userName = user.fullName;
  // Delete user's evidence files
  const userEvidence = db.evidence.filter(e => e.userId === userId);
  userEvidence.forEach(e => {
    if (e.fileUrl) {
      const filePath = path.join(__dirname, e.fileUrl);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
  });
  // Delete data
  db.users.splice(userIndex, 1);
  db.evidence = db.evidence.filter(e => e.userId !== userId);
  db.cases = db.cases.filter(c => c.reporterId !== userId && c.assignedDetectiveId !== userId);
  db.activityLog = db.activityLog.filter(l => l.userId !== userId);
  db.aiSearchHistory = db.aiSearchHistory.filter(s => s.userId !== userId);
  writeDB(db);
  // Invalidate session
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (token && sessions[token]) delete sessions[token];
  res.json({ success: true, message: `Account for ${userName} has been permanently deleted under POPIA right to erasure` });
});

// ===== CASE ROUTES =====

app.post('/api/cases', authMiddleware, (req, res) => {
  const { title, description, crimeType, location, latitude, longitude } = req.body;
  if (!title || !description || !crimeType) {
    return res.status(400).json({ error: 'Title, description, and crime type are required' });
  }
  const validTypes = ['murder', 'gangsterism', 'robbery', 'assault', 'domestic', 'drug', 'corruption', 'other'];
  if (!validTypes.includes(crimeType)) {
    return res.status(400).json({ error: 'Invalid crime type' });
  }
  const db = readDB();
  const now = new Date().toISOString();
  const caseRecord = {
    id: uuidv4(),
    title,
    description,
    crimeType,
    status: 'open',
    priority: 'medium',
    reporterId: req.user.id,
    assignedDetectiveId: null,
    location: location || '',
    latitude: latitude || null,
    longitude: longitude || null,
    createdAt: now,
    updatedAt: now
  };
  db.cases.push(caseRecord);
  logActivity(db, req.user.id, 'case_created', `Case "${title}" reported`);
  writeDB(db);
  broadcastCaseUpdate(caseRecord);
  res.json(caseRecord);
});

app.get('/api/cases', authMiddleware, (req, res) => {
  const db = readDB();
  let cases;
  if (req.user.role === 'detective') {
    cases = db.cases;
  } else {
    cases = db.cases.filter(c => c.reporterId === req.user.id || c.assignedDetectiveId === req.user.id);
  }
  const { status, crimeType, priority, search } = req.query;
  if (status) cases = cases.filter(c => c.status === status);
  if (crimeType) cases = cases.filter(c => c.crimeType === crimeType);
  if (priority) cases = cases.filter(c => c.priority === priority);
  if (search) {
    const q = search.toLowerCase();
    cases = cases.filter(c => c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q) || c.location.toLowerCase().includes(q));
  }
  cases.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(cases);
});

app.get('/api/cases/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const caseRecord = db.cases.find(c => c.id === req.params.id);
  if (!caseRecord) return res.status(404).json({ error: 'Case not found' });
  if (req.user.role !== 'detective' && caseRecord.reporterId !== req.user.id && caseRecord.assignedDetectiveId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const evidence = db.evidence.filter(e => e.caseId === req.params.id);
  const reporter = db.users.find(u => u.id === caseRecord.reporterId);
  const detective = caseRecord.assignedDetectiveId ? db.users.find(u => u.id === caseRecord.assignedDetectiveId) : null;
  res.json({
    ...caseRecord,
    evidence,
    reporter: reporter ? { id: reporter.id, fullName: reporter.fullName, email: reporter.email, phone: reporter.phone } : null,
    assignedDetective: detective ? { id: detective.id, fullName: detective.fullName, email: detective.email } : null
  });
});

app.put('/api/cases/:id', detectiveMiddleware, (req, res) => {
  const db = readDB();
  const caseRecord = db.cases.find(c => c.id === req.params.id);
  if (!caseRecord) return res.status(404).json({ error: 'Case not found' });
  const { status, priority, title, description, location, latitude, longitude } = req.body;
  if (status) {
    const validStatuses = ['open', 'investigating', 'solved', 'closed'];
    if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    caseRecord.status = status;
  }
  if (priority) {
    const validPriorities = ['low', 'medium', 'high', 'critical'];
    if (!validPriorities.includes(priority)) return res.status(400).json({ error: 'Invalid priority' });
    caseRecord.priority = priority;
  }
  if (title) caseRecord.title = title;
  if (description) caseRecord.description = description;
  if (location) caseRecord.location = location;
  if (latitude !== undefined) caseRecord.latitude = latitude;
  if (longitude !== undefined) caseRecord.longitude = longitude;
  caseRecord.updatedAt = new Date().toISOString();
  logActivity(db, req.user.id, 'case_updated', `Case "${caseRecord.title}" updated`);
  writeDB(db);
  broadcastCaseUpdate(caseRecord);
  res.json(caseRecord);
});

app.post('/api/cases/:id/assign', detectiveMiddleware, (req, res) => {
  const { detectiveId } = req.body;
  const db = readDB();
  const caseRecord = db.cases.find(c => c.id === req.params.id);
  if (!caseRecord) return res.status(404).json({ error: 'Case not found' });
  const detective = db.users.find(u => u.id === detectiveId && u.role === 'detective');
  if (!detective) return res.status(404).json({ error: 'Detective not found' });
  caseRecord.assignedDetectiveId = detectiveId;
  caseRecord.status = 'investigating';
  caseRecord.updatedAt = new Date().toISOString();
  logActivity(db, req.user.id, 'case_assigned', `Case "${caseRecord.title}" assigned to ${detective.fullName}`);
  writeDB(db);
  broadcastCaseUpdate(caseRecord);
  res.json(caseRecord);
});

// ===== EVIDENCE ROUTES =====

app.post('/api/evidence', authMiddleware, upload.single('file'), (req, res) => {
  const { caseId, type, description, latitude, longitude, locationName, tags } = req.body;
  if (!caseId || !type) {
    return res.status(400).json({ error: 'Case ID and evidence type are required' });
  }
  const validTypes = ['video', 'audio', 'photo', 'document', 'text'];
  if (!validTypes.includes(type)) {
    return res.status(400).json({ error: 'Invalid evidence type' });
  }
  const db = readDB();
  const caseRecord = db.cases.find(c => c.id === caseId);
  if (!caseRecord) return res.status(404).json({ error: 'Case not found' });
  if (req.user.role !== 'detective' && caseRecord.reporterId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const fileUrl = req.file ? `/uploads/${req.file.filename}` : null;
  const fileName = req.file ? req.file.originalname : null;
  let parsedTags = [];
  if (tags) {
    try { parsedTags = JSON.parse(tags); } catch { parsedTags = tags.split(',').map(t => t.trim()).filter(Boolean); }
  }
  const evidence = {
    id: uuidv4(),
    caseId,
    userId: req.user.id,
    type,
    fileUrl,
    fileName,
    description: description || '',
    latitude: latitude || null,
    longitude: longitude || null,
    locationName: locationName || '',
    recordedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    tags: parsedTags
  };
  db.evidence.push(evidence);
  logActivity(db, req.user.id, 'evidence_uploaded', `Evidence uploaded to case "${caseRecord.title}"`);
  writeDB(db);
  broadcastEvidenceUpdate(evidence);
  res.json(evidence);
});

app.get('/api/evidence/case/:caseId', authMiddleware, (req, res) => {
  const db = readDB();
  const caseRecord = db.cases.find(c => c.id === req.params.caseId);
  if (!caseRecord) return res.status(404).json({ error: 'Case not found' });
  if (req.user.role !== 'detective' && caseRecord.reporterId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const evidence = db.evidence.filter(e => e.caseId === req.params.caseId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(evidence);
});

app.delete('/api/evidence/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const evidenceIndex = db.evidence.findIndex(e => e.id === req.params.id);
  if (evidenceIndex === -1) return res.status(404).json({ error: 'Evidence not found' });
  const evidence = db.evidence[evidenceIndex];
  if (req.user.role !== 'detective' && evidence.userId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  if (evidence.fileUrl) {
    const filePath = path.join(__dirname, evidence.fileUrl);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  db.evidence.splice(evidenceIndex, 1);
  logActivity(db, req.user.id, 'evidence_deleted', 'Evidence deleted');
  writeDB(db);
  res.json({ success: true });
});

// ===== AI SEARCH =====

function calculateMatchScore(query, text) {
  if (!query || !text) return 0;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t.includes(q)) return 1.0;
  const words = q.split(/\s+/);
  let matches = 0;
  for (const w of words) {
    if (w.length < 2) continue;
    if (t.includes(w)) matches++;
  }
  return words.length > 0 ? matches / words.filter(w => w.length >= 2).length : 0;
}

function calculateDistance(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const CRIME_KEYWORDS = {
  murder: ['murder', 'killing', 'homicide', 'death', 'kill', 'dead', 'body', 'corpse', 'assassination'],
  gangsterism: ['gang', 'gangster', 'mob', 'organized crime', 'syndicate', 'cartel', 'mafia', 'crime family'],
  robbery: ['robbery', 'rob', 'steal', 'theft', 'burglary', 'heist', 'mugging', 'armed robbery'],
  assault: ['assault', 'attack', 'hit', 'beat', 'punch', 'stab', 'wound', 'battery', 'violence'],
  domestic: ['domestic', 'abuse', 'spouse', 'partner', 'husband', 'wife', 'family violence', 'intimate partner'],
  drug: ['drug', 'narcotics', 'cocaine', 'heroin', 'meth', 'cannabis', 'dealing', 'trafficking', 'substance'],
  corruption: ['corruption', 'bribery', 'bribe', 'embezzlement', 'fraud', 'extortion', 'kickback', 'malfeasance']
};

function getCrimeTypeFromText(text) {
  const lower = text.toLowerCase();
  let bestMatch = null;
  let bestScore = 0;
  for (const [type, keywords] of Object.entries(CRIME_KEYWORDS)) {
    let score = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestMatch = type;
    }
  }
  return bestMatch;
}

app.post('/api/ai/search', authMiddleware, (req, res) => {
  const { query, crimeType, status, dateFrom, dateTo, latitude, longitude, radius, tags } = req.body;
  if (!query && !crimeType && !status && !dateFrom && !tags) {
    return res.status(400).json({ error: 'At least one search parameter is required' });
  }
  const db = readDB();
  const results = [];
  const detectedCrimeType = crimeType || (query ? getCrimeTypeFromText(query) : null);
  const searchQuery = query || '';

  for (const caseRecord of db.cases) {
    let score = 0;
    const reasons = [];

    const titleScore = calculateMatchScore(searchQuery, caseRecord.title);
    const descScore = calculateMatchScore(searchQuery, caseRecord.description);
    const locationScore = calculateMatchScore(searchQuery, caseRecord.location);
    const caseTextScore = Math.max(titleScore, descScore, locationScore);

    if (caseTextScore > 0) {
      score += caseTextScore * 30;
      if (titleScore >= 1) reasons.push('Exact match in case title');
      else if (titleScore > 0) reasons.push('Partial match in case title');
      if (descScore > 0) reasons.push('Match found in case description');
      if (locationScore > 0) reasons.push('Match found in case location');
    }

    if (detectedCrimeType && caseRecord.crimeType === detectedCrimeType) {
      score += 20;
      reasons.push(`Crime type matches: ${detectedCrimeType}`);
    } else if (detectedCrimeType) {
      const caseKeywords = CRIME_KEYWORDS[caseRecord.crimeType] || [];
      const queryWords = (searchQuery + ' ' + (detectedCrimeType || '')).toLowerCase().split(/\s+/);
      const overlap = queryWords.filter(w => caseKeywords.some(kw => kw.includes(w) || w.includes(kw)));
      if (overlap.length > 0) {
        score += 10;
        reasons.push(`Related crime type: ${caseRecord.crimeType}`);
      }
    }

    if (status && caseRecord.status === status) {
      score += 10;
      reasons.push(`Status matches: ${status}`);
    }

    if (dateFrom && new Date(caseRecord.createdAt) >= new Date(dateFrom)) {
      score += 5;
      reasons.push('Within date range');
    }
    if (dateTo && new Date(caseRecord.createdAt) <= new Date(dateTo)) {
      score += 5;
      reasons.push('Within date range');
    }

    const caseEvidence = db.evidence.filter(e => e.caseId === caseRecord.id);
    for (const ev of caseEvidence) {
      const evDescScore = calculateMatchScore(searchQuery, ev.description);
      const evLocScore = calculateMatchScore(searchQuery, ev.locationName);
      const evTagScore = ev.tags ? ev.tags.reduce((max, tag) => Math.max(max, calculateMatchScore(searchQuery, tag)), 0) : 0;
      const evScore = Math.max(evDescScore, evLocScore, evTagScore);

      if (evScore > 0) {
        score += evScore * 15;
        if (evDescScore > 0) reasons.push(`Match in evidence description: "${ev.description.substring(0, 50)}"`);
        if (evLocScore > 0) reasons.push(`Match in evidence location: ${ev.locationName}`);
        if (evTagScore > 0) reasons.push(`Match in evidence tags`);
      }

      if (tags && ev.tags) {
        const queryTags = Array.isArray(tags) ? tags : tags.split(',').map(t => t.trim());
        const tagMatches = ev.tags.filter(et => queryTags.some(qt => et.toLowerCase().includes(qt.toLowerCase())));
        if (tagMatches.length > 0) {
          score += tagMatches.length * 5;
          reasons.push(`Tag matches: ${tagMatches.join(', ')}`);
        }
      }
    }

    if (latitude && longitude) {
      const dist = calculateDistance(parseFloat(latitude), parseFloat(longitude), caseRecord.latitude, caseRecord.longitude);
      const maxRadius = radius ? parseFloat(radius) : 50;
      if (dist !== null && dist <= maxRadius) {
        score += Math.max(0, 15 - dist);
        reasons.push(`Located ${dist.toFixed(1)}km from search point`);
      }
      for (const ev of caseEvidence) {
        const evDist = calculateDistance(parseFloat(latitude), parseFloat(longitude), ev.latitude, ev.longitude);
        if (evDist !== null && evDist <= maxRadius) {
          score += Math.max(0, 10 - evDist);
          reasons.push(`Evidence located ${evDist.toFixed(1)}km from search point`);
        }
      }
    }

    if (searchQuery && caseRecord.reporterId) {
      const reporter = db.users.find(u => u.id === caseRecord.reporterId);
      if (reporter && calculateMatchScore(searchQuery, reporter.fullName) > 0) {
        score += 5;
        reasons.push(`Reporter name matches: ${reporter.fullName}`);
      }
    }

    if (searchQuery && caseRecord.assignedDetectiveId) {
      const detective = db.users.find(u => u.id === caseRecord.assignedDetectiveId);
      if (detective && calculateMatchScore(searchQuery, detective.fullName) > 0) {
        score += 5;
        reasons.push(`Assigned detective matches: ${detective.fullName}`);
      }
    }

    if (reasons.length > 0) {
      const allTags = new Set();
      caseEvidence.forEach(e => (e.tags || []).forEach(t => allTags.add(t)));
      results.push({
        case: caseRecord,
        evidenceCount: caseEvidence.length,
        tags: [...allTags],
        relevanceScore: Math.min(100, Math.round(score)),
        reasoning: reasons
      });
    }
  }

  results.sort((a, b) => b.relevanceScore - a.relevanceScore);

  logActivity(db, req.user.id, 'ai_search', `Search: "${searchQuery}" - ${results.length} results`);
  db.aiSearchHistory.push({
    id: uuidv4(),
    userId: req.user.id,
    query: searchQuery || JSON.stringify({ crimeType, status, dateFrom, dateTo }),
    results: results.slice(0, 50).map(r => ({ caseId: r.case.id, score: r.relevanceScore })),
    createdAt: new Date().toISOString()
  });
  if (db.aiSearchHistory.length > 500) db.aiSearchHistory = db.aiSearchHistory.slice(-500);
  writeDB(db);

  res.json({
    query: searchQuery,
    totalResults: results.length,
    results: results.slice(0, 50),
    filters: { crimeType: detectedCrimeType, status, dateFrom, dateTo, latitude, longitude, radius }
  });
});

// ===== DASHBOARD ROUTES =====

app.get('/api/dashboard/citizen', authMiddleware, (req, res) => {
  const db = readDB();
  const myCases = db.cases.filter(c => c.reporterId === req.user.id);
  const myEvidence = db.evidence.filter(e => e.userId === req.user.id);
  const totalCases = myCases.length;
  const openCases = myCases.filter(c => c.status === 'open').length;
  const investigatingCases = myCases.filter(c => c.status === 'investigating').length;
  const solvedCases = myCases.filter(c => c.status === 'solved').length;
  const closedCases = myCases.filter(c => c.status === 'closed').length;
  const recentCases = myCases.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);
  const recentEvidence = myEvidence.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);
  const crimesByType = {};
  myCases.forEach(c => { crimesByType[c.crimeType] = (crimesByType[c.crimeType] || 0) + 1; });
  res.json({
    totalCases,
    openCases,
    investigatingCases,
    solvedCases,
    closedCases,
    totalEvidence: myEvidence.length,
    recentCases,
    recentEvidence,
    crimesByType
  });
});

app.get('/api/dashboard/detective', detectiveMiddleware, (req, res) => {
  const db = readDB();
  const totalCases = db.cases.length;
  const openCases = db.cases.filter(c => c.status === 'open').length;
  const investigatingCases = db.cases.filter(c => c.status === 'investigating').length;
  const solvedCases = db.cases.filter(c => c.status === 'solved').length;
  const closedCases = db.cases.filter(c => c.status === 'closed').length;
  const solvedRate = totalCases > 0 ? Math.round((solvedCases / totalCases) * 100) : 0;
  const myAssignedCases = db.cases.filter(c => c.assignedDetectiveId === req.user.id);
  const myOpenCases = myAssignedCases.filter(c => c.status === 'investigating' || c.status === 'open').length;
  const crimesByType = {};
  db.cases.forEach(c => { crimesByType[c.crimeType] = (crimesByType[c.crimeType] || 0) + 1; });
  const crimesByStatus = { open: openCases, investigating: investigatingCases, solved: solvedCases, closed: closedCases };
  const priorityBreakdown = { low: 0, medium: 0, high: 0, critical: 0 };
  db.cases.forEach(c => { priorityBreakdown[c.priority] = (priorityBreakdown[c.priority] || 0) + 1; });
  const recentCases = db.cases.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 10);
  const totalEvidence = db.evidence.length;
  const totalUsers = db.users.length;
  const totalCitizens = db.users.filter(u => u.role === 'citizen').length;
  const totalDetectives = db.users.filter(u => u.role === 'detective').length;
  const casesThisWeek = db.cases.filter(c => {
    const d = new Date(c.createdAt);
    const now = new Date();
    return (now - d) <= 7 * 24 * 60 * 60 * 1000;
  }).length;
  const casesThisMonth = db.cases.filter(c => {
    const d = new Date(c.createdAt);
    const now = new Date();
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;
  res.json({
    totalCases,
    openCases,
    investigatingCases,
    solvedCases,
    closedCases,
    solvedRate,
    myAssignedCases: myAssignedCases.length,
    myOpenCases,
    crimesByType,
    crimesByStatus,
    priorityBreakdown,
    recentCases,
    totalEvidence,
    totalUsers,
    totalCitizens,
    totalDetectives,
    casesThisWeek,
    casesThisMonth
  });
});

// ===== USER ROUTES =====

app.get('/api/users/registered', detectiveMiddleware, (req, res) => {
  const db = readDB();
  const users = db.users.map(u => ({
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    role: u.role,
    avatar: u.avatar,
    createdAt: u.createdAt,
    isActive: u.isActive,
    emergencyContact: u.emergencyContact
  })).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(users);
});

// ===== ACTIVITY LOG =====

app.get('/api/activity', authMiddleware, (req, res) => {
  const db = readDB();
  let logs = db.activityLog;
  if (req.user.role !== 'detective') {
    logs = logs.filter(l => l.userId === req.user.id);
  }
  logs = logs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 200);
  const enriched = logs.map(log => {
    const user = db.users.find(u => u.id === log.userId);
    return { ...log, userName: user ? user.fullName : 'Unknown', userRole: user ? user.role : 'unknown' };
  });
  res.json(enriched);
});

// ===== CATCH ALL =====

app.get('*', (req, res) => {
  const indexPath = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).json({ error: 'Not found' });
  }
});

// ===== START SERVER =====

ensureAdminAccount().then(() => {
  server.listen(PORT, () => {
    console.log(`Mercy the Movie is running on http://localhost:${PORT}`);
    console.log('Admin login: admin@mercy.gov / admin123');

    if (process.env.NODE_ENV !== 'production') {
      if (fs.existsSync(PUBLIC_DIR)) {
        fs.watch(PUBLIC_DIR, { recursive: true }, (eventType, filename) => {
          if (filename) {
            console.log(`File changed: ${filename} — reloading browser`);
            wss.clients.forEach((client) => {
              if (client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({ type: 'reload' }));
              }
            });
          }
        });
      }
    }
  });
});
