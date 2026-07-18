let authToken = localStorage.getItem('mercy_token') || null;

document.addEventListener('DOMContentLoaded', () => {
  initLoginForm();
  initRegisterForm();
  checkAuth();
});

function initLoginForm() {
  const form = document.getElementById('login-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Login failed');
      authToken = data.token;
      localStorage.setItem('mercy_token', authToken);
      currentUser = data.user;
      showToast('Login successful!', 'success');
      showApp();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Login';
    }
  });
}

function initRegisterForm() {
  const form = document.getElementById('register-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      fullName: document.getElementById('reg-fullname').value.trim(),
      email: document.getElementById('reg-email').value.trim(),
      phone: document.getElementById('reg-phone').value.trim(),
      idNumber: document.getElementById('reg-idnumber').value.trim(),
      address: document.getElementById('reg-address').value.trim(),
      emergencyContact: document.getElementById('reg-emergency').value.trim(),
      password: document.getElementById('reg-password').value,
      role: document.getElementById('reg-role').value
    };
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Creating account...';
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Registration failed');
      authToken = data.token;
      localStorage.setItem('mercy_token', authToken);
      currentUser = data.user;
      showToast('Account created! Welcome.', 'success');
      showApp();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Register';
    }
  });

  document.getElementById('show-register')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('login-form').hidden = true;
    document.getElementById('register-form').hidden = false;
  });

  document.getElementById('show-login')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('register-form').hidden = true;
    document.getElementById('login-form').hidden = false;
  });
}

async function checkAuth() {
  if (!authToken) return showLogin();
  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    currentUser = data.user;
    showApp();
  } catch {
    authToken = null;
    localStorage.removeItem('mercy_token');
    showLogin();
  }
}

function showLogin() {
  document.getElementById('auth-section').hidden = false;
  document.getElementById('app-container').hidden = true;
}

function showApp() {
  document.getElementById('auth-section').hidden = true;
  document.getElementById('app-container').hidden = false;
  if (typeof initDashboard === 'function') initDashboard();
  applyRolePermissions();
}

function applyRolePermissions() {
  const isDetective = currentUser && currentUser.role === 'detective';
  document.querySelectorAll('.detective-only').forEach(el => {
    el.style.display = isDetective ? '' : 'none';
  });
}
