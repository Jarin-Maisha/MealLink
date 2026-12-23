/* Landing Page — Signature Swipeable Food Cards, Plans, Restaurants & Cart */

let allItems = [];
let activeCategory = 'All';
let heroIndex = 0;

document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('brand-mount').innerHTML = brandLogoHtml();
  Cart.updateBadges();
  updateHeaderAuth();

  document.querySelectorAll('#category-filters .filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#category-filters .filter-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategory = btn.dataset.cat;
      renderFoodGrid();
    });
  });

  await loadCatalog();
});

function updateHeaderAuth() {
  const user = API.getUser();
  const btn = document.getElementById('nav-auth-btn');
  if (user && API.getToken()) {
    btn.textContent = `${user.full_name.split(' ')[0]}'s Dashboard`;
    btn.href = API.roleHome(user.role);
  }
}

async function loadCatalog() {
  try {
    const [restRes, planRes, itemRes] = await Promise.all([
      API.get('/api/catalog/restaurants'),
      API.get('/api/catalog/plans'),
      API.get('/api/catalog/items'),
    ]);

    allItems = itemRes.items || [];
    document.getElementById('stat-restaurants').textContent = (restRes.restaurants || []).length;
    document.getElementById('stat-plans').textContent = (planRes.plans || []).length;
    document.getElementById('stat-dishes').textContent = allItems.length;

    renderHeroCard();
    renderFoodGrid();
    renderPlans(planRes.plans || []);
    renderRestaurants(restRes.restaurants || []);
  } catch (err) {
    document.getElementById('food-grid').innerHTML =
      `<div class="empty-state" style="grid-column:1/-1;">Unable to load menu from FastAPI/MariaDB right now.<br><small>${escapeHtml(err.message)}</small></div>`;
  }
}

function renderHeroCard() {
  const mount = document.getElementById('hero-swipe-card');
  if (!allItems.length) return;
  const item = allItems[heroIndex % allItems.length];
  mount.innerHTML = buildFoodCard(item, { swipeHandler: 'cycleHeroCard()' });
}

function cycleHeroCard() {
  heroIndex = (heroIndex + 1) % allItems.length;
  renderHeroCard();
}

function renderFoodGrid() {
  const grid = document.getElementById('food-grid');
  const filtered = activeCategory === 'All'
    ? allItems
    : allItems.filter((i) => i.category === activeCategory);

  if (!filtered.length) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No dishes match this category yet.</div>';
    return;
  }

  grid.innerHTML = filtered
    .map((item, idx) => buildFoodCard(item, { swipeHandler: `swipeGridCard(${idx})` }))
    .join('');
}

function swipeGridCard(idx) {
  const filtered = activeCategory === 'All'
    ? allItems
    : allItems.filter((i) => i.category === activeCategory);
  if (filtered.length < 2) return;
  const nextItem = filtered[(idx + 1) % filtered.length];
  const cards = document.querySelectorAll('#food-grid .food-card');
  const card = cards[idx];
  if (card) {
    card.outerHTML = buildFoodCard(nextItem, { swipeHandler: `swipeGridCard(${(idx + 1) % filtered.length})` });
  }
}

function renderPlans(plans) {
  const grid = document.getElementById('plans-grid');
  grid.innerHTML = plans
    .map((p) => {
      const catCls = categoryClass(p.specialty_category);
      return `
        <article class="surface-card ${catCls}" style="display:flex; flex-direction:column;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span class="badge ${categoryBadgeClass(p.specialty_category)}">${escapeHtml(p.restaurant_name)}</span>
            <span class="badge">${p.meals_per_month} meals/mo</span>
          </div>
          <h3 style="margin-top:12px; font-size:1.18rem;">${escapeHtml(p.plan_name)}</h3>
          <div class="plan-price">${fmtMoney(p.monthly_price)} <small>/ month</small></div>
          <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:8px;">${escapeHtml(p.meal_slots)}</p>
          <p style="font-size:0.9rem; color:var(--text-body); margin-bottom:18px; flex:1;">${escapeHtml(p.description || '')}</p>
          <button type="button" class="btn btn-cat-solid" onclick="goSubscribe(${p.plan_id})">Subscribe to Plan</button>
        </article>
      `;
    })
    .join('');
}

function renderRestaurants(restaurants) {
  const grid = document.getElementById('restaurants-grid');
  grid.innerHTML = restaurants
    .map((r) => {
      const catCls = categoryClass(r.specialty_category);
      return `
        <article class="surface-card ${catCls}">
          <div style="display:flex; align-items:center; gap:12px; margin-bottom:12px;">
            <span class="icon-circle">${categoryIconSvg(r.specialty_category, 20)}</span>
            <div>
              <h3 style="font-size:1.1rem; color:var(--cat);">${escapeHtml(r.restaurant_name)}</h3>
              <span style="font-size:0.8rem; color:var(--text-muted);">${escapeHtml(r.specialty_category)} Kitchen</span>
            </div>
          </div>
          <p style="font-size:0.9rem; color:var(--text-body); margin-bottom:14px;">${escapeHtml(r.description || '')}</p>
          <div style="font-size:0.82rem; color:var(--text-muted); border-top:1px solid var(--border-delicate); padding-top:10px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
            <span>${escapeHtml(r.location)}</span>
            <span>${r.plan_count} plans • ${r.dish_count} dishes</span>
          </div>
        </article>
      `;
    })
    .join('');
}

function handleAddToCart(item) {
  Cart.add(item);
}

function handleOrderNow(item) {
  Cart.add(item);
  const user = API.getUser();
  if (user && API.getToken() && user.role === 'customer') {
    window.location.href = `/customer.html?tab=calendar&item=${item.item_id}`;
  } else {
    window.location.href = '/auth.html?next=/customer.html?tab=calendar';
  }
}

function goSubscribe(planId) {
  const user = API.getUser();
  if (user && API.getToken() && user.role === 'customer') {
    window.location.href = `/customer.html?tab=plans&plan=${planId}`;
  } else {
    window.location.href = `/auth.html?next=/customer.html?tab=plans`;
  }
}

function openCartDrawer() {
  renderCartItems();
  document.getElementById('cart-drawer').classList.add('open');
}

function closeCartDrawer() {
  document.getElementById('cart-drawer').classList.remove('open');
}

function renderCartItems() {
  const list = Cart.get();
  const mount = document.getElementById('cart-items');
  if (!list.length) {
    mount.innerHTML = '<div class="empty-state">Your cart is empty. Add a dish to start planning!</div>';
    document.getElementById('cart-total').textContent = '$0.00';
    return;
  }
  let total = 0;
  mount.innerHTML = list
    .map((x) => {
      const sub = x.price * (x.qty || 1);
      total += sub;
      return `
        <div style="display:flex; gap:12px; align-items:center; padding:12px 0; border-bottom:1px solid var(--border-delicate);">
          <img src="${escapeHtml(x.image_url)}" alt="${escapeHtml(x.item_name)}" style="width:58px; height:48px; object-fit:cover; border-radius:10px;">
          <div style="flex:1; min-width:0;">
            <strong style="font-size:0.9rem; display:block;">${escapeHtml(x.item_name)}</strong>
            <span style="font-size:0.78rem; color:var(--text-muted);">${x.qty || 1} × ${fmtMoney(x.price)}</span>
          </div>
          <button type="button" class="btn btn-soft btn-sm" onclick="Cart.remove(${x.item_id}); renderCartItems();">×</button>
        </div>
      `;
    })
    .join('');
  document.getElementById('cart-total').textContent = fmtMoney(total);
}

function proceedFromCart() {
  const user = API.getUser();
  if (user && API.getToken() && user.role === 'customer') {
    window.location.href = '/customer.html?tab=calendar';
  } else {
    window.location.href = '/auth.html?next=/customer.html?tab=calendar';
  }
}
