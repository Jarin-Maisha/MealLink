/* Login & Registration Logic */

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('brand-mount').innerHTML = brandLogoHtml();

  const params = new URLSearchParams(window.location.search);
  if (params.get('tab') === 'register') {
    switchAuthTab('register');
  }

  document.getElementById('login-form').addEventListener('submit', handleLogin);
  document.getElementById('register-form').addEventListener('submit', handleRegister);
});

function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.getElementById('login-form').style.display = tab === 'login' ? 'block' : 'none';
  document.getElementById('register-form').style.display = tab === 'register' ? 'block' : 'none';
  showAuthError('');
}

function toggleRoleFields() {
  const role = document.getElementById('reg-role').value;
  const isCust = role === 'customer';
  document.getElementById('reg-type-group').style.display = isCust ? 'flex' : 'none';
  document.getElementById('reg-phone-group').style.display = isCust ? 'flex' : 'none';
  document.getElementById('reg-cal-group').style.display = isCust ? 'flex' : 'none';
  document.getElementById('reg-addr-group').style.display = isCust ? 'flex' : 'none';
  document.getElementById('reg-rest-group').style.display = isCust ? 'none' : 'flex';
}

function showAuthError(msg) {
  const el = document.getElementById('auth-error');
  if (!msg) {
    el.style.display = 'none';
    el.textContent = '';
  } else {
    el.textContent = msg;
    el.style.display = 'flex';
  }
}

function fillDemo(email, password) {
  switchAuthTab('login');
  document.getElementById('login-email').value = email;
  document.getElementById('login-password').value = password;
  document.getElementById('login-form').dispatchEvent(new Event('submit'));
}

async function handleLogin(e) {
  e.preventDefault();
  showAuthError('');
  try {
    const res = await API.post('/api/auth/login', {
      email: document.getElementById('login-email').value.trim(),
      password: document.getElementById('login-password').value,
    });
    API.setSession(res.token, res.user);
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    window.location.href = next && res.user.role === 'customer' ? next : API.roleHome(res.user.role);
  } catch (err) {
    showAuthError(err.message);
  }
}

async function handleRegister(e) {
  e.preventDefault();
  showAuthError('');
  const role = document.getElementById('reg-role').value;
  try {
    const res = await API.post('/api/auth/register', {
      full_name: document.getElementById('reg-name').value.trim(),
      email: document.getElementById('reg-email').value.trim(),
      password: document.getElementById('reg-password').value,
      role,
      customer_type: document.getElementById('reg-customer-type').value,
      restaurant_id: Number(document.getElementById('reg-restaurant').value),
      phone: document.getElementById('reg-phone').value.trim(),
      calorie_limit: Number(document.getElementById('reg-cal').value || 2000),
      address: document.getElementById('reg-address').value.trim() || 'Campus Residence',
    });
    API.setSession(res.token, res.user);
    window.location.href = API.roleHome(res.user.role);
  } catch (err) {
    showAuthError(err.message);
  }
}
