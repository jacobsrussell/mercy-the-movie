let authToken = localStorage.getItem('mercy_token') || null;

document.addEventListener('DOMContentLoaded', () => {
  checkAuth();
  initLoginForm();
  initRegisterForm();
});

function initLoginForm() {
  const form = document.getElementById('loginForm');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.querySelector('#loginEmail').value.trim();
    const password = form.querySelector('#loginPassword').value;

    if (!validateEmail(email)) {
      showToast('Please enter a valid email address', 'error');
      return;
    }
    if (!password) {
      showToast('Please enter your password', 'error');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Logging in...';

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Login failed');
      }

      authToken = data.token;
      localStorage.setItem('mercy_token', authToken);
      currentUser = data.user;

      showToast('Login successful!', 'success');
      showApp();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Login';
    }
  });
}

function initRegisterForm() {
  const form = document.getElementById('registerForm');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.querySelector('#registerName').value.trim();
    const email = form.querySelector('#registerEmail').value.trim();
    const password = form.querySelector('#registerPassword').value;
    const confirmPassword = form.querySelector('#registerConfirmPassword').value;
    const phone = form.querySelector('#registerPhone').value.trim();
    const role = form.querySelector('#registerRole').value;

    if (!name || name.length < 2) {
      showToast('Name must be at least 2 characters', 'error');
      return;
    }
    if (!validateEmail(email)) {
      showToast('Please enter a valid email address', 'error');
      return;
    }
    if (password.length < 6) {
      showToast('Password must be at least 6 characters', 'error');
      return;
    }
    if (password !== confirmPassword) {
      showToast('Passwords do not match', 'error');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Registering...';

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, phone, role })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Registration failed');
      }

      authToken = data.token;
      localStorage.setItem('mercy_token', authToken);
      currentUser = data.user;

      showToast('Registration successful! Welcome to Mercy the Movie.', 'success');
      showApp();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Register';
    }
  });
}

async function checkAuth() {
  if (!authToken) {
    showLogin();
    return;
  }

  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });

    if (!res.ok) {
      throw new Error('Session expired');
    }

    const data = await res.json();
    currentUser = data.user;
    showApp();
  } catch (err) {
    authToken = null;
    localStorage.removeItem('mercy_token');
    currentUser = null;
    showLogin();
  }
}

function showApp() {
  const authSection = document.getElementById('authSection');
  const mainApp = document.getElementById('mainApp');

  if (authSection) authSection.classList.add('hidden');
  if (mainApp) mainApp.classList.remove('hidden');

  requireDetective();
  if (typeof loadDashboard === 'function') loadDashboard();
}

function showLogin() {
  const authSection = document.getElementById('authSection');
  const mainApp = document.getElementById('mainApp');

  if (authSection) authSection.classList.remove('hidden');
  if (mainApp) mainApp.classList.add('hidden');

  currentUser = null;
}

function logout() {
  authToken = null;
  currentUser = null;
  localStorage.removeItem('mercy_token');
  showLogin();
  showToast('Logged out successfully', 'success');
}

function validateEmail(email) {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}
