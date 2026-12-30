/* Customer Dashboard — All 9 Core + Extension Features */

function getSystemTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getSystemMonthStr() {
  return getSystemTodayStr().slice(0, 7);
}

function populateDynamicMonthPicker(selectedMonth) {
  const sel = document.getElementById('month-picker');
  if (!sel) return;
  const now = new Date();
  const options = [];
  for (let offset = -1; offset <= 4; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    options.push(`<option value="${val}" ${val === selectedMonth ? 'selected' : ''}>${label}</option>`);
  }
  sel.innerHTML = options.join('');
}

let currentUser = null;
let currentTab = 'overview';
let currentMonth = getSystemMonthStr();
let systemToday = getSystemTodayStr();
let activeSub = null;
let allSubs = [];
let calendarCache = null;
let catalogItemsCache = [];
window._highlightPlanId = null;

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = API.requireRole(['customer']);
  if (!currentUser) return;

  document.getElementById('brand-mount').innerHTML = brandLogoHtml();
  document.getElementById('sidebar-user-name').textContent = currentUser.full_name;
  document.getElementById('sidebar-user-meta').textContent =
    currentUser.customer_type === 'membership_holder' ? 'Membership Holder' : 'Regular Customer';

  populateDynamicMonthPicker(currentMonth);

  // Sync any items added from the public Menu (localStorage) into DB Cart
  const localCart = Cart.get();
  if (localCart.length > 0) {
    try {
      await API.post('/api/customer/cart/sync', {
        items: localCart.map((x) => ({
          item_id: x.item_id,
          quantity: x.qty || 1,
          selected_date: systemToday,
        })),
      });
      Cart.clear();
    } catch {
      // keep local cart if sync fails transiently
    }
  }

  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  if (tabParam) currentTab = tabParam;

  await refreshDashboardMeta();
  switchTab(currentTab);
});

async function refreshDashboardMeta() {
  const data = await API.get(`/api/customer/dashboard?month=${currentMonth}`);
  if (data.today) systemToday = data.today;
  allSubs = data.subscriptions || [];
  activeSub = data.active_subscription;
  const badge = document.getElementById('notif-badge');
  if (data.unread_count > 0) {
    badge.style.display = 'inline-flex';
    badge.textContent = data.unread_count;
  } else {
    badge.style.display = 'none';
  }
  return data;
}

function changeMonth(m) {
  currentMonth = m;
  refreshDashboardMeta().then(() => switchTab(currentTab));
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.side-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  const map = {
    overview: renderOverview,
    calendar: renderCalendar,
    plans: renderPlans,
    budget: renderBudget,
    consumption: renderConsumption,
    invoices: renderInvoices,
    preferences: renderPreferences,
    notifications: renderNotifications,
  };
  (map[tab] || renderOverview)();
}

/* ------------------------------------------------------------------ OVERVIEW */
async function renderOverview() {
  const main = document.getElementById('cust-main');
  try {
    const data = await refreshDashboardMeta();
    const s = data.active_subscription;
    const c = data.counts || {};
    const sp = data.spending || {};
    const totalSpend = Number(sp.total_actual_spend || 0);
    const cap = Number(sp.initial_budget || 0);
    const remaining = Number(sp.remaining_budget || 0);
    const pct = Number(sp.budget_used_pct || 0);
    const overBudget = Boolean(sp.is_over_budget);
    const spendColor = overBudget ? 'var(--danger)' : 'var(--vegetarian)';
    const remColor = remaining < 0 || overBudget ? 'var(--danger)' : 'var(--vegetarian)';
    const fillCls = overBudget ? 'danger' : pct >= 80 ? 'warn' : '';
    const pendingCount = (data.pending_subscriptions || []).length;

    let alertHtml = '';
    if (overBudget) {
      alertHtml = `<div class="alert-banner alert-danger"><span><strong>Budget Exceeded:</strong> You have spent ${fmtMoney(totalSpend)} of your ${fmtMoney(cap)} budget. Remaining: <strong>${fmtMoney(remaining)}</strong>.</span><button class="btn btn-danger btn-sm" onclick="switchTab('budget')">View Expenses</button></div>`;
    } else if (cap > 0 && pct >= 80) {
      alertHtml = `<div class="alert-banner alert-warning"><span><strong>Approaching Monthly Budget:</strong> You have used ${pct.toFixed(1)}% of ${fmtMoney(cap)}. Remaining: <strong>${fmtMoney(remaining)}</strong>.</span><button class="btn btn-outline btn-sm" onclick="switchTab('budget')">View Expenses</button></div>`;
    }

    const pendingBanner = pendingCount > 0
      ? `<div class="alert-banner alert-info"><span><strong>${pendingCount} Pending Meal Plan${pendingCount > 1 ? 's' : ''}:</strong> Awaiting payment (not counted in Actual Spend).</span><button class="btn btn-primary btn-sm" onclick="switchTab('invoices')">Pay Now</button></div>`
      : '';

    main.innerHTML = `
      <div class="dash-header">
        <div>
          <h1>Welcome back, ${escapeHtml(currentUser.full_name.split(' ')[0])}</h1>
          <p>${s ? `${escapeHtml(s.plan_name)} • ${escapeHtml(s.restaurant_name)} (${currentMonth})` : `No active subscription for ${currentMonth}`}</p>
        </div>
        <button class="btn btn-primary" onclick="switchTab('calendar')">+ Book Meals</button>
      </div>
      ${alertHtml}
      ${pendingBanner}
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Actual Spent</div>
          <div class="kpi-value" style="color:${spendColor};">${fmtMoney(totalSpend)}</div>
          <div class="kpi-sub">Plans: ${fmtMoney(sp.meal_plan_expenses || 0)} • Cart: ${fmtMoney(sp.cart_expenses || 0)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Remaining Budget</div>
          <div class="kpi-value" style="color:${remColor};">${fmtMoney(remaining)}</div>
          <div class="kpi-sub">Initial Budget: ${fmtMoney(cap)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Meals Booked</div>
          <div class="kpi-value">${s ? s.meals_booked : 0} / ${s ? s.meals_per_month : 0}</div>
          <div class="kpi-sub">${c.upcoming_count || 0} upcoming • ${c.cancelled_count || 0} cancelled</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Delivered</div>
          <div class="kpi-value" style="color:var(--bbq);">${c.delivered_count || 0}</div>
          <div class="kpi-sub">${c.missed_count || 0} missed (৳0 charged)</div>
        </div>
      </div>

      ${(cap > 0 || totalSpend > 0) ? `
        <div class="surface-card" style="margin-bottom:22px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <strong>Monthly Budget Utilization (${currentMonth})</strong>
            <span class="badge ${overBudget ? 'badge-danger' : pct >= 80 ? 'badge-warning' : 'badge-success'}">${pct.toFixed(1)}% Used</span>
          </div>
          <div class="progress-track"><div class="progress-fill ${fillCls}" style="width:${Math.min(Math.max(pct, 0), 100)}%;"></div></div>
          <div style="display:flex; justify-content:space-between; font-size:0.84rem; color:var(--text-muted); flex-wrap:wrap; gap:6px;">
            <span style="color:${spendColor}; font-weight:600;">Actual Spend: ${fmtMoney(totalSpend)}</span>
            <span>Meal Plans: ${fmtMoney(sp.meal_plan_expenses || 0)}</span>
            <span>Cart Items: ${fmtMoney(sp.cart_expenses || 0)}</span>
            <span style="color:${remColor}; font-weight:600;">Remaining: ${fmtMoney(remaining)}</span>
          </div>
        </div>
      ` : ''}

      <div class="cards-2">
        <div class="surface-card">
          <h3 style="margin-bottom:14px;">Upcoming Booked Meals</h3>
          ${(data.upcoming_bookings || []).length ? (data.upcoming_bookings || []).map((b) => `
            <div style="display:flex; align-items:center; gap:12px; padding:10px 0; border-bottom:1px solid var(--border-delicate);">
              <img src="${escapeHtml(b.image_url || '/assets/images/honey-garlic-salmon.jpg')}" style="width:54px; height:44px; object-fit:cover; border-radius:10px;">
              <div style="flex:1; min-width:0;">
                <strong style="font-size:0.9rem;">${escapeHtml(b.item_name)}</strong>
                <div style="font-size:0.78rem; color:var(--text-muted);">${b.menu_date} • ${b.meal_slot} • ${b.quantity}× ${b.portion_size}</div>
              </div>
              <span style="font-weight:700; font-size:0.88rem;">${fmtMoney(b.meal_cost)}</span>
            </div>
          `).join('') : '<div class="empty-state">No upcoming meals booked yet.</div>'}
        </div>

        <div class="surface-card">
          <h3 style="margin-bottom:14px;">Recent Alerts &amp; Updates</h3>
          ${(data.notifications || []).slice(0, 5).map((n) => `
            <div style="padding:10px 0; border-bottom:1px solid var(--border-delicate);">
              <div style="display:flex; justify-content:space-between; gap:8px;">
                <strong style="font-size:0.88rem;">${escapeHtml(n.title)}</strong>
                <span class="badge ${n.category === 'budget' ? 'badge-warning' : n.category === 'allergen' ? 'badge-danger' : 'badge-info'}">${escapeHtml(n.category.replace('_', ' '))}</span>
              </div>
              <p style="font-size:0.82rem; color:var(--text-body); margin-top:3px;">${escapeHtml(n.message)}</p>
            </div>
          `).join('') || '<div class="empty-state">All caught up!</div>'}
        </div>
      </div>
    `;
  } catch (err) {
    main.innerHTML = `<div class="alert-banner alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

/* ------------------------------------------------------------------ CALENDAR */
async function renderCalendar() {
  const main = document.getElementById('cust-main');
  try {
    const restFilter = activeSub ? activeSub.restaurant_id : '';
    const [data, itemsRes] = await Promise.all([
      API.get(`/api/customer/calendar?month=${currentMonth}${restFilter ? `&restaurant_id=${restFilter}` : ''}`),
      catalogItemsCache.length ? Promise.resolve({ items: catalogItemsCache }) : API.get('/api/catalog/items'),
    ]);
    calendarCache = data;
    catalogItemsCache = itemsRes.items || [];
    const today = data.today || getSystemTodayStr();
    systemToday = today;

    const [yr, mo] = currentMonth.split('-').map(Number);
    const firstDay = new Date(yr, mo - 1, 1).getDay();
    const daysInMonth = new Date(yr, mo, 0).getDate();

    const byDateMenu = {};
    (data.menu_entries || []).forEach((e) => {
      (byDateMenu[e.menu_date] = byDateMenu[e.menu_date] || []).push(e);
    });
    const byDateBook = {};
    (data.bookings || []).forEach((b) => {
      (byDateBook[b.menu_date] = byDateBook[b.menu_date] || []).push(b);
    });
    const byDateCart = {};
    (data.cart_items || []).forEach((ci) => {
      (byDateCart[ci.selected_date] = byDateCart[ci.selected_date] || []).push(ci);
    });

    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let cells = weekdays.map((w) => `<div class="cal-weekday">${w}</div>`).join('');
    for (let i = 0; i < firstDay; i++) cells += `<div class="cal-day empty"></div>`;

    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${currentMonth}-${String(d).padStart(2, '0')}`;
      const isPast = ds < today;
      const isToday = ds === today;
      const booked = byDateBook[ds] || [];
      const cartOnDay = byDateCart[ds] || [];
      const menus = byDateMenu[ds] || [];

      const clickAttr = isPast ? '' : `onclick="openDayMenuModal('${ds}')"`;

      const chips = [
        ...booked.map((b) => `
          <div class="cal-chip booked ${b.status === 'cancelled' ? 'cancelled' : ''}" ${isPast ? 'style="pointer-events:none;"' : `onclick="openBookingDetailModal('${ds}', ${b.restaurant_id}, ${b.entry_no}, ${b.booking_no})"`} title="${escapeHtml(b.item_name)} (${b.status})">
            ✓ ${escapeHtml(b.meal_slot[0])}: ${escapeHtml(b.item_name)}
          </div>`),
        ...cartOnDay.map((ci) => `
          <div class="cal-chip ${ci.status === 'paid' ? 'booked' : 'menu-seafood'}" ${isPast ? 'style="pointer-events:none;"' : clickAttr} title="${escapeHtml(ci.item_name)} (${ci.status === 'paid' ? 'Paid' : 'In Cart'})">
            ${ci.status === 'paid' ? '✓' : '🛒'} ${escapeHtml(ci.item_name)} (${ci.quantity})
          </div>`),
        ...menus.slice(0, Math.max(0, 3 - booked.length - cartOnDay.length)).map((e) => {
          const cls = e.category === 'Seafood' ? 'menu-seafood' : e.category === 'BBQ / Meat' ? 'menu-bbq' : 'menu-veg';
          const warn = e.conflict_info && e.conflict_info.has_conflict ? '⚠ ' : '';
          return `<div class="cal-chip ${cls}" ${isPast ? 'style="pointer-events:none;"' : `onclick="openDayMenuModal('${ds}')"`} title="View menu for ${ds}">${warn}${escapeHtml(e.meal_slot[0])}: ${escapeHtml(e.item_name)}</div>`;
        }),
      ].join('');

      const shownMenuCount = Math.max(0, 3 - booked.length - cartOnDay.length);
      const more = menus.length > shownMenuCount && !isPast
        ? `<div style="font-size:0.7rem; color:var(--text-muted); cursor:pointer;" onclick="openDayMenuModal('${ds}')">+${menus.length - shownMenuCount} more</div>`
        : '';

      cells += `
        <div class="cal-day ${isToday ? 'today' : ''}" ${isPast ? 'style="opacity:0.48; background:var(--bg-tint); cursor:not-allowed;" title="Past date (not selectable)"' : ''}>
          <div class="cal-day-num">
            <span>${d}${isToday ? ' <small style="color:var(--seafood); font-weight:700;">Today</small>' : ''}</span>
            ${!isPast ? `<button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px; font-size:0.7rem;" onclick="openDayMenuModal('${ds}')" title="Add food item or view menu">+</button>` : ''}
          </div>
          ${chips}${more}
        </div>`;
    }

    main.innerHTML = `
      <div class="dash-header">
        <div>
          <h1>Monthly Meal Calendar (${currentMonth})</h1>
          <p>Today: ${today} • Past dates are disabled. Select today or any future date to book meals or add items to Cart.</p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" onclick="shiftCalendarMonth(-1)">← Prev</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="shiftCalendarMonth(1)">Next →</button>
          <span class="badge badge-seafood">Seafood</span>
          <span class="badge badge-veg">Vegetarian</span>
          <span class="badge badge-bbq">BBQ / Meat</span>
          <span class="badge badge-success">✓ Booked / Paid</span>
        </div>
      </div>
      ${!activeSub ? `<div class="alert-banner alert-warning">You can still add individual food items to your Cart for any future date. Activate a meal plan to book plan meals. <button class="btn btn-primary btn-sm" onclick="switchTab('plans')">Browse Plans</button></div>` : ''}
      <div class="calendar-grid">${cells}</div>
    `;
  } catch (err) {
    main.innerHTML = `<div class="alert-banner alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

function shiftCalendarMonth(delta) {
  const [yr, mo] = currentMonth.split('-').map(Number);
  const d = new Date(yr, mo - 1 + delta, 1);
  currentMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  populateDynamicMonthPicker(currentMonth);
  const sel = document.getElementById('month-picker');
  if (sel && ![...sel.options].some((o) => o.value === currentMonth)) {
    const opt = document.createElement('option');
    opt.value = currentMonth;
    opt.textContent = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    opt.selected = true;
    sel.appendChild(opt);
  }
  refreshDashboardMeta().then(() => renderCalendar());
}

function openDayMenuModal(dateStr) {
  if (dateStr < systemToday) {
    showToast('Past dates cannot be selected.', 'warning');
    return;
  }
  const entries = (calendarCache.menu_entries || []).filter((e) => e.menu_date === dateStr);
  const cartOnDay = (calendarCache.cart_items || []).filter((ci) => ci.selected_date === dateStr);

  const cartSection = cartOnDay.length ? `
    <div style="margin-bottom:14px;">
      <strong style="font-size:0.86rem; display:block; margin-bottom:6px;">Your Selected Cart Items (${dateStr})</strong>
      ${cartOnDay.map((ci) => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-radius:10px; background:var(--bg-tint); margin-bottom:6px;">
          <div>
            <strong>${escapeHtml(ci.item_name)}</strong>
            <div style="font-size:0.78rem; color:var(--text-muted);">${ci.quantity} × ${fmtMoney(ci.unit_price)} = ${fmtMoney(ci.quantity * ci.unit_price)}</div>
          </div>
          ${ci.status === 'paid'
            ? '<span class="badge badge-success">Paid</span>'
            : `<button type="button" class="btn btn-danger btn-sm" onclick="removeCalendarCartItem(${ci.cart_item_id}, '${dateStr}')">Remove</button>`}
        </div>
      `).join('')}
    </div>
  ` : '';

  const menuSection = entries.length ? `
    <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:10px;">
      Booking cutoff: <strong>${escapeHtml(entries[0].booking_cutoff_time)}</strong> •
      Modify cutoff: <strong>${escapeHtml(entries[0].modify_cutoff_time)}</strong>
    </p>
    ${entries.map((e) => {
      const conflict = e.conflict_info;
      const warnHtml = conflict && conflict.has_conflict
        ? `<div class="alert-banner alert-danger" style="padding:8px 12px; font-size:0.8rem; margin:8px 0;">
            ⚠ Conflict: ${escapeHtml([
              ...(conflict.allergen_conflicts || []).map((a) => `${a.name} allergy (${a.severity})`),
              ...(conflict.diet_violations || []),
            ].join(', '))}
          </div>`
        : '';
      return `
        <div class="surface-card ${categoryClass(e.category)}" style="padding:14px; margin-bottom:12px; box-shadow:none;">
          <div style="display:flex; gap:12px; align-items:center;">
            <img src="${escapeHtml(e.image_url)}" style="width:74px; height:58px; object-fit:cover; border-radius:12px;">
            <div style="flex:1;">
              <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
                <strong style="color:var(--cat);">${escapeHtml(e.item_name)}</strong>
                <span style="font-weight:700;">${fmtMoney(e.price_on_day)}</span>
              </div>
              <div style="font-size:0.78rem; color:var(--text-muted);">
                ${e.meal_slot} • ${e.calories} kcal • ${e.remaining_qty}/${e.available_qty} left
                ${e.allergens ? ` • Contains: ${escapeHtml(e.allergens)}` : ''}
              </div>
            </div>
          </div>
          ${warnHtml}
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:10px;">
            <input type="number" id="qty-${e.entry_no}" class="form-control" value="1" min="1" max="${Math.max(1, e.remaining_qty)}" style="width:72px; padding:6px 10px;">
            <select id="por-${e.entry_no}" class="form-control" style="width:110px; padding:6px 10px;">
              <option value="small">Small</option>
              <option value="regular" selected>Regular</option>
              <option value="large">Large</option>
            </select>
            <input type="text" id="req-${e.entry_no}" class="form-control" placeholder="Special request..." style="flex:1; min-width:120px; padding:6px 10px;">
            <button type="button" class="btn btn-outline btn-sm" onclick="addMenuDishToCart(${e.item_id}, '${dateStr}', ${e.entry_no})">Add to Cart</button>
            <button type="button" class="btn btn-cat-solid btn-sm" ${(!e.can_book || e.remaining_qty <= 0 || !activeSub) ? 'disabled' : ''}
              onclick="submitBooking(${e.restaurant_id}, '${e.menu_date}', ${e.entry_no}, ${conflict && conflict.has_conflict ? 'true' : 'false'})">
              ${!e.can_book ? 'Cutoff Passed' : e.remaining_qty <= 0 ? 'Sold Out' : 'Book Meal'}
            </button>
          </div>
        </div>`;
    }).join('')}
  ` : `<p style="font-size:0.86rem; color:var(--text-muted); margin-bottom:12px;">No daily menu published yet for ${dateStr}. You can still add individual food items from the catalog to your Cart below.</p>`;

  const quickAddSection = `
    <div style="border-top:1px solid var(--border-delicate); padding-top:12px; margin-top:8px;">
      <strong style="font-size:0.86rem; display:block; margin-bottom:8px;">Add Individual Food Item to Cart (${dateStr})</strong>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <select id="cal-cart-item" class="form-control" style="flex:1; min-width:180px;">
          ${catalogItemsCache.map((i) => `<option value="${i.item_id}">${escapeHtml(i.item_name)} (${fmtMoney(i.price)} • ${i.calories} kcal)</option>`).join('')}
        </select>
        <input id="cal-cart-qty" type="number" class="form-control" value="1" min="1" max="20" style="width:72px;">
        <button type="button" class="btn btn-primary btn-sm" onclick="addCatalogItemToCart('${dateStr}')">+ Add to Cart</button>
      </div>
    </div>
  `;

  openModal(`Meals & Cart for ${dateStr}`, cartSection + menuSection + quickAddSection);
}

async function addMenuDishToCart(itemId, dateStr, entryNo) {
  const qty = Number(document.getElementById(`qty-${entryNo}`)?.value || 1);
  try {
    const res = await API.post('/api/customer/cart', { item_id: itemId, selected_date: dateStr, quantity: qty });
    showToast(res.message, 'success');
    await renderCalendar();
    openDayMenuModal(dateStr);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function addCatalogItemToCart(dateStr) {
  const itemId = Number(document.getElementById('cal-cart-item').value);
  const qty = Number(document.getElementById('cal-cart-qty').value || 1);
  try {
    const res = await API.post('/api/customer/cart', { item_id: itemId, selected_date: dateStr, quantity: qty });
    showToast(res.message, 'success');
    await renderCalendar();
    openDayMenuModal(dateStr);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function removeCalendarCartItem(cartItemId, dateStr) {
  try {
    const res = await API.del(`/api/customer/cart/${cartItemId}`);
    showToast(res.message, 'success');
    await renderCalendar();
    openDayMenuModal(dateStr);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function submitBooking(restaurantId, menuDate, entryNo, hasConflict, acknowledged = false) {
  if (!activeSub) {
    showToast('Activate a monthly meal plan first.', 'warning');
    return;
  }
  if (hasConflict && !acknowledged) {
    const ok = confirm('⚠ Allergen or dietary restriction conflict detected for this dish. Do you still want to proceed?');
    if (!ok) return;
    acknowledged = true;
  }
  try {
    const res = await API.post('/api/customer/bookings', {
      subscription_id: activeSub.subscription_id,
      restaurant_id: restaurantId,
      menu_date: menuDate,
      entry_no: entryNo,
      quantity: Number(document.getElementById(`qty-${entryNo}`).value || 1),
      portion_size: document.getElementById(`por-${entryNo}`).value,
      special_request: document.getElementById(`req-${entryNo}`).value.trim() || null,
      allergen_acknowledged: acknowledged,
    });
    showToast(res.message, 'success');
    if (res.budget_alert) showToast(res.budget_alert.title, 'warning');
    closeModal();
    await refreshDashboardMeta();
    renderCalendar();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openBookingDetailModal(dateStr, restId, entryNo, bookingNo) {
  const b = (calendarCache.bookings || []).find(
    (x) => x.menu_date === dateStr && x.restaurant_id === restId && x.entry_no === entryNo && x.booking_no === bookingNo
  );
  if (!b) return;
  const editable = b.can_modify && ['booked', 'modified'].includes(b.status);
  const html = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
      <strong>${escapeHtml(b.item_name)}</strong>
      ${statusBadge(b.status)}
    </div>
    <p style="font-size:0.86rem; color:var(--text-muted); margin-bottom:14px;">
      ${b.menu_date} • ${b.meal_slot} • ${escapeHtml(b.restaurant_name)}<br>
      Modify cutoff: ${escapeHtml(b.modify_cutoff_time)}
    </p>
    <div class="form-grid">
      <div class="form-group">
        <label>Quantity</label>
        <input type="number" id="mod-qty" class="form-control" value="${b.quantity}" min="1" max="10" ${editable ? '' : 'disabled'}>
      </div>
      <div class="form-group">
        <label>Portion Size</label>
        <select id="mod-por" class="form-control" ${editable ? '' : 'disabled'}>
          <option value="small" ${b.portion_size === 'small' ? 'selected' : ''}>Small</option>
          <option value="regular" ${b.portion_size === 'regular' ? 'selected' : ''}>Regular</option>
          <option value="large" ${b.portion_size === 'large' ? 'selected' : ''}>Large</option>
        </select>
      </div>
      <div class="form-group full">
        <label>Special Request</label>
        <input type="text" id="mod-req" class="form-control" value="${escapeHtml(b.special_request || '')}" ${editable ? '' : 'disabled'}>
      </div>
    </div>
    <div style="display:flex; gap:10px; justify-content:space-between; margin-top:8px;">
      ${editable ? `
        <button class="btn btn-danger btn-sm" onclick="cancelBooking(${restId}, '${dateStr}', ${entryNo}, ${bookingNo})">Cancel Booking</button>
        <button class="btn btn-primary btn-sm" onclick="saveModifyBooking(${restId}, '${dateStr}', ${entryNo}, ${bookingNo})">Save Changes</button>
      ` : `<span style="font-size:0.82rem; color:var(--text-muted);">Cutoff passed or meal already finalized.</span>`}
    </div>
  `;
  openModal('Manage Meal Booking', html);
}

async function saveModifyBooking(restId, dateStr, entryNo, bookingNo) {
  try {
    const res = await API.put(`/api/customer/bookings/${restId}/${dateStr}/${entryNo}/${bookingNo}`, {
      quantity: Number(document.getElementById('mod-qty').value),
      portion_size: document.getElementById('mod-por').value,
      special_request: document.getElementById('mod-req').value.trim() || null,
    });
    showToast(res.message, 'success');
    closeModal();
    renderCalendar();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function cancelBooking(restId, dateStr, entryNo, bookingNo) {
  if (!confirm('Cancel this booked meal? You will not be charged.')) return;
  try {
    const res = await API.del(`/api/customer/bookings/${restId}/${dateStr}/${entryNo}/${bookingNo}`);
    showToast(res.message, 'success');
    closeModal();
    await refreshDashboardMeta();
    renderCalendar();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ PLANS */
async function renderPlans() {
  const main = document.getElementById('cust-main');
  const [planRes, subRes] = await Promise.all([
    API.get('/api/catalog/plans'),
    API.get('/api/customer/subscriptions'),
  ]);
  const subs = subRes.subscriptions || [];

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Monthly Meal Plans &amp; Subscriptions</h1>
        <p>Selected meal plans remain <strong>Pending</strong> (Awaiting Payment) until payment is confirmed.</p>
      </div>
    </div>

    <h3 style="margin-bottom:12px;">Your Subscriptions</h3>
    <div class="table-wrap" style="margin-bottom:28px;">
      <table>
        <thead><tr><th>Month</th><th>Plan</th><th>Restaurant</th><th>Price</th><th>Meals Used</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${subs.map((s) => `
            <tr>
              <td><strong>${s.month_year}</strong></td>
              <td>${escapeHtml(s.plan_name)}</td>
              <td>${escapeHtml(s.restaurant_name)}</td>
              <td><strong>${fmtMoney(s.monthly_price)}</strong></td>
              <td>${s.meals_booked} / ${s.meals_per_month}</td>
              <td>
                ${s.status === 'pending'
                  ? `<span class="badge badge-warning">Pending • Awaiting Payment</span>`
                  : s.status === 'active'
                  ? `<span class="badge badge-success">Active</span>`
                  : statusBadge(s.status)}
              </td>
              <td style="display:flex; gap:6px; flex-wrap:wrap;">
                ${s.status === 'pending'
                  ? `<button class="btn btn-primary btn-sm" onclick="goPayMealPlan(${s.subscription_id})">Pay Now</button>
                     <button class="btn btn-danger btn-sm" onclick="removePendingPlan(${s.subscription_id})">Remove</button>`
                  : s.status === 'active'
                  ? '<span class="badge badge-success">Paid / Active</span>'
                  : '—'}
              </td>
            </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;">No subscriptions yet.</td></tr>'}
        </tbody>
      </table>
    </div>

    <h3 style="margin-bottom:12px;">Available Monthly Plans</h3>
    <div class="cards-3">
      ${(planRes.plans || []).map((p) => `
        <article class="surface-card ${categoryClass(p.specialty_category)}" style="display:flex; flex-direction:column;">
          <span class="badge ${categoryBadgeClass(p.specialty_category)}" style="align-self:flex-start;">${escapeHtml(p.restaurant_name)}</span>
          <h3 style="margin-top:10px;">${escapeHtml(p.plan_name)}</h3>
          <div class="plan-price">${fmtMoney(p.monthly_price)} <small>/ ${p.meals_per_month} meals</small></div>
          <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:8px;">${escapeHtml(p.meal_slots)}</p>
          <p style="font-size:0.88rem; color:var(--text-body); margin-bottom:16px; flex:1;">${escapeHtml(p.description || '')}</p>
          <button class="btn btn-cat-solid" onclick="openSubscribeModal(${p.plan_id}, '${escapeHtml(p.plan_name)}', ${p.monthly_price})">Select Plan for ${currentMonth}</button>
        </article>`).join('')}
    </div>
  `;
}

function goPayMealPlan(subId) {
  window._highlightPlanId = subId;
  switchTab('invoices');
}

async function removePendingPlan(subId) {
  if (!confirm('Remove this pending (unpaid) meal plan?')) return;
  try {
    const res = await API.del(`/api/customer/subscriptions/${subId}`);
    showToast(res.message, 'success');
    await refreshDashboardMeta();
    renderPlans();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openSubscribeModal(planId, planName, defaultPrice) {
  openModal(`Select Plan: ${planName}`, `
    <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:12px;">Plan price: <strong>${fmtMoney(defaultPrice)}</strong>. Added with <strong>Pending</strong> status until payment is confirmed.</p>
    <div class="form-group">
      <label>Month</label>
      <input type="text" id="sub-month" class="form-control" value="${currentMonth}" placeholder="YYYY-MM">
    </div>
    <div class="form-group">
      <label>Your Monthly Meal Budget (৳)</label>
      <input type="number" id="sub-budget" class="form-control" value="${defaultPrice}" step="1" min="10">
    </div>
    <div class="form-group">
      <label>Preferred Schedule</label>
      <input type="text" id="sub-sched" class="form-control" value="Mon-Sun • Lunch & Dinner">
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="confirmSubscribe(${planId})">Add Plan (Awaiting Payment)</button>
  `);
}

async function confirmSubscribe(planId) {
  try {
    const res = await API.post('/api/customer/subscriptions', {
      plan_id: planId,
      month_year: document.getElementById('sub-month').value.trim(),
      monthly_budget: Number(document.getElementById('sub-budget').value),
      preferred_schedule: document.getElementById('sub-sched').value.trim(),
    });
    showToast(res.message, 'success');
    closeModal();
    await refreshDashboardMeta();
    renderPlans();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ BUDGET */
async function renderBudget() {
  const main = document.getElementById('cust-main');
  const data = await API.get(`/api/customer/budget?month=${currentMonth}`);
  const s = (data.subscriptions || [])[0];
  const sp = data.spending || {};
  const totalSpend = Number(sp.total_actual_spend || 0);
  const cap = Number(sp.initial_budget || 0);
  const remaining = Number(sp.remaining_budget || 0);
  const overBudget = Boolean(sp.is_over_budget);
  const spendColor = overBudget ? 'var(--danger)' : 'var(--vegetarian)';
  const remColor = remaining < 0 || overBudget ? 'var(--danger)' : 'var(--vegetarian)';

  const planTxns = data.meal_plan_transactions || [];
  const legacyPays = data.legacy_payments || [];
  const cartTxns = data.cart_transactions || [];
  const daily = data.daily_expenses || [];
  const weekly = data.weekly_expenses || [];
  const maxDay = Math.max(...daily.map((d) => Number(d.day_cost)), 1);
  const maxWeek = Math.max(...weekly.map((w) => Number(w.week_cost)), 1);

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Budget &amp; Expenses (${currentMonth})</h1>
        <p>Only confirmed paid transactions contribute to Total Actual Spend. Remaining Budget = Initial Budget − Total Actual Spend.</p>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Initial Budget</div><div class="kpi-value">${fmtMoney(cap)}</div><div class="kpi-sub">${fmtMoney(sp.monthly_budget || 0)} + ${fmtMoney(sp.carried_fwd_credit || 0)} credit</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Actual Spend</div><div class="kpi-value" style="color:${spendColor};">${fmtMoney(totalSpend)}</div><div class="kpi-sub">${Number(sp.budget_used_pct || 0).toFixed(1)}% utilized</div></div>
      <div class="kpi-card"><div class="kpi-label">Remaining Budget</div><div class="kpi-value" style="color:${remColor};">${fmtMoney(remaining)}</div><div class="kpi-sub">${overBudget ? 'Budget exceeded' : 'Within budget'}</div></div>
      <div class="kpi-card"><div class="kpi-label">Expense Breakdown</div><div class="kpi-value" style="font-size:1.15rem; color:var(--seafood);">${fmtMoney(sp.meal_plan_expenses || 0)} / ${fmtMoney(sp.cart_expenses || 0)}</div><div class="kpi-sub">Meal Plans / Cart Food</div></div>
    </div>

    <div class="cards-2" style="margin-bottom:22px;">
      <div class="surface-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <h3>Meal Plan Expenses</h3>
          <span class="badge badge-info">${fmtMoney(sp.meal_plan_expenses || 0)}</span>
        </div>
        <div class="table-wrap" style="box-shadow:none;">
          <table style="min-width:0;">
            <thead><tr><th>Invoice / Ref</th><th>Plan</th><th>Date</th><th>Status</th><th>Amount</th></tr></thead>
            <tbody>
              ${planTxns.map((t) => `
                <tr>
                  <td><strong>${escapeHtml(t.invoice_no)}</strong></td>
                  <td>${escapeHtml(t.plan_name || t.items_summary)}</td>
                  <td>${escapeHtml(String(t.created_at).slice(0, 10))}</td>
                  <td>${statusBadge(t.payment_status)}</td>
                  <td style="font-weight:700; ${t.payment_status !== 'paid' ? 'opacity:0.5; text-decoration:line-through;' : ''}">${fmtMoney(t.amount)}</td>
                </tr>`).join('')}
              ${legacyPays.map((p) => `
                <tr>
                  <td><strong>${escapeHtml(p.receipt_no)}</strong></td>
                  <td>${escapeHtml(p.plan_name)} (Statement)</td>
                  <td>${escapeHtml(String(p.payment_date).slice(0, 10))}</td>
                  <td>${statusBadge(p.verification_status || 'paid')}</td>
                  <td style="font-weight:700; ${(p.verification_status || 'paid') !== 'paid' ? 'opacity:0.5; text-decoration:line-through;' : ''}">${fmtMoney(p.amount)}</td>
                </tr>`).join('')}
              ${(!planTxns.length && !legacyPays.length) ? '<tr><td colspan="5" style="text-align:center;">No confirmed meal plan payments yet.</td></tr>' : ''}
            </tbody>
          </table>
        </div>
      </div>

      <div class="surface-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <h3>Individual Food Expenses (Cart)</h3>
          <span class="badge badge-seafood">${fmtMoney(sp.cart_expenses || 0)}</span>
        </div>
        <div class="table-wrap" style="box-shadow:none;">
          <table style="min-width:0;">
            <thead><tr><th>Invoice</th><th>Items</th><th>Date</th><th>Status</th><th>Amount</th></tr></thead>
            <tbody>
              ${cartTxns.map((t) => `
                <tr>
                  <td><strong>${escapeHtml(t.invoice_no)}</strong></td>
                  <td>${escapeHtml(t.items_summary || 'Cart Items')}</td>
                  <td>${escapeHtml(String(t.created_at).slice(0, 10))}</td>
                  <td>${statusBadge(t.payment_status)}</td>
                  <td style="font-weight:700; ${t.payment_status !== 'paid' ? 'opacity:0.5; text-decoration:line-through;' : ''}">${fmtMoney(t.amount)}</td>
                </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;">No confirmed cart food payments yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    ${s ? `
      <div class="surface-card" style="margin-bottom:22px;">
        <h3 style="margin-bottom:12px;">Update Your Monthly Budget Target</h3>
        <div style="display:flex; gap:12px; flex-wrap:wrap; align-items:flex-end;">
          <div class="form-group" style="margin:0; min-width:180px;">
            <label>New Monthly Budget (৳)</label>
            <input type="number" id="edit-budget" class="form-control" value="${s.monthly_budget}" min="5" step="1">
          </div>
          <div class="form-group" style="margin:0; flex:1; min-width:220px;">
            <label>Preferred Schedule</label>
            <input type="text" id="edit-schedule" class="form-control" value="${escapeHtml(s.preferred_schedule || '')}">
          </div>
          <button class="btn btn-primary" onclick="saveBudget(${s.subscription_id})">Save Budget</button>
        </div>
      </div>

      <div class="cards-2">
        <div class="surface-card">
          <h3>Daily Meal Expenses</h3>
          ${daily.length ? `<div class="bar-chart">${daily.map((d) => `
            <div class="bar-col">
              <span class="bar-val">${fmtMoney(d.day_cost)}</span>
              <div class="bar-stick" style="height:${Math.max(10, (Number(d.day_cost) / maxDay) * 120)}px;"></div>
              <span class="bar-lbl">${d.menu_date.slice(5)}</span>
            </div>`).join('')}</div>` : '<div class="empty-state">No delivered expenses yet.</div>'}
        </div>
        <div class="surface-card">
          <h3>Weekly Expense Summary</h3>
          ${weekly.length ? `<div class="bar-chart">${weekly.map((w) => `
            <div class="bar-col">
              <span class="bar-val">${fmtMoney(w.week_cost)}</span>
              <div class="bar-stick veg" style="height:${Math.max(10, (Number(w.week_cost) / maxWeek) * 120)}px;"></div>
              <span class="bar-lbl">${escapeHtml(w.week_label)}</span>
            </div>`).join('')}</div>` : '<div class="empty-state">No weekly totals yet.</div>'}
        </div>
      </div>
    ` : ''}
  `;
}

async function saveBudget(subId) {
  try {
    const res = await API.put(`/api/customer/subscriptions/${subId}/budget`, {
      monthly_budget: Number(document.getElementById('edit-budget').value),
      preferred_schedule: document.getElementById('edit-schedule').value.trim(),
    });
    showToast(res.message, 'success');
    if (res.budget_alert) showToast(res.budget_alert.title, 'warning');
    renderBudget();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ CONSUMPTION */
async function renderConsumption() {
  const main = document.getElementById('cust-main');
  const data = await API.get(`/api/customer/consumption?month=${currentMonth}`);
  const sm = data.summary || {};

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Consumption Log (${currentMonth})</h1>
        <p>Shows only paid &amp; active meal plans (plus paid cart items). Delivery and consumption statuses are tracked independently. Only consumed meals count toward Total Calories.</p>
      </div>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Scheduled Meals</div><div class="kpi-value">${sm.total_meals || 0}</div><div class="kpi-sub">Active paid meals</div></div>
      <div class="kpi-card"><div class="kpi-label">Delivered</div><div class="kpi-value" style="color:var(--seafood);">${sm.delivered_count || 0}</div><div class="kpi-sub">Marked delivered</div></div>
      <div class="kpi-card"><div class="kpi-label">Consumed</div><div class="kpi-value" style="color:var(--vegetarian);">${sm.consumed_count || 0}</div><div class="kpi-sub">Marked consumed</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Calories</div><div class="kpi-value" style="color:var(--vegetarian);">${sm.total_calories || 0}</div><div class="kpi-sub">kcal consumed only</div></div>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Date</th><th>Dish</th><th>Source / Slot</th><th>Qty</th><th>Calories</th><th>Delivery Status</th><th>Consumption Status</th><th>Feedback</th></tr></thead>
        <tbody>
          ${(data.records || []).map((r) => {
            const totalCal = Number(r.calories || 0) * Number(r.qty_received || 1);
            const isDel = r.customer_delivery_status === 'delivered';
            const isCon = r.consumption_status === 'consumed';
            const delBtn = r.source_type === 'cart'
              ? `<button class="btn ${isDel ? 'btn-soft' : 'btn-outline'} btn-sm" onclick="toggleCartDelivery(${r.cart_item_id}, '${isDel ? 'pending' : 'delivered'}')">${isDel ? 'Undo' : 'Mark as Delivered'}</button>`
              : `<button class="btn ${isDel ? 'btn-soft' : 'btn-outline'} btn-sm" onclick="toggleBookingDelivery(${r.restaurant_id}, '${r.menu_date}', ${r.entry_no}, ${r.booking_no}, '${isDel ? 'pending' : 'delivered'}')">${isDel ? 'Undo' : 'Mark as Delivered'}</button>`;
            const conBtn = r.source_type === 'cart'
              ? `<button class="btn ${isCon ? 'btn-soft' : 'btn-primary'} btn-sm" onclick="toggleCartConsumed(${r.cart_item_id}, '${isCon ? 'unconsumed' : 'consumed'}')">${isCon ? 'Undo' : 'Mark as Consumed'}</button>`
              : `<button class="btn ${isCon ? 'btn-soft' : 'btn-primary'} btn-sm" onclick="toggleBookingConsumed(${r.restaurant_id}, '${r.menu_date}', ${r.entry_no}, ${r.booking_no}, '${isCon ? 'unconsumed' : 'consumed'}')">${isCon ? 'Undo' : 'Mark as Consumed'}</button>`;
            return `
            <tr>
              <td>${escapeHtml(r.menu_date)}</td>
              <td><strong>${escapeHtml(r.item_name)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(r.restaurant_name)}${r.plan_name ? ` • ${escapeHtml(r.plan_name)}` : ''}</small></td>
              <td>${escapeHtml(r.meal_slot)}</td>
              <td>${r.qty_received}</td>
              <td style="font-weight:700; color:${isCon ? 'var(--vegetarian)' : 'var(--text-muted)'};">${totalCal} kcal${isCon ? ' ✓' : ''}</td>
              <td>
                <div style="display:flex; flex-direction:column; gap:5px; align-items:flex-start;">
                  ${statusBadge(isDel ? 'delivered' : 'pending')}
                  ${delBtn}
                </div>
              </td>
              <td>
                <div style="display:flex; flex-direction:column; gap:5px; align-items:flex-start;">
                  ${statusBadge(isCon ? 'consumed' : 'unconsumed')}
                  ${conBtn}
                </div>
              </td>
              <td>
                ${r.record_id
                  ? (r.feedback_id
                      ? `<span style="color:var(--warning); font-weight:700;">${starIcons(r.rating)}</span>${r.restaurant_response ? `<br><small style="color:var(--vegetarian);">Replied</small>` : ''}`
                      : `<button class="btn btn-outline btn-sm" onclick="openFeedbackModal(${r.record_id}, '${escapeHtml(r.item_name)}')">Rate Meal</button>`)
                  : '—'}
              </td>
            </tr>`;
          }).join('') || '<tr><td colspan="8" style="text-align:center;">No meals from active paid meal plans for this month.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

async function toggleBookingDelivery(restId, menuDate, entryNo, bookingNo, statusVal) {
  try {
    const res = await API.post(`/api/customer/consumption/booking/${restId}/${menuDate}/${entryNo}/${bookingNo}/delivery`, { status: statusVal });
    showToast(res.message, 'success');
    renderConsumption();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleBookingConsumed(restId, menuDate, entryNo, bookingNo, statusVal) {
  try {
    const res = await API.post(`/api/customer/consumption/booking/${restId}/${menuDate}/${entryNo}/${bookingNo}/consumed`, { status: statusVal });
    showToast(res.message, 'success');
    renderConsumption();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleCartDelivery(cartItemId, statusVal) {
  try {
    const res = await API.post(`/api/customer/consumption/cart/${cartItemId}/delivery`, { status: statusVal });
    showToast(res.message, 'success');
    renderConsumption();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleCartConsumed(cartItemId, statusVal) {
  try {
    const res = await API.post(`/api/customer/consumption/cart/${cartItemId}/consumed`, { status: statusVal });
    showToast(res.message, 'success');
    renderConsumption();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openFeedbackModal(recordId, itemName) {
  openModal(`Rate: ${itemName}`, `
    <div class="form-grid">
      <div class="form-group"><label>Overall Rating (1–5)</label><select id="fb-rating" class="form-control"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
      <div class="form-group"><label>Taste (1–5)</label><select id="fb-taste" class="form-control"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
      <div class="form-group"><label>Freshness (1–5)</label><select id="fb-fresh" class="form-control"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
      <div class="form-group"><label>Portion Size (1–5)</label><select id="fb-portion" class="form-control"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
      <div class="form-group full">
        <label>Issue / Complaint (optional)</label>
        <select id="fb-complaint" class="form-control">
          <option value="none">None — All Good!</option>
          <option value="poor_quality">Poor Quality</option>
          <option value="incorrect_item">Incorrect Item</option>
          <option value="missing_item">Missing Item</option>
          <option value="insufficient_portion">Insufficient Portion</option>
          <option value="other">Other</option>
        </select>
      </div>
      <div class="form-group full">
        <label>Comments</label>
        <textarea id="fb-comment" class="form-control" placeholder="Share how your meal tasted..."></textarea>
      </div>
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="submitFeedback(${recordId})">Submit Feedback</button>
  `);
}

async function submitFeedback(recordId) {
  try {
    const res = await API.post('/api/customer/feedback', {
      record_id: recordId,
      rating: Number(document.getElementById('fb-rating').value),
      taste_rating: Number(document.getElementById('fb-taste').value),
      freshness_rating: Number(document.getElementById('fb-fresh').value),
      portion_rating: Number(document.getElementById('fb-portion').value),
      complaint_type: document.getElementById('fb-complaint').value,
      comment: document.getElementById('fb-comment').value.trim() || null,
    });
    showToast(res.message, 'success');
    closeModal();
    renderConsumption();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ INVOICES & PAYMENTS */
async function renderInvoices() {
  const main = document.getElementById('cust-main');
  const data = await API.get(`/api/customer/invoices?month=${currentMonth}`);
  const pendingPlans = data.pending_plans || [];
  const cartItems = data.cart_items || [];
  const cartTotal = Number(data.cart_total || 0);
  const transactions = data.transactions || [];
  const invoices = data.invoices || [];
  const payments = data.payments || [];
  const highlightPlanId = window._highlightPlanId;
  window._highlightPlanId = null;

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Payment &amp; Invoice</h1>
        <p>Meal Plan payments and Cart food payments are completely independent. Each successful payment generates a separate invoice.</p>
      </div>
    </div>

    <div class="cards-2" style="margin-bottom:26px;">
      <div class="surface-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h3>1. Pending Meal Plan Payments</h3>
          <span class="badge badge-warning">${pendingPlans.length} pending</span>
        </div>
        ${pendingPlans.length ? pendingPlans.map((p) => {
          const isHl = highlightPlanId && Number(highlightPlanId) === Number(p.subscription_id);
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:12px; border-radius:14px; border:1.5px solid ${isHl ? 'var(--vegetarian)' : 'var(--border-delicate)'}; background:${isHl ? 'var(--vegetarian-soft)' : 'var(--bg-tint)'}; margin-bottom:10px; flex-wrap:wrap;">
              <div>
                <strong>${escapeHtml(p.plan_name)}</strong>
                <div style="font-size:0.8rem; color:var(--text-muted);">${escapeHtml(p.restaurant_name)} • ${p.month_year} • ${p.meals_per_month} meals</div>
                <span class="badge badge-warning" style="margin-top:4px;">Awaiting Payment</span>
              </div>
              <div style="text-align:right;">
                <div style="font-weight:700; font-size:1.05rem; margin-bottom:6px;">${fmtMoney(p.monthly_price)}</div>
                <button class="btn btn-primary btn-sm" onclick="openPayMealPlanModal(${p.subscription_id}, '${escapeHtml(p.plan_name)}', ${p.monthly_price}, '${p.month_year}')">Pay This Plan</button>
              </div>
            </div>
          `;
        }).join('') : '<div class="empty-state">No pending meal plans awaiting payment.</div>'}
      </div>

      <div class="surface-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h3>2. Individual Food / Cart Payments</h3>
          <span class="badge badge-seafood">Cart Total: ${fmtMoney(cartTotal)}</span>
        </div>
        ${cartItems.length ? `
          <div style="margin-bottom:12px;">
            ${cartItems.map((ci) => `
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:9px 0; border-bottom:1px solid var(--border-delicate);">
                <div>
                  <strong style="font-size:0.9rem;">${escapeHtml(ci.item_name)}</strong>
                  <div style="font-size:0.78rem; color:var(--text-muted);">${ci.selected_date} • ${ci.quantity} × ${fmtMoney(ci.unit_price)}</div>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                  <strong>${fmtMoney(ci.subtotal)}</strong>
                  <button class="btn btn-soft btn-sm" onclick="removeInvoiceCartItem(${ci.cart_item_id})">×</button>
                </div>
              </div>
            `).join('')}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; padding-top:8px;">
            <strong>Separate Cart Total: ${fmtMoney(cartTotal)}</strong>
            <button class="btn btn-primary btn-sm" onclick="openPayCartModal(${cartTotal}, ${cartItems.length})">Pay Cart Items</button>
          </div>
        ` : '<div class="empty-state">Your Cart is empty. Add individual food items from the Menu or Calendar.</div>'}
      </div>
    </div>

    <h3 style="margin-bottom:12px;">Generated Invoices (Meal Plans &amp; Cart Purchases)</h3>
    <div class="table-wrap" style="margin-bottom:26px;">
      <table>
        <thead><tr><th>Invoice #</th><th>Type</th><th>Details</th><th>Date</th><th>Ref</th><th>Amount</th><th>Status</th><th>View</th></tr></thead>
        <tbody>
          ${transactions.map((t) => `
            <tr>
              <td><strong>${escapeHtml(t.invoice_no)}</strong></td>
              <td><span class="badge ${t.transaction_type === 'meal_plan' ? 'badge-info' : 'badge-seafood'}">${t.transaction_type === 'meal_plan' ? 'Meal Plan' : 'Cart Food'}</span></td>
              <td>${escapeHtml(t.items_summary || t.plan_name || '')}</td>
              <td>${escapeHtml(t.created_at)}</td>
              <td><code>${escapeHtml(t.transaction_ref)}</code></td>
              <td style="font-weight:700;">${fmtMoney(t.amount)}</td>
              <td>${statusBadge(t.payment_status)}</td>
              <td><button class="btn btn-outline btn-sm" onclick='showTxnInvoice(${escapeHtml(JSON.stringify(t))})'>View Invoice</button></td>
            </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;">No generated payment invoices yet.</td></tr>'}
        </tbody>
      </table>
    </div>

    <h3 style="margin-bottom:12px;">Monthly Delivery Statements</h3>
    <div class="table-wrap" style="margin-bottom:26px;">
      <table>
        <thead><tr><th>Invoice</th><th>Month</th><th>Plan</th><th>Meal Charges</th><th>Adj / Credit</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${invoices.map((i) => `
            <tr>
              <td>#${i.invoice_id}</td>
              <td><strong>${i.billing_month}</strong></td>
              <td>${escapeHtml(i.plan_name)}</td>
              <td>${fmtMoney(i.meal_charges)}</td>
              <td>${fmtMoney(Number(i.adjustments_total) - Number(i.credit_applied))}</td>
              <td><strong>${fmtMoney(i.invoice_total)}</strong></td>
              <td>${fmtMoney(i.total_paid)}</td>
              <td style="font-weight:700; color:${i.outstanding_balance > 0 ? 'var(--danger)' : 'var(--vegetarian)'};">${fmtMoney(i.outstanding_balance)}</td>
              <td>${statusBadge(i.status)}</td>
              <td>${i.outstanding_balance > 0
                ? `<button class="btn btn-primary btn-sm" onclick="openPayModal(${i.invoice_id}, ${i.outstanding_balance})">Pay Now</button>`
                : '<span class="badge badge-success">Settled</span>'}</td>
            </tr>`).join('') || '<tr><td colspan="10" style="text-align:center;">No invoices issued yet.</td></tr>'}
        </tbody>
      </table>
    </div>

    <h3 style="margin-bottom:12px;">Statement Payment History &amp; Digital Receipts</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Receipt #</th><th>Date</th><th>Invoice</th><th>Method</th><th>Transaction Ref</th><th>Amount</th><th>Status</th><th>Receipt</th></tr></thead>
        <tbody>
          ${payments.map((p) => `
            <tr>
              <td><strong>${escapeHtml(p.receipt_no)}</strong></td>
              <td>${escapeHtml(p.payment_date)}</td>
              <td>#${p.invoice_id} (${p.billing_month})</td>
              <td>${escapeHtml(p.payment_method.replace('_', ' '))}</td>
              <td><code>${escapeHtml(p.transaction_ref)}</code></td>
              <td style="font-weight:700; color:${(p.verification_status || 'paid') === 'paid' ? 'var(--vegetarian)' : 'var(--danger)'};">${fmtMoney(p.amount)}</td>
              <td>${statusBadge(p.verification_status || 'paid')}</td>
              <td><button class="btn btn-outline btn-sm" onclick='showReceipt(${escapeHtml(JSON.stringify(p))})'>View Receipt</button></td>
            </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;">No payments made yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

async function removeInvoiceCartItem(cartItemId) {
  try {
    const res = await API.del(`/api/customer/cart/${cartItemId}`);
    showToast(res.message, 'success');
    renderInvoices();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openPayMealPlanModal(subId, planName, price, monthYear) {
  openModal(`Pay Meal Plan: ${planName}`, `
    <p style="margin-bottom:14px; color:var(--text-muted);">Month: <strong>${escapeHtml(monthYear)}</strong> • Amount Due: <strong style="color:var(--text-dark);">${fmtMoney(price)}</strong><br><small>This pays ONLY this meal plan (Cart items remain separate).</small></p>
    <div class="form-group">
      <label>Payment Method</label>
      <select id="mp-pay-method" class="form-control">
        <option value="mobile_banking">Mobile Banking</option>
        <option value="card">Card</option>
        <option value="bank_transfer">Bank Transfer</option>
        <option value="cash">Cash</option>
      </select>
    </div>
    <div class="form-group">
      <label>Transaction Ref (optional)</label>
      <input type="text" id="mp-pay-ref" class="form-control" placeholder="Auto-generated if left blank">
    </div>
    <div class="form-group">
      <label>Notes (optional)</label>
      <input type="text" id="mp-pay-notes" class="form-control" placeholder="e.g., Paid via bKash">
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="submitMealPlanPayment(${subId})">Confirm Meal Plan Payment</button>
  `);
}

async function submitMealPlanPayment(subId) {
  try {
    const res = await API.post('/api/customer/payments/meal-plan', {
      subscription_id: subId,
      payment_method: document.getElementById('mp-pay-method').value,
      transaction_ref: document.getElementById('mp-pay-ref').value.trim() || null,
      notes: document.getElementById('mp-pay-notes').value.trim() || null,
    });
    showToast(res.message, 'success');
    await refreshDashboardMeta();
    showTxnInvoice(res.invoice);
    renderInvoices();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openPayCartModal(total, count) {
  openModal(`Pay Cart Items (${count})`, `
    <p style="margin-bottom:14px; color:var(--text-muted);">Separate Cart Total: <strong style="color:var(--text-dark);">${fmtMoney(total)}</strong><br><small>This pays ONLY your Cart items (pending meal plans remain separate).</small></p>
    <div class="form-group">
      <label>Payment Method</label>
      <select id="cart-pay-method" class="form-control">
        <option value="mobile_banking">Mobile Banking</option>
        <option value="card">Card</option>
        <option value="bank_transfer">Bank Transfer</option>
        <option value="cash">Cash</option>
      </select>
    </div>
    <div class="form-group">
      <label>Transaction Ref (optional)</label>
      <input type="text" id="cart-pay-ref" class="form-control" placeholder="Auto-generated if left blank">
    </div>
    <div class="form-group">
      <label>Notes (optional)</label>
      <input type="text" id="cart-pay-notes" class="form-control" placeholder="e.g., Individual food order">
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="submitCartPayment()">Confirm Cart Payment</button>
  `);
}

async function submitCartPayment() {
  try {
    const res = await API.post('/api/customer/payments/cart', {
      payment_method: document.getElementById('cart-pay-method').value,
      transaction_ref: document.getElementById('cart-pay-ref').value.trim() || null,
      notes: document.getElementById('cart-pay-notes').value.trim() || null,
    });
    showToast(res.message, 'success');
    await refreshDashboardMeta();
    showTxnInvoice(res.invoice);
    renderInvoices();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function showTxnInvoice(t) {
  openModal('Generated Invoice', `
    <div style="border:1.5px dashed var(--border-strong); border-radius:16px; padding:20px; background:var(--bg-tint);">
      <div style="text-align:center; margin-bottom:14px;">
        <strong style="font-size:1.15rem; color:var(--vegetarian);">MealLink Official Invoice</strong>
        <div style="font-size:0.8rem; color:var(--text-muted);">${escapeHtml(t.transaction_type === 'meal_plan' ? 'Meal Plan Payment' : 'Individual Food / Cart Payment')}</div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:0.88rem;">
        <span style="color:var(--text-muted);">Invoice No:</span><strong>${escapeHtml(t.invoice_no)}</strong>
        <span style="color:var(--text-muted);">Receipt No:</span><strong>${escapeHtml(t.receipt_no)}</strong>
        <span style="color:var(--text-muted);">Transaction Ref:</span><strong>${escapeHtml(t.transaction_ref)}</strong>
        <span style="color:var(--text-muted);">Payment Status:</span><strong>${escapeHtml(String(t.payment_status).toUpperCase())}</strong>
        <span style="color:var(--text-muted);">Method:</span><strong>${escapeHtml(String(t.payment_method).replace('_', ' '))}</strong>
        <span style="color:var(--text-muted);">Date:</span><strong>${escapeHtml(t.created_at)}</strong>
        <span style="color:var(--text-muted);">Amount:</span><strong style="color:var(--vegetarian);">${fmtMoney(t.amount)}</strong>
      </div>
      <div style="margin-top:12px; padding-top:10px; border-top:1px solid var(--border-delicate); font-size:0.85rem;">
        <span style="color:var(--text-muted);">Items / Plan:</span> <strong>${escapeHtml(t.items_summary || t.plan_name || '')}</strong>
      </div>
    </div>
    <div style="display:flex; gap:10px; margin-top:16px;">
      <button class="btn btn-outline" style="flex:1;" onclick="window.print()">Print Invoice</button>
      <button class="btn btn-primary" style="flex:1;" onclick="closeModal()">Done</button>
    </div>
  `);
}

function openPayModal(invoiceId, balance) {
  openModal(`Pay Invoice #${invoiceId}`, `
    <p style="margin-bottom:14px; color:var(--text-muted);">Outstanding Balance: <strong style="color:var(--text-dark);">${fmtMoney(balance)}</strong></p>
    <div class="form-group">
      <label>Amount to Pay (৳) — full or partial</label>
      <input type="number" id="pay-amount" class="form-control" value="${balance.toFixed(2)}" step="0.01" min="0.01" max="${balance.toFixed(2)}">
    </div>
    <div class="form-group">
      <label>Payment Method</label>
      <select id="pay-method" class="form-control">
        <option value="mobile_banking">Mobile Banking</option>
        <option value="card">Card</option>
        <option value="bank_transfer">Bank Transfer</option>
        <option value="cash">Cash</option>
      </select>
    </div>
    <div class="form-group">
      <label>Notes (optional)</label>
      <input type="text" id="pay-notes" class="form-control" placeholder="e.g., Mid-month partial payment">
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="submitPayment(${invoiceId})">Confirm Payment &amp; Get Receipt</button>
  `);
}

async function submitPayment(invoiceId) {
  try {
    const res = await API.post('/api/customer/payments', {
      invoice_id: invoiceId,
      amount: Number(document.getElementById('pay-amount').value),
      payment_method: document.getElementById('pay-method').value,
      notes: document.getElementById('pay-notes').value.trim() || null,
    });
    showToast(res.message, 'success');
    await refreshDashboardMeta();
    showReceipt(res.receipt);
    renderInvoices();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function showReceipt(r) {
  openModal('Digital Payment Receipt', `
    <div style="border:1.5px dashed var(--border-strong); border-radius:16px; padding:20px; background:var(--bg-tint);">
      <div style="text-align:center; margin-bottom:14px;">
        <strong style="font-size:1.15rem; color:var(--vegetarian);">MealLink Official Receipt</strong>
        <div style="font-size:0.8rem; color:var(--text-muted);">Your Meals, Your Budget, Your Way.</div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:0.88rem;">
        <span style="color:var(--text-muted);">Receipt No:</span><strong>${escapeHtml(r.receipt_no)}</strong>
        <span style="color:var(--text-muted);">Transaction Ref:</span><strong>${escapeHtml(r.transaction_ref)}</strong>
        <span style="color:var(--text-muted);">Invoice ID:</span><strong>#${r.invoice_id}</strong>
        <span style="color:var(--text-muted);">Method:</span><strong>${escapeHtml(String(r.payment_method).replace('_', ' '))}</strong>
        <span style="color:var(--text-muted);">Amount Paid:</span><strong style="color:var(--vegetarian);">${fmtMoney(r.amount_paid ?? r.amount)}</strong>
        <span style="color:var(--text-muted);">Date:</span><strong>${escapeHtml(r.paid_at || r.payment_date)}</strong>
      </div>
    </div>
    <div style="display:flex; gap:10px; margin-top:16px;">
      <button class="btn btn-outline" style="flex:1;" onclick="window.print()">Print Receipt</button>
      <button class="btn btn-primary" style="flex:1;" onclick="closeModal()">Done</button>
    </div>
  `);
}

/* ------------------------------------------------------------------ PREFERENCES & ALLERGIES */
async function renderPreferences() {
  const main = document.getElementById('cust-main');
  const [prof, itemRes] = await Promise.all([
    API.get('/api/auth/profile'),
    API.get('/api/catalog/items'),
  ]);
  const c = prof.customer;
  const myDietIds = new Set((prof.diet_restrictions || []).map((d) => d.restriction_id));
  const myAllergies = Object.fromEntries((prof.allergies || []).map((a) => [a.allergen_id, a.severity]));

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Meal Preferences, Diet &amp; Allergies</h1>
        <p>Conflicts are automatically flagged before you book any dish.</p>
      </div>
    </div>
    <div class="cards-2">
      <div class="surface-card">
        <h3 style="margin-bottom:14px;">Profile, Restrictions &amp; Allergies</h3>
        <div class="form-grid">
          <div class="form-group full"><label>Full Name</label><input id="pf-name" class="form-control" value="${escapeHtml(c.name)}"></div>
          <div class="form-group"><label>Phone</label><input id="pf-phone" class="form-control" value="${escapeHtml(c.phone)}"></div>
          <div class="form-group"><label>Daily Calorie Limit</label><input id="pf-cal" type="number" class="form-control" value="${c.calorie_limit}"></div>
          <div class="form-group full"><label>Dorm / Address</label><input id="pf-addr" class="form-control" value="${escapeHtml(c.address)}"></div>
        </div>

        <div class="form-group">
          <label>Dietary Restrictions (multivalued)</label>
          <div class="checkbox-pills">
            ${(prof.all_restrictions || []).map((r) => `
              <label class="checkbox-pill">
                <input type="checkbox" name="diet_r" value="${r.restriction_id}" ${myDietIds.has(r.restriction_id) ? 'checked' : ''}>
                ${escapeHtml(r.name)}
              </label>`).join('')}
          </div>
        </div>

        <div class="form-group">
          <label>Allergies (M:N with severity)</label>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${(prof.all_allergens || []).map((a) => `
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 10px; border-radius:10px; background:var(--bg-tint);">
                <label style="display:flex; align-items:center; gap:8px; font-size:0.86rem; cursor:pointer;">
                  <input type="checkbox" class="allergy-chk" data-aid="${a.allergen_id}" ${myAllergies[a.allergen_id] ? 'checked' : ''}>
                  <strong>${escapeHtml(a.name)}</strong>
                </label>
                <select class="form-control" id="asev-${a.allergen_id}" style="width:120px; padding:4px 8px; font-size:0.8rem;">
                  <option value="mild" ${myAllergies[a.allergen_id] === 'mild' ? 'selected' : ''}>Mild</option>
                  <option value="moderate" ${(myAllergies[a.allergen_id] || 'moderate') === 'moderate' ? 'selected' : ''}>Moderate</option>
                  <option value="severe" ${myAllergies[a.allergen_id] === 'severe' ? 'selected' : ''}>Severe</option>
                </select>
              </div>`).join('')}
          </div>
        </div>
        <button class="btn btn-primary" onclick="saveProfile()">Save Profile &amp; Allergies</button>
      </div>

      <div class="surface-card">
        <h3 style="margin-bottom:14px;">Dish Preferences</h3>
        <div class="form-grid">
          <div class="form-group full">
            <label>Select Dish</label>
            <select id="pref-item" class="form-control">
              ${(itemRes.items || []).map((i) => `<option value="${i.item_id}">${escapeHtml(i.item_name)} (${escapeHtml(i.restaurant_name)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>Preference</label><select id="pref-type" class="form-control"><option value="favorite">Favorite</option><option value="preferred">Preferred</option><option value="avoid">Avoid</option></select></div>
          <div class="form-group"><label>Portion Size</label><select id="pref-por" class="form-control"><option value="small">Small</option><option value="regular" selected>Regular</option><option value="large">Large</option></select></div>
          <div class="form-group full"><label>Note</label><input id="pref-note" class="form-control" placeholder="e.g., Extra lemon, tahini on the side"></div>
        </div>
        <button class="btn btn-outline btn-sm" style="margin-bottom:18px;" onclick="saveDishPref()">Save Dish Preference</button>

        ${(prof.preferences || []).map((p) => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:9px 0; border-bottom:1px solid var(--border-delicate); gap:8px;">
            <div>
              <strong>${escapeHtml(p.item_name)}</strong>
              <div style="font-size:0.78rem; color:var(--text-muted);">${p.preference_type} • ${p.portion_preference} ${p.notes ? `• ${escapeHtml(p.notes)}` : ''}</div>
            </div>
            <button class="btn btn-soft btn-sm" onclick="removeDishPref(${p.item_id})">Remove</button>
          </div>`).join('') || '<div class="empty-state">No saved dish preferences yet.</div>'}
      </div>
    </div>
  `;
}

async function saveProfile() {
  const dietIds = Array.from(document.querySelectorAll('input[name="diet_r"]:checked')).map((el) => Number(el.value));
  const allergies = Array.from(document.querySelectorAll('.allergy-chk:checked')).map((el) => ({
    allergen_id: Number(el.dataset.aid),
    severity: document.getElementById(`asev-${el.dataset.aid}`).value,
  }));
  try {
    const res = await API.put('/api/auth/profile', {
      full_name: document.getElementById('pf-name').value.trim(),
      phone: document.getElementById('pf-phone').value.trim(),
      address: document.getElementById('pf-addr').value.trim(),
      calorie_limit: Number(document.getElementById('pf-cal').value),
      diet_restriction_ids: dietIds,
      allergies,
    });
    showToast(res.message, 'success');
    renderPreferences();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function saveDishPref() {
  try {
    const res = await API.post('/api/auth/preferences', {
      item_id: Number(document.getElementById('pref-item').value),
      preference_type: document.getElementById('pref-type').value,
      portion_preference: document.getElementById('pref-por').value,
      notes: document.getElementById('pref-note').value.trim() || null,
    });
    showToast(res.message, 'success');
    renderPreferences();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function removeDishPref(itemId) {
  await API.del(`/api/auth/preferences/${itemId}`);
  showToast('Preference removed.', 'success');
  renderPreferences();
}

/* ------------------------------------------------------------------ NOTIFICATIONS */
async function renderNotifications() {
  const main = document.getElementById('cust-main');
  const data = await API.get('/api/customer/notifications');
  const list = data.notifications || [];
  main.innerHTML = `
    <div class="dash-header"><div><h1>Notifications &amp; Alerts</h1><p>Budget alerts, menu updates, payment reminders, and restaurant replies.</p></div></div>
    <div style="display:flex; flex-direction:column; gap:12px;">
      ${list.map((n) => `
        <div class="surface-card" style="display:flex; justify-content:space-between; align-items:center; gap:16px; ${n.is_read ? 'opacity:0.7;' : 'border-color:var(--seafood);'}">
          <div>
            <div style="display:flex; gap:8px; align-items:center; margin-bottom:4px;">
              <strong>${escapeHtml(n.title)}</strong>
              <span class="badge ${n.category === 'budget' ? 'badge-warning' : n.category === 'allergen' ? 'badge-danger' : 'badge-info'}">${escapeHtml(n.category.replace('_', ' '))}</span>
            </div>
            <p style="font-size:0.88rem; color:var(--text-body);">${escapeHtml(n.message)}</p>
            <small style="color:var(--text-muted);">${escapeHtml(n.created_at)}</small>
          </div>
          ${n.is_read ? '<span class="badge">Read</span>' : `<button class="btn btn-outline btn-sm" onclick="markRead(${n.notification_id})">Mark Read</button>`}
        </div>`).join('') || '<div class="empty-state">No notifications yet.</div>'}
    </div>
  `;
}

async function markRead(id) {
  await API.post(`/api/customer/notifications/${id}/read`);
  await refreshDashboardMeta();
  renderNotifications();
}
