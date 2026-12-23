/* MealLink Centralized FastAPI JSON Client & UI Utilities */

const API = {
  getToken() {
    return localStorage.getItem('meallink_token') || '';
  },

  getUser() {
    try {
      return JSON.parse(localStorage.getItem('meallink_user') || 'null');
    } catch {
      return null;
    }
  },

  setSession(token, user) {
    localStorage.setItem('meallink_token', token);
    localStorage.setItem('meallink_user', JSON.stringify(user));
  },

  clearSession() {
    localStorage.removeItem('meallink_token');
    localStorage.removeItem('meallink_user');
  },

  async request(path, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(path, {
      ...options,
      headers,
    });

    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (!res.ok) {
      const err = new Error(
        typeof data.detail === 'string'
          ? data.detail
          : data.detail?.message || data.message || `Request failed (${res.status})`
      );
      err.status = res.status;
      err.payload = data.detail || data;
      throw err;
    }
    return data;
  },

  get(path) {
    return this.request(path, { method: 'GET' });
  },

  post(path, body) {
    return this.request(path, { method: 'POST', body: JSON.stringify(body || {}) });
  },

  put(path, body) {
    return this.request(path, { method: 'PUT', body: JSON.stringify(body || {}) });
  },

  del(path) {
    return this.request(path, { method: 'DELETE' });
  },

  async logout() {
    try {
      if (this.getToken()) {
        await this.post('/api/auth/logout');
      }
    } catch {
      // ignore
    }
    this.clearSession();
    window.location.href = '/auth.html';
  },

  requireRole(allowedRoles) {
    const user = this.getUser();
    if (!this.getToken() || !user) {
      window.location.href = '/auth.html';
      return null;
    }
    if (!allowedRoles.includes(user.role)) {
      window.location.href = this.roleHome(user.role);
      return null;
    }
    return user;
  },

  roleHome(role) {
    if (role === 'manager') return '/manager.html';
    if (role === 'staff') return '/staff.html';
    return '/customer.html';
  },
};

/* Toast Notifications */
function showToast(message, type = 'success') {
  let stack = document.getElementById('toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toast-stack';
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    setTimeout(() => el.remove(), 220);
  }, 3600);
}

/* Modal Helpers */
function openModal(title, bodyHtml, onMount) {
  let backdrop = document.getElementById('ml-modal');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'ml-modal';
    backdrop.className = 'modal-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.body.appendChild(backdrop);
  }
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="icon-close" onclick="closeModal()" aria-label="Close">×</button>
      </div>
      <div id="ml-modal-body">${bodyHtml}</div>
    </div>
  `;
  backdrop.classList.add('open');
  if (typeof onMount === 'function') onMount(document.getElementById('ml-modal-body'));
}

function closeModal() {
  const backdrop = document.getElementById('ml-modal');
  if (backdrop) backdrop.classList.remove('open');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMoney(v) {
  const num = Number(v || 0);
  const hasDecimals = Math.abs(num % 1) > 0.004;
  return `৳${num.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

/* Cart storage shared between Landing & Customer Dashboard */
const Cart = {
  key: 'meallink_cart',
  get() {
    try {
      return JSON.parse(localStorage.getItem(this.key) || '[]');
    } catch {
      return [];
    }
  },
  add(item) {
    const list = this.get();
    const idx = list.findIndex((x) => x.item_id === item.item_id);
    if (idx >= 0) {
      list[idx].qty = (list[idx].qty || 1) + 1;
    } else {
      list.push({
        item_id: item.item_id,
        item_name: item.item_name,
        category: item.category,
        price: Number(item.price || 0),
        restaurant_id: item.restaurant_id,
        restaurant_name: item.restaurant_name || '',
        image_url: item.image_url,
        qty: 1,
      });
    }
    localStorage.setItem(this.key, JSON.stringify(list));
    this.updateBadges();
    showToast(`Added "${item.item_name}" to cart.`, 'success');
  },
  remove(itemId) {
    const list = this.get().filter((x) => x.item_id !== itemId);
    localStorage.setItem(this.key, JSON.stringify(list));
    this.updateBadges();
  },
  clear() {
    localStorage.removeItem(this.key);
    this.updateBadges();
  },
  count() {
    return this.get().reduce((acc, x) => acc + (x.qty || 1), 0);
  },
  updateBadges() {
    document.querySelectorAll('[data-cart-count]').forEach((el) => {
      el.textContent = String(this.count());
    });
  },
};
