/* Reusable MealLink UI Components & Category Identities */

function categoryClass(category) {
  if (category === 'Seafood') return 'cat-seafood';
  if (category === 'BBQ / Meat') return 'cat-bbq';
  return 'cat-vegetarian';
}

function categoryBadgeClass(category) {
  if (category === 'Seafood') return 'badge-seafood';
  if (category === 'BBQ / Meat') return 'badge-bbq';
  return 'badge-veg';
}

function categoryIconSvg(category, size = 16) {
  if (category === 'Seafood') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12c2.5-4 6.5-6 10-6 4 0 7 2 10 6-3 4-6 6-10 6-3.5 0-7.5-2-10-6z"/><path d="M18 12l4-3v6l-4-3z"/><circle cx="8" cy="11" r="1"/></svg>`;
  }
  if (category === 'BBQ / Meat') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c.5 3.5-2.5 5-2.5 8.5a4.5 4.5 0 0 0 9 0C18.5 7 15 4 12 2z"/><path d="M9.5 14.5a3 3 0 0 0 5 0"/></svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`;
}

function brandLogoHtml() {
  return `
    <a href="/" class="brand">
      <span class="brand-mark">${categoryIconSvg('Vegetarian', 20)}</span>
      <span>
        MealLink
        <span class="brand-sub">Your Meals, Your Budget, Your Way.</span>
      </span>
    </a>
  `;
}

/**
 * Signature Food Card (Strictly follows prompt's top-to-bottom layout):
 * 1. Large rounded food image with subtle "Swipe →" overlay
 * 2. Thin decorative divider with small food-related icon
 * 3. Prominent bold food name in category colour
 * 4. Three short characteristics separated by dots
 * 5. Short centred food description
 * 6. Outlined "Add to cart" & solid "Order Now" pill buttons
 */
function buildFoodCard(item, options = {}) {
  const catCls = categoryClass(item.category);
  const icon = categoryIconSvg(item.category, 15);
  const traits = [
    item.highlight_1 || `${item.calories} kcal`,
    item.highlight_2 || (item.is_gluten_free ? 'Gluten-Free' : 'Fresh Daily'),
    item.highlight_3 || 'Chef Special',
  ].join(' • ');

  const conflict = item.conflict_info;
  const allergenBanner = conflict && conflict.has_conflict
    ? `<div class="allergen-pill">⚠ ${escapeHtml(
        [
          ...(conflict.allergen_conflicts || []).map((a) => `${a.name} allergy`),
          ...(conflict.diet_violations || []),
        ].join(', ')
      )}</div>`
    : '';

  const imgSrc = item.image_url || '/assets/images/garden-harvest-bowl.jpg';
  const payload = escapeHtml(JSON.stringify(item));

  return `
    <article class="food-card ${catCls}" data-item-id="${item.item_id}" data-category="${escapeHtml(item.category)}">
      <div class="food-card-media" ${options.swipeHandler ? `onclick="${options.swipeHandler}"` : ''} title="Click to swipe to next dish">
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.item_name)}" loading="lazy">
        <span class="card-cat-tag">${escapeHtml(item.category)}</span>
        <span class="food-card-price-tag">${fmtMoney(item.price)}</span>
        <span class="swipe-overlay">Swipe →</span>
      </div>
      <div class="food-divider">
        <span class="food-divider-icon">${icon}</span>
      </div>
      <h3 class="food-card-title">${escapeHtml(item.item_name)}</h3>
      <div class="food-card-traits">${escapeHtml(traits)}</div>
      ${allergenBanner}
      <p class="food-card-desc">${escapeHtml(item.description)}</p>
      <div class="food-card-actions">
        <button type="button" class="btn btn-cat-outline" onclick='handleAddToCart(${payload})'>Add to cart</button>
        <button type="button" class="btn btn-cat-solid" onclick='handleOrderNow(${payload})'>Order Now</button>
      </div>
    </article>
  `;
}

function dietaryBadges(item) {
  const tags = [];
  if (item.is_vegetarian) tags.push('<span class="badge badge-veg">Vegetarian</span>');
  if (item.is_non_veg) tags.push('<span class="badge badge-bbq">Non-Veg</span>');
  if (item.is_gluten_free) tags.push('<span class="badge badge-info">Gluten-Free</span>');
  if (item.is_keto) tags.push('<span class="badge badge-warning">Keto</span>');
  if (item.is_lactose_free) tags.push('<span class="badge badge-success">Lactose-Free</span>');
  return tags.join(' ');
}

function statusBadge(status) {
  const s = String(status || '').toLowerCase();
  const map = {
    active: 'badge-success',
    paid: 'badge-success',
    delivered: 'badge-success',
    collected: 'badge-success',
    completed: 'badge-success',
    resolved: 'badge-success',
    ready: 'badge-info',
    booked: 'badge-info',
    modified: 'badge-warning',
    partial: 'badge-warning',
    in_progress: 'badge-warning',
    investigating: 'badge-warning',
    pending: 'badge-warning',
    unpaid: 'badge-danger',
    cancelled: 'badge-danger',
    missed: 'badge-danger',
    open: 'badge-danger',
    expired: 'badge',
    paused: 'badge-warning',
  };
  return `<span class="badge ${map[s] || ''}">${escapeHtml(s.replace('_', ' '))}</span>`;
}

function starIcons(n) {
  const count = Math.max(0, Math.min(5, Math.round(Number(n || 0))));
  return '★'.repeat(count) + '☆'.repeat(5 - count);
}

/* Load Google Fonts non-blocking only when online so offline/LAN loads stay instant */
(function loadWebFontsWhenOnline() {
  if (typeof document === 'undefined' || !navigator.onLine) return;
  if (document.getElementById('ml-webfonts')) return;
  const link = document.createElement('link');
  link.id = 'ml-webfonts';
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700&family=Poppins:wght@500;600;700&display=swap';
  document.head.appendChild(link);
})();
