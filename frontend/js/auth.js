/* Simple Name + Email + Role Sign-In Logic */

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('brand-mount').innerHTML = brandLogoHtml();
  document.getElementById('login-form').addEventListener('submit', handleLogin);
  toggleRestaurantField();
});

function toggleRestaurantField() {
  const role = document.getElementById('login-role').value;
  document.getElementById('login-rest-group').style.display = role === 'customer' ? 'none' : 'flex';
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

async function handleLogin(e) {
  e.preventDefault();
  showAuthError('');
  const fullName = document.getElementById('login-name').value.trim();
  const email = document.getElementById('login-email').value.trim();
  const role = document.getElementById('login-role').value;
  const restaurantId = Number(document.getElementById('login-restaurant').value || 1);

  try {
    const res = await API.post('/api/auth/login', {
      full_name: fullName,
      email,
      role,
      restaurant_id: restaurantId,
    });
    API.setSession(res.token, res.user);
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    window.location.href = next && res.user.role === 'customer' ? next : API.roleHome(res.user.role);
  } catch (err) {
    showAuthError(err.message);
  }
}
