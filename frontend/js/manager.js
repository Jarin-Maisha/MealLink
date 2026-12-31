/* Restaurant Manager Dashboard */

function getMgrTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function populateMgrMonthPicker(selectedMonth) {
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

let mgrUser = null;
let mgrTab = 'overview';
let mgrMonth = getMgrTodayStr().slice(0, 7);
let mgrPrepDate = '2026-12-23';
let mgrMenuCache = { menus: [], entries: [], items: [] };

document.addEventListener('DOMContentLoaded', () => {
  mgrUser = API.requireRole(['manager']);
  if (!mgrUser) return;
  document.getElementById('brand-mount').innerHTML = brandLogoHtml();
  document.getElementById('sidebar-user-name').textContent = mgrUser.full_name;
  document.getElementById('sidebar-user-meta').textContent = mgrUser.restaurant_name || 'Restaurant Manager';
  populateMgrMonthPicker(mgrMonth);
  switchTab('overview');
});

function changeMonth(m) {
  mgrMonth = m;
  switchTab(mgrTab);
}

function switchTab(tab) {
  mgrTab = tab;
  document.querySelectorAll('.side-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const map = {
    overview: renderMgrOverview,
    plans: renderMgrPlans,
    dishes: renderMgrDishes,
    menus: renderMgrMenus,
    ingredients: renderMgrIngredients,
    subscriptions: renderMgrSubscriptions,
    invoices: renderMgrInvoices,
    quality: renderMgrQuality,
    preferences: renderMgrPreferences,
  };
  (map[tab] || renderMgrOverview)();
}

async function renderMgrOverview() {
  const main = document.getElementById('mgr-main');
  const data = await API.get(`/api/manager/overview?month=${mgrMonth}`);
  const k = data.kpis || {};
  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>${escapeHtml(data.restaurant?.restaurant_name || 'Restaurant')} Overview</h1>
        <p>${escapeHtml(data.restaurant?.location || '')} • ${mgrMonth}</p>
      </div>
      <button class="btn btn-primary" onclick="switchTab('menus')">Publish Daily Menu</button>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Active Subscribers</div><div class="kpi-value" style="color:var(--vegetarian);">${k.active_subscribers || 0}</div><div class="kpi-sub">Current month</div></div>
      <div class="kpi-card"><div class="kpi-label">Booked Portions</div><div class="kpi-value">${k.total_bookings || 0}</div><div class="kpi-sub">Non-cancelled</div></div>
      <div class="kpi-card"><div class="kpi-label">Delivered Revenue</div><div class="kpi-value" style="color:var(--seafood);">${fmtMoney(k.delivered_revenue)}</div><div class="kpi-sub">Confirmed verified payments</div></div>
      <div class="kpi-card"><div class="kpi-label">Rating</div><div class="kpi-value" style="color:var(--bbq);">★ ${k.avg_rating != null ? `${Number(k.avg_rating).toFixed(1)}/5` : '—/5'}</div><div class="kpi-sub">${k.open_issues || 0} open issues</div></div>
    </div>
    <h3 style="margin-bottom:12px;">Published Daily Menus</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Date</th><th>Entries</th><th>Expected Customers</th><th>Booking Cutoff</th><th>Modify Cutoff</th><th>Notes</th></tr></thead>
        <tbody>
          ${(data.menus || []).map((m) => `
            <tr>
              <td><strong>${m.menu_date}</strong></td>
              <td>${m.entry_count}</td>
              <td><span class="badge badge-info">${m.expected_customers} portions</span></td>
              <td>${escapeHtml(m.booking_cutoff_time)}</td>
              <td>${escapeHtml(m.modify_cutoff_time)}</td>
              <td>${escapeHtml(m.notes || '')}</td>
            </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;">No menus published.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

async function renderMgrPlans() {
  const main = document.getElementById('mgr-main');
  const data = await API.get('/api/manager/plans');
  main.innerHTML = `
    <div class="dash-header">
      <div><h1>Monthly Meal Plans</h1><p>Create and update monthly packages offered by your restaurant.</p></div>
      <button class="btn btn-primary" onclick="openPlanForm()">+ New Plan</button>
    </div>
    <div class="cards-3">
      ${(data.plans || []).map((p) => `
        <article class="surface-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="badge">${p.meals_per_month} meals/mo</span>
            <span class="badge ${p.is_active ? 'badge-success' : 'badge-danger'}">${p.is_active ? 'Active' : 'Inactive'}</span>
          </div>
          <h3 style="margin-top:10px;">${escapeHtml(p.plan_name)}</h3>
          <div class="plan-price" style="color:var(--vegetarian);">${fmtMoney(p.monthly_price)}</div>
          <p style="font-size:0.83rem; color:var(--text-muted); margin-bottom:8px;">${escapeHtml(p.meal_slots)} • ${p.active_subscribers} active</p>
          <p style="font-size:0.88rem; color:var(--text-body); margin-bottom:14px;">${escapeHtml(p.description || '')}</p>
          <button class="btn btn-outline btn-sm" onclick='openPlanForm(${escapeHtml(JSON.stringify(p))})'>Edit Plan</button>
        </article>`).join('')}
    </div>
  `;
}

function openPlanForm(p = null) {
  openModal(p ? 'Edit Meal Plan' : 'New Monthly Meal Plan', `
    <div class="form-group"><label>Plan Name</label><input id="mp-name" class="form-control" value="${escapeHtml(p?.plan_name || '')}"></div>
    <div class="form-grid">
      <div class="form-group"><label>Meals / Month</label><input id="mp-meals" type="number" class="form-control" value="${p?.meals_per_month || 30}"></div>
      <div class="form-group"><label>Monthly Price (৳)</label><input id="mp-price" type="number" step="1" class="form-control" value="${p?.monthly_price || 5000}"></div>
    </div>
    <div class="form-group"><label>Meal Slots</label><input id="mp-slots" class="form-control" value="${escapeHtml(p?.meal_slots || 'Breakfast, Lunch, Dinner')}"></div>
    <div class="form-group"><label>Description</label><textarea id="mp-desc" class="form-control">${escapeHtml(p?.description || '')}</textarea></div>
    <button class="btn btn-primary" style="width:100%;" onclick="savePlan(${p ? p.plan_id : 'null'})">Save Plan</button>
  `);
}

async function savePlan(id) {
  const payload = {
    plan_name: document.getElementById('mp-name').value.trim(),
    meals_per_month: Number(document.getElementById('mp-meals').value),
    monthly_price: Number(document.getElementById('mp-price').value),
    meal_slots: document.getElementById('mp-slots').value.trim(),
    description: document.getElementById('mp-desc').value.trim(),
    is_active: true,
  };
  try {
    const res = id ? await API.put(`/api/manager/plans/${id}`, payload) : await API.post('/api/manager/plans', payload);
    showToast(res.message, 'success');
    closeModal();
    renderMgrPlans();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function renderMgrDishes() {
  const main = document.getElementById('mgr-main');
  const [itemRes, lookRes] = await Promise.all([API.get('/api/manager/items'), API.get('/api/catalog/lookups')]);
  window._mgrAllergens = lookRes.allergens || [];

  main.innerHTML = `
    <div class="dash-header">
      <div><h1>Dishes &amp; Overlapping Dietary Tags</h1><p>Manage prices, nutrition, category identities, and allergen mappings.</p></div>
      <button class="btn btn-primary" onclick="openDishForm()">+ Add Dish</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Dish</th><th>Category</th><th>Price</th><th>Calories</th><th>Dietary Tags</th><th>Allergens</th><th>Status</th><th>Edit</th></tr></thead>
        <tbody>
          ${(itemRes.items || []).map((i) => `
            <tr>
              <td><strong>${escapeHtml(i.item_name)}</strong></td>
              <td><span class="badge ${categoryBadgeClass(i.category)}">${escapeHtml(i.category)}</span></td>
              <td>${fmtMoney(i.price)}</td>
              <td>${i.calories} kcal</td>
              <td>${dietaryBadges(i)}</td>
              <td>${escapeHtml(i.allergens || 'None')}</td>
              <td>${statusBadge(i.availability_status)}</td>
              <td><button class="btn btn-outline btn-sm" onclick='openDishForm(${escapeHtml(JSON.stringify(i))})'>Edit</button></td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function openDishForm(item = null) {
  const existingAll = new Set((item?.allergen_ids_csv || '').split(',').filter(Boolean).map(Number));
  openModal(item ? 'Edit Dish' : 'Add New Dish', `
    <div class="form-grid">
      <div class="form-group full"><label>Dish Name</label><input id="di-name" class="form-control" value="${escapeHtml(item?.item_name || '')}"></div>
      <div class="form-group"><label>Category</label>
        <select id="di-cat" class="form-control">
          <option value="Seafood" ${item?.category === 'Seafood' ? 'selected' : ''}>Seafood</option>
          <option value="Vegetarian" ${item?.category === 'Vegetarian' ? 'selected' : ''}>Vegetarian</option>
          <option value="BBQ / Meat" ${item?.category === 'BBQ / Meat' ? 'selected' : ''}>BBQ / Meat</option>
        </select>
      </div>
      <div class="form-group"><label>Availability</label>
        <select id="di-status" class="form-control">
          <option value="available" ${item?.availability_status === 'available' ? 'selected' : ''}>Available</option>
          <option value="limited" ${item?.availability_status === 'limited' ? 'selected' : ''}>Limited</option>
          <option value="unavailable" ${item?.availability_status === 'unavailable' ? 'selected' : ''}>Unavailable</option>
        </select>
      </div>
      <div class="form-group"><label>Price (৳)</label><input id="di-price" type="number" step="1" class="form-control" value="${item?.price || 280}"></div>
      <div class="form-group"><label>Calories</label><input id="di-cal" type="number" class="form-control" value="${item?.calories || 480}"></div>
      <div class="form-group full"><label>Description</label><textarea id="di-desc" class="form-control">${escapeHtml(item?.description || '')}</textarea></div>
      <div class="form-group full">
        <label>Overlapping Dietary Specialization</label>
        <div class="checkbox-pills">
          <label class="checkbox-pill"><input type="checkbox" id="di-veg" ${item?.is_vegetarian ? 'checked' : ''}> Vegetarian</label>
          <label class="checkbox-pill"><input type="checkbox" id="di-nonveg" ${item?.is_non_veg ? 'checked' : ''}> Non-Veg</label>
          <label class="checkbox-pill"><input type="checkbox" id="di-gf" ${item?.is_gluten_free ? 'checked' : ''}> Gluten-Free</label>
          <label class="checkbox-pill"><input type="checkbox" id="di-keto" ${item?.is_keto ? 'checked' : ''}> Keto</label>
          <label class="checkbox-pill"><input type="checkbox" id="di-lf" ${item?.is_lactose_free ? 'checked' : ''}> Lactose-Free</label>
        </div>
      </div>
      <div class="form-group full">
        <label>Allergens</label>
        <div class="checkbox-pills">
          ${(window._mgrAllergens || []).map((a) => `
            <label class="checkbox-pill"><input type="checkbox" class="di-alg" value="${a.allergen_id}" ${existingAll.has(a.allergen_id) ? 'checked' : ''}> ${escapeHtml(a.name)}</label>
          `).join('')}
        </div>
      </div>
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="saveDish(${item ? item.item_id : 'null'})">Save Dish</button>
  `);
}

async function saveDish(id) {
  const payload = {
    item_name: document.getElementById('di-name').value.trim(),
    category: document.getElementById('di-cat').value,
    availability_status: document.getElementById('di-status').value,
    price: Number(document.getElementById('di-price').value),
    calories: Number(document.getElementById('di-cal').value),
    description: document.getElementById('di-desc').value.trim(),
    is_vegetarian: document.getElementById('di-veg').checked,
    is_non_veg: document.getElementById('di-nonveg').checked,
    is_gluten_free: document.getElementById('di-gf').checked,
    is_keto: document.getElementById('di-keto').checked,
    is_lactose_free: document.getElementById('di-lf').checked,
    allergen_ids: Array.from(document.querySelectorAll('.di-alg:checked')).map((el) => Number(el.value)),
  };
  try {
    const res = id ? await API.put(`/api/manager/items/${id}`, payload) : await API.post('/api/manager/items', payload);
    showToast(res.message, 'success');
    closeModal();
    renderMgrDishes();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function renderMgrMenus() {
  const main = document.getElementById('mgr-main');
  const [menuRes, itemRes] = await Promise.all([
    API.get(`/api/manager/daily-menus?month=${mgrMonth}`),
    API.get('/api/manager/items'),
  ]);
  const menus = menuRes.menus || [];
  const entries = menuRes.entries || [];
  const items = itemRes.items || [];
  mgrMenuCache = { menus, entries, items };
  const todayStr = getMgrTodayStr();

  const selectedDate = document.getElementById('me-date')?.value || todayStr;
  const selectedDm = menus.find((m) => m.menu_date === selectedDate);
  const canCreateForSelected = selectedDm ? Boolean(selectedDm.booking_open) : true;

  main.innerHTML = `
    <div class="dash-header">
      <div><h1>Daily Menus &amp; Cutoff Times</h1><p>Booking Cutoff and Modify Cutoff are configured and enforced independently.</p></div>
      <span class="badge badge-info">Current: ${escapeHtml(menuRes.server_now || '')}</span>
    </div>
    <div class="cards-2" style="margin-bottom:22px;">
      <div class="surface-card">
        <h3 style="margin-bottom:12px;">Create / Update Daily Menu</h3>
        <div class="form-grid">
          <div class="form-group full"><label>Menu Date</label><input id="dm-date" type="date" class="form-control" value="${todayStr}" onchange="syncCutoffDateDefaults(this.value)"></div>
          <div class="form-group"><label>Booking Cutoff Date</label><input id="dm-bcut-date" type="date" class="form-control" value="${todayStr}"></div>
          <div class="form-group"><label>Booking Cutoff Time</label><input id="dm-bcut-time" type="time" class="form-control" value="23:45"></div>
          <div class="form-group"><label>Modify Cutoff Date</label><input id="dm-mcut-date" type="date" class="form-control" value="${todayStr}"></div>
          <div class="form-group"><label>Modify Cutoff Time</label><input id="dm-mcut-time" type="time" class="form-control" value="23:30"></div>
          <div class="form-group full"><label>Update Note (sent to customers)</label><input id="dm-notes" class="form-control" placeholder="e.g., Fresh daily menu published!"></div>
        </div>
        <button class="btn btn-primary" onclick="saveDailyMenu()">Save Menu &amp; Notify Subscribers</button>
      </div>
      <div class="surface-card">
        <h3 style="margin-bottom:12px;">Add Sequential Menu Entry</h3>
        <div class="form-grid">
          <div class="form-group"><label>Menu Date</label><input id="me-date" type="date" class="form-control" value="${escapeHtml(selectedDate)}" onchange="updateEntryCutoffStatus()"></div>
          <div class="form-group"><label>Meal Slot</label><select id="me-slot" class="form-control"><option>Breakfast</option><option selected>Lunch</option><option>Dinner</option><option>Snacks</option></select></div>
          <div class="form-group full"><label>Dish</label><select id="me-item" class="form-control">${items.map((i) => `<option value="${i.item_id}">${escapeHtml(i.item_name)} (৳${i.price})</option>`).join('')}</select></div>
          <div class="form-group"><label>Available Qty</label><input id="me-qty" type="number" class="form-control" value="25"></div>
          <div class="form-group"><label>Price on Day (৳)</label><input id="me-price" type="number" step="1" class="form-control" value="340"></div>
        </div>
        <div id="me-cutoff-banner" style="margin-bottom:10px;">
          ${selectedDm
            ? (selectedDm.booking_open
                ? `<span class="badge badge-success">Booking Window Open (until ${escapeHtml(selectedDm.booking_cutoff_time)})</span>`
                : `<span class="badge badge-danger">Booking Cutoff Expired (${escapeHtml(selectedDm.booking_cutoff_time)})</span>`)
            : `<span class="badge badge-warning">Create Daily Menu for this date first</span>`}
        </div>
        <button id="me-add-btn" class="btn btn-outline" ${!canCreateForSelected ? 'disabled' : ''} onclick="addMenuEntry()">${canCreateForSelected ? '+ Add Entry to Menu' : 'Booking Cutoff Expired'}</button>
      </div>
    </div>

    <h3 style="margin-bottom:10px;">Configured Daily Menus &amp; Window Status</h3>
    <div class="table-wrap" style="margin-bottom:22px;">
      <table>
        <thead><tr><th>Date</th><th>Booking Cutoff</th><th>Booking Window</th><th>Modify Cutoff</th><th>Modify Window</th><th>Action</th></tr></thead>
        <tbody>
          ${menus.map((m) => `
            <tr>
              <td><strong>${m.menu_date}</strong></td>
              <td>${escapeHtml(m.booking_cutoff_time)}</td>
              <td>${m.booking_open ? '<span class="badge badge-success">Open</span>' : '<span class="badge badge-danger">Expired</span>'}</td>
              <td>${escapeHtml(m.modify_cutoff_time)}</td>
              <td>${m.modify_open ? '<span class="badge badge-success">Open</span>' : '<span class="badge badge-danger">Expired</span>'}</td>
              <td><button class="btn btn-soft btn-sm" onclick='loadMenuIntoForm(${escapeHtml(JSON.stringify(m))})'>Edit Cutoffs</button></td>
            </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;">No daily menus configured for this month.</td></tr>'}
        </tbody>
      </table>
    </div>

    <h3 style="margin-bottom:10px;">Sequential Menu Entries</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Date</th><th>Entry #</th><th>Slot</th><th>Dish</th><th>Price</th><th>Booked / Available</th><th>Action</th></tr></thead>
        <tbody>
          ${entries.map((e) => `
            <tr>
              <td>${e.menu_date}</td>
              <td>#${e.entry_no}</td>
              <td>${e.meal_slot}</td>
              <td><strong>${escapeHtml(e.item_name)}</strong></td>
              <td>${fmtMoney(e.price_on_day)}</td>
              <td>${e.booked_qty} / ${e.available_qty}</td>
              <td>
                ${e.modify_open && e.booking_open
                  ? `<button class="btn btn-outline btn-sm" onclick='openEditMenuEntryModal(${escapeHtml(JSON.stringify(e))})'>Edit</button>`
                  : '<span class="badge badge-danger">Cutoff Expired</span>'}
                  </td>
            </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;">No menu entries for this month.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function syncCutoffDateDefaults(dateVal) {
  if (!dateVal) return;
  const bd = document.getElementById('dm-bcut-date');
  const md = document.getElementById('dm-mcut-date');
  if (bd) bd.value = dateVal;
  if (md) md.value = dateVal;
}

function loadMenuIntoForm(m) {
  document.getElementById('dm-date').value = m.menu_date;
  const [bd, bt] = String(m.booking_cutoff_time || '').split(' ');
  const [md, mt] = String(m.modify_cutoff_time || '').split(' ');
  document.getElementById('dm-bcut-date').value = bd || m.menu_date;
  document.getElementById('dm-bcut-time').value = (bt || '10:30:00').slice(0, 5);
  document.getElementById('dm-mcut-date').value = md || m.menu_date;
  document.getElementById('dm-mcut-time').value = (mt || '09:00:00').slice(0, 5);
  document.getElementById('dm-notes').value = m.notes || '';
  document.getElementById('me-date').value = m.menu_date;
  updateEntryCutoffStatus();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateEntryCutoffStatus() {
  const dateVal = document.getElementById('me-date')?.value;
  const dm = (mgrMenuCache.menus || []).find((m) => m.menu_date === dateVal);
  const banner = document.getElementById('me-cutoff-banner');
  const btn = document.getElementById('me-add-btn');
  if (!banner || !btn) return;
  if (!dm) {
    banner.innerHTML = '<span class="badge badge-warning">Create Daily Menu for this date first</span>';
    btn.disabled = false;
    btn.textContent = '+ Add Entry to Menu';
  } else if (dm.booking_open) {
    banner.innerHTML = `<span class="badge badge-success">Booking Window Open (until ${escapeHtml(dm.booking_cutoff_time)})</span>`;
    btn.disabled = false;
    btn.textContent = '+ Add Entry to Menu';
  } else {
    banner.innerHTML = `<span class="badge badge-danger">Booking Cutoff Expired (${escapeHtml(dm.booking_cutoff_time)})</span>`;
    btn.disabled = true;
    btn.textContent = 'Booking Cutoff Expired';
  }
}

async function saveDailyMenu() {
  const bDate = document.getElementById('dm-bcut-date').value;
  const bTime = document.getElementById('dm-bcut-time').value || '23:45';
  const mDate = document.getElementById('dm-mcut-date').value;
  const mTime = document.getElementById('dm-mcut-time').value || '23:30';
  if (!bDate || !mDate) {
    showToast('Please select both Booking Cutoff and Modify Cutoff dates.', 'warning');
    return;
  }
  try {
    const res = await API.post('/api/manager/daily-menus', {
      menu_date: document.getElementById('dm-date').value,
      booking_cutoff_time: `${bDate} ${bTime}:00`,
      modify_cutoff_time: `${mDate} ${mTime}:00`,
      notes: document.getElementById('dm-notes').value.trim() || null,
    });
    showToast(res.message, 'success');
    renderMgrMenus();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function addMenuEntry() {
  try {
    const res = await API.post('/api/manager/menu-entries', {
      menu_date: document.getElementById('me-date').value,
      meal_slot: document.getElementById('me-slot').value,
      item_id: Number(document.getElementById('me-item').value),
      available_qty: Number(document.getElementById('me-qty').value),
      price_on_day: Number(document.getElementById('me-price').value),
    });
    showToast(res.message, 'success');
    renderMgrMenus();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openEditMenuEntryModal(e) {
  openModal(`Edit Menu Entry #${e.entry_no} (${e.menu_date})`, `
    <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:12px;">Modify cutoff: <strong>${escapeHtml(e.modify_cutoff_time)}</strong></p>
    <div class="form-grid">
      <div class="form-group full"><label>Dish</label>
        <select id="eme-item" class="form-control">
          ${(mgrMenuCache.items || []).map((i) => `<option value="${i.item_id}" ${i.item_id === e.item_id ? 'selected' : ''}>${escapeHtml(i.item_name)} (৳${i.price})</option>`).join('')}
        </select>
      </div>
      <div class="form-group"><label>Meal Slot</label>
        <select id="eme-slot" class="form-control">
          <option ${e.meal_slot === 'Breakfast' ? 'selected' : ''}>Breakfast</option>
          <option ${e.meal_slot === 'Lunch' ? 'selected' : ''}>Lunch</option>
          <option ${e.meal_slot === 'Dinner' ? 'selected' : ''}>Dinner</option>
          <option ${e.meal_slot === 'Snacks' ? 'selected' : ''}>Snacks</option>
        </select>
      </div>
      <div class="form-group"><label>Available Qty</label><input id="eme-qty" type="number" class="form-control" value="${e.available_qty}"></div>
      <div class="form-group full"><label>Price on Day (৳)</label><input id="eme-price" type="number" step="1" class="form-control" value="${e.price_on_day}"></div>
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="saveEditedMenuEntry('${e.menu_date}', ${e.entry_no})">Save Entry Changes</button>
  `);
}

async function saveEditedMenuEntry(menuDate, entryNo) {
  try {
    const res = await API.put(`/api/manager/menu-entries/${menuDate}/${entryNo}`, {
      item_id: Number(document.getElementById('eme-item').value),
      meal_slot: document.getElementById('eme-slot').value,
      available_qty: Number(document.getElementById('eme-qty').value),
      price_on_day: Number(document.getElementById('eme-price').value),
    });
    showToast(res.message, 'success');
    closeModal();
    renderMgrMenus();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function renderMgrIngredients() {
  const main = document.getElementById('mgr-main');
  const data = await API.get(`/api/manager/ingredients-estimate?date=${mgrPrepDate}`);
  main.innerHTML = `
    <div class="dash-header">
      <div><h1>Ingredient Estimates &amp; Prep Summary</h1><p>Forecast raw ingredients and monitor derived wastage (prepared − actual).</p></div>
      <input type="date" class="form-control" style="width:auto;" value="${mgrPrepDate}" onchange="mgrPrepDate=this.value; renderMgrIngredients();">
    </div>
    <div class="cards-2" style="margin-bottom:22px;">
      <div class="surface-card">
        <h3 style="margin-bottom:10px;">Raw Ingredient Requirements (${mgrPrepDate})</h3>
        <div class="table-wrap" style="box-shadow:none;">
          <table style="min-width:0;">
            <thead><tr><th>Ingredient</th><th>For Booked</th><th>Max Capacity</th></tr></thead>
            <tbody>
              ${(data.ingredients || []).map((g) => `
                <tr><td><strong>${escapeHtml(g.name)}</strong></td><td>${g.total_required_booked} ${g.unit}</td><td>${g.total_required_max_capacity} ${g.unit}</td></tr>`).join('')
                || '<tr><td colspan="3" style="text-align:center;">No menu entries for this date.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
      <div class="surface-card">
        <h3 style="margin-bottom:10px;">Expected Dish Portions (${mgrPrepDate})</h3>
        <div class="table-wrap" style="box-shadow:none;">
          <table style="min-width:0;">
            <thead><tr><th>Slot</th><th>Dish</th><th>Expected / Cap</th></tr></thead>
            <tbody>
              ${(data.dish_totals || []).map((d) => `
                <tr><td>${d.meal_slot}</td><td><strong>${escapeHtml(d.item_name)}</strong></td><td>${d.expected_portions} / ${d.available_qty}</td></tr>`).join('')
                || '<tr><td colspan="3" style="text-align:center;">No dishes scheduled.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
    <h3 style="margin-bottom:10px;">Preparation Tracking &amp; Derived Wastage</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Slot</th><th>Dish</th><th>Forecast</th><th>Prepared</th><th>Served</th><th>Actual</th><th>Leftover</th><th>Wasted (Derived)</th><th>Status</th></tr></thead>
        <tbody>
          ${(data.preparations || []).map((p) => `
            <tr>
              <td>${p.meal_slot}</td><td><strong>${escapeHtml(p.item_name)}</strong></td>
              <td>${p.forecast_qty}</td><td>${p.prepared_qty}</td><td>${p.served_qty}</td><td>${p.actual_qty}</td><td>${p.leftover_qty}</td>
              <td style="font-weight:700; color:${p.wasted_qty > 0 ? 'var(--danger)' : 'var(--vegetarian)'};">${p.wasted_qty}</td>
              <td>${statusBadge(p.prep_status)}</td>
            </tr>`).join('') || '<tr><td colspan="9" style="text-align:center;">No preparation records logged for this date.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

async function renderMgrSubscriptions() {
  const main = document.getElementById('mgr-main');
  const [subRes, bkRes] = await Promise.all([
    API.get(`/api/manager/subscriptions?month=${mgrMonth}`),
    API.get(`/api/manager/bookings?month=${mgrMonth}`),
  ]);
  main.innerHTML = `
    <div class="dash-header"><div><h1>Subscriptions &amp; Bookings (${mgrMonth})</h1></div></div>
    <h3 style="margin-bottom:10px;">Subscribers &amp; Meal Plan Status</h3>
    <div class="table-wrap" style="margin-bottom:24px;">
      <table>
        <thead><tr><th>Customer</th><th>Type</th><th>Plan</th><th>Meals Used</th><th>Payment Status</th><th>Status</th></tr></thead>
        <tbody>
          ${(subRes.subscriptions || []).map((s) => `
            <tr>
              <td><strong>${escapeHtml(s.customer_name)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(s.address)}</small></td>
              <td>${escapeHtml(s.customer_type.replace('_', ' '))}</td>
              <td>${escapeHtml(s.plan_name)}</td>
              <td>${s.meals_booked} / ${s.meals_per_month}</td>
              <td>${s.payment_status === 'active'
                ? '<span class="badge badge-success">Active</span>'
                : '<span class="badge badge-warning">Pending</span>'}</td>
              <td>${statusBadge(s.status)}</td>
            </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;">No subscribers this month.</td></tr>'}
        </tbody>
      </table>
    </div>
    <h3 style="margin-bottom:10px;">Recent Meal Bookings</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Date</th><th>Slot</th><th>Customer</th><th>Dish</th><th>Qty</th><th>Cost</th><th>Booking Status</th><th>Preparation</th><th>Delivery</th></tr></thead>
        <tbody>
          ${(bkRes.bookings || []).map((b) => `
            <tr>
              <td>${b.menu_date}</td><td>${b.meal_slot}</td><td>${escapeHtml(b.customer_name)}</td>
              <td><strong>${escapeHtml(b.item_name)}</strong></td><td>${b.quantity}</td><td>${fmtMoney(b.meal_cost)}</td>
              <td>${statusBadge(b.plan_status === 'pending' && b.status !== 'cancelled' ? 'pending' : b.status)}</td><td>${statusBadge(b.prep_status)}</td><td>${b.confirmation_status ? statusBadge(b.confirmation_status) : '—'}</td>            </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function renderMgrInvoices() {
  const main = document.getElementById('mgr-main');
  const [invRes, subRes] = await Promise.all([
    API.get(`/api/manager/invoices?month=${mgrMonth}`),
    API.get(`/api/manager/subscriptions?month=${mgrMonth}`),
  ]);
  const subs = subRes.subscriptions || [];
  const txns = invRes.payment_transactions || [];
  const invPays = invRes.invoice_payments || [];
  const logs = invRes.status_logs || [];

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Invoices &amp; Adjustments (${mgrMonth})</h1>
        <p>Confirmed Revenue: <strong style="color:var(--vegetarian);">${fmtMoney(invRes.confirmed_revenue || 0)}</strong> (Unpaid/unverified transactions are excluded).</p>
      </div>
      <button class="btn btn-primary" onclick='openAdjModal(${escapeHtml(JSON.stringify(subs))})'>+ Add Adjustment</button>
    </div>

    <h3 style="margin-bottom:10px;">Payment Verification (Meal Plans &amp; Cart Orders)</h3>
    <div class="table-wrap" style="margin-bottom:22px;">
      <table>
        <thead><tr><th>Invoice #</th><th>Customer</th><th>Type</th><th>Details</th><th>Amount</th><th>Ref</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${txns.map((t) => `
            <tr>
              <td><strong>${escapeHtml(t.invoice_no)}</strong></td>
              <td>${escapeHtml(t.customer_name)}</td>
              <td><span class="badge ${t.transaction_type === 'meal_plan' ? 'badge-info' : 'badge-seafood'}">${t.transaction_type === 'meal_plan' ? 'Meal Plan' : 'Cart'}</span></td>
              <td>${escapeHtml(t.items_summary || t.plan_name || '')}${t.verification_note ? `<br><small style="color:var(--text-muted);">Note: ${escapeHtml(t.verification_note)}</small>` : ''}</td>
              <td style="font-weight:700; ${t.payment_status !== 'paid' ? 'opacity:0.55; text-decoration:line-through;' : ''}">${fmtMoney(t.amount)}</td>
              <td><code>${escapeHtml(t.transaction_ref)}</code></td>
              <td>${statusBadge(t.payment_status)}${t.verified_by_name ? `<br><small style="color:var(--text-muted);">${escapeHtml(t.verified_by_name)}</small>` : ''}</td>
              <td>
                ${t.payment_status === 'paid'
                  ? `<button class="btn btn-danger btn-sm" onclick="changeTxnPaymentStatus(${t.transaction_id}, 'unpaid', '${escapeHtml(t.invoice_no)}')">Mark as Unpaid</button>`
                  : `<button class="btn btn-primary btn-sm" onclick="changeTxnPaymentStatus(${t.transaction_id}, 'paid', '${escapeHtml(t.invoice_no)}')">Verify as Paid</button>`}
              </td>
            </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;">No meal plan or cart payment transactions this month.</td></tr>'}
        </tbody>
      </table>
    </div>

    <h3 style="margin-bottom:10px;">Statement Payment Verification</h3>
    <div class="table-wrap" style="margin-bottom:22px;">
      <table>
        <thead><tr><th>Receipt #</th><th>Customer</th><th>Plan</th><th>Amount</th><th>Ref</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${invPays.map((p) => `
            <tr>
              <td><strong>${escapeHtml(p.receipt_no)}</strong></td>
              <td>${escapeHtml(p.customer_name)}</td>
              <td>${escapeHtml(p.plan_name)}</td>
              <td style="font-weight:700; ${(p.verification_status || 'paid') !== 'paid' ? 'opacity:0.55; text-decoration:line-through;' : ''}">${fmtMoney(p.amount)}</td>
              <td><code>${escapeHtml(p.transaction_ref)}</code></td>
              <td>${escapeHtml(p.payment_date)}</td>
              <td>${statusBadge(p.verification_status || 'paid')}${p.verified_by_name ? `<br><small style="color:var(--text-muted);">${escapeHtml(p.verified_by_name)}</small>` : ''}</td>
              <td>
                ${(p.verification_status || 'paid') === 'paid'
                  ? `<button class="btn btn-danger btn-sm" onclick="changeInvoicePayStatus(${p.payment_id}, 'unpaid', '${escapeHtml(p.receipt_no)}')">Mark as Unpaid</button>`
                  : `<button class="btn btn-primary btn-sm" onclick="changeInvoicePayStatus(${p.payment_id}, 'paid', '${escapeHtml(p.receipt_no)}')">Verify as Paid</button>`}
              </td>
            </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;">No statement payments this month.</td></tr>'}
        </tbody>
      </table>
    </div>

    <h3 style="margin-bottom:10px;">Monthly Statements</h3>
    <div class="table-wrap" style="margin-bottom:22px;">
      <table>
        <thead><tr><th>Invoice</th><th>Customer</th><th>Plan</th><th>Meal Charges</th><th>Adj / Credit</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
        <tbody>
          ${(invRes.invoices || []).map((i) => `
            <tr>
              <td>#${i.invoice_id}</td><td><strong>${escapeHtml(i.customer_name)}</strong></td><td>${escapeHtml(i.plan_name)}</td>
              <td>${fmtMoney(i.meal_charges)}</td><td>${fmtMoney(Number(i.adjustments_total) - Number(i.credit_applied))}</td>
              <td><strong>${fmtMoney(i.invoice_total)}</strong></td><td>${fmtMoney(i.total_paid)}</td>
              <td style="font-weight:700; color:${i.outstanding_balance > 0 ? 'var(--danger)' : 'var(--vegetarian)'};">${fmtMoney(i.outstanding_balance)}</td>
              <td>${statusBadge(i.status)}</td>
            </tr>`).join('') || '<tr><td colspan="9" style="text-align:center;">No invoices for this month.</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="cards-2">
      <div>
        <h3 style="margin-bottom:10px;">Applied Adjustments</h3>
        <div class="table-wrap">
          <table style="min-width:0;">
            <thead><tr><th>ID</th><th>Customer</th><th>Type</th><th>Amount</th><th>Reason</th><th>Date</th></tr></thead>
            <tbody>
              ${(invRes.adjustments || []).map((a) => `
                <tr><td>#${a.adjustment_id}</td><td>${escapeHtml(a.customer_name)}</td><td>${escapeHtml(a.adjustment_type)}</td><td>${fmtMoney(a.amount)}</td><td>${escapeHtml(a.reason)}</td><td>${escapeHtml(a.created_at)}</td></tr>`).join('')
                || '<tr><td colspan="6" style="text-align:center;">No adjustments recorded.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
      <div>
        <h3 style="margin-bottom:10px;">Payment Status Audit History</h3>
        <div class="table-wrap">
          <table style="min-width:0;">
            <thead><tr><th>When</th><th>Source</th><th>Change</th><th>Manager</th><th>Reason</th></tr></thead>
            <tbody>
              ${logs.map((l) => `
                <tr>
                  <td>${escapeHtml(l.changed_at)}</td>
                  <td>${escapeHtml(l.source_type === 'payment_transaction' ? `Txn #${l.source_id}` : `Pay #${l.source_id}`)}</td>
                  <td>${statusBadge(l.old_status)} → ${statusBadge(l.new_status)}</td>
                  <td>${escapeHtml(l.changed_by_name)}</td>
                  <td>${escapeHtml(l.reason || '')}</td>
                </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;">No status corrections recorded yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

async function changeTxnPaymentStatus(txnId, newStatus, label) {
  const promptMsg = newStatus === 'unpaid'
    ? `Reason for marking ${label} as UNPAID (e.g., Payment not received):`
    : `Note for verifying ${label} as PAID:`;
  const reason = prompt(promptMsg, newStatus === 'unpaid' ? 'Payment not received' : 'Payment verified');
  if (reason === null) return;
  try {
    const res = await API.put(`/api/manager/payment-transactions/${txnId}/status`, {
      payment_status: newStatus,
      reason: reason.trim(),
    });
    showToast(res.message, 'success');
    renderMgrInvoices();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function changeInvoicePayStatus(payId, newStatus, label) {
  const promptMsg = newStatus === 'unpaid'
    ? `Reason for marking ${label} as UNPAID (e.g., Payment not received):`
    : `Note for verifying ${label} as PAID:`;
  const reason = prompt(promptMsg, newStatus === 'unpaid' ? 'Payment not received' : 'Payment verified');
  if (reason === null) return;
  try {
    const res = await API.put(`/api/manager/invoice-payments/${payId}/status`, {
      payment_status: newStatus,
      reason: reason.trim(),
    });
    showToast(res.message, 'success');
    renderMgrInvoices();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openAdjModal(subs) {
  openModal('Add Booking / Invoice Adjustment', `
    <div class="form-group"><label>Subscription</label>
      <select id="adj-sub" class="form-control">${subs.map((s) => `<option value="${s.subscription_id}">${escapeHtml(s.customer_name)} — ${escapeHtml(s.plan_name)}</option>`).join('')}</select>
    </div>
    <div class="form-grid">
      <div class="form-group"><label>Type</label>
        <select id="adj-type" class="form-control"><option value="credit">Credit</option><option value="discount">Discount</option><option value="substitution">Substitution</option><option value="refund">Refund</option><option value="penalty">Penalty</option></select>
      </div>
      <div class="form-group"><label>Amount (negative reduces bill, ৳)</label><input id="adj-amt" type="number" step="1" class="form-control" value="-100"></div>
    </div>
    <div class="form-group"><label>Reason</label><input id="adj-reason" class="form-control" placeholder="e.g., Loyalty discount or missed garnish credit"></div>
    <button class="btn btn-primary" style="width:100%;" onclick="saveAdj()">Save Adjustment</button>
  `);
}

async function saveAdj() {
  try {
    const res = await API.post('/api/manager/adjustments', {
      subscription_id: Number(document.getElementById('adj-sub').value),
      billing_month: mgrMonth,
      adjustment_type: document.getElementById('adj-type').value,
      amount: Number(document.getElementById('adj-amt').value),
      reason: document.getElementById('adj-reason').value.trim(),
    });
    showToast(res.message, 'success');
    closeModal();
    renderMgrInvoices();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function renderMgrQuality() {
  const main = document.getElementById('mgr-main');
  const data = await API.get(`/api/manager/feedback?month=${mgrMonth}`);
  main.innerHTML = `
    <div class="dash-header"><div><h1>Quality Reports &amp; Customer Feedback (${mgrMonth})</h1><p>Track popular dishes, complaints, and respond directly to residents.</p></div></div>
    <h3 style="margin-bottom:10px;">Monthly Dish Quality Report</h3>
    <div class="table-wrap" style="margin-bottom:24px;">
      <table>
        <thead><tr><th>Dish</th><th>Deliveries</th><th>Reviews</th><th>Avg Rating</th><th>Taste</th><th>Freshness</th><th>Portion</th><th>Complaints</th></tr></thead>
        <tbody>
          ${(data.quality_report || []).map((q) => `
            <tr>
              <td><strong>${escapeHtml(q.item_name)}</strong> <span class="badge ${categoryBadgeClass(q.category)}">${escapeHtml(q.category)}</span></td>
              <td>${q.total_deliveries}</td><td>${q.total_reviews}</td>
              <td><strong style="color:var(--warning);">${q.avg_rating ? `★ ${q.avg_rating}` : '—'}</strong></td>
              <td>${q.avg_taste || '—'}</td><td>${q.avg_freshness || '—'}</td><td>${q.avg_portion || '—'}</td>
              <td>${q.complaint_count > 0 ? `<span class="badge badge-danger">${q.complaint_count}</span>` : '0'}</td>
            </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;">No dish stats yet.</td></tr>'}
        </tbody>
      </table>
    </div>
    <h3 style="margin-bottom:10px;">Customer Reviews &amp; Complaints</h3>
    <div style="display:flex; flex-direction:column; gap:12px;">
      ${(data.reviews || []).map((r) => `
        <div class="surface-card">
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <div><strong>${escapeHtml(r.item_name)}</strong> • <span style="color:var(--text-muted);">${escapeHtml(r.customer_name)} (${r.menu_date})</span></div>
            <div><span style="color:var(--warning); font-weight:700;">${starIcons(r.rating)}</span> ${r.complaint_type !== 'none' ? `<span class="badge badge-danger">${escapeHtml(r.complaint_type.replace('_', ' '))}</span>` : ''}</div>
          </div>
          <p style="margin:8px 0; font-size:0.9rem;">${escapeHtml(r.comment || '')}</p>
          ${r.restaurant_response
            ? `<div class="alert-banner alert-success" style="margin:0; padding:8px 12px; font-size:0.84rem;"><strong>Your Reply:</strong> ${escapeHtml(r.restaurant_response)}</div>`
            : `<div style="display:flex; gap:8px;"><input id="rep-${r.feedback_id}" class="form-control" placeholder="Write a response..."><button class="btn btn-primary btn-sm" onclick="sendFeedbackReply(${r.feedback_id})">Respond</button></div>`}
        </div>`).join('') || '<div class="empty-state">No feedback submitted for this month.</div>'}
    </div>
  `;
}

async function sendFeedbackReply(fbId) {
  const txt = document.getElementById(`rep-${fbId}`).value.trim();
  if (!txt) return;
  try {
    const res = await API.post(`/api/manager/feedback/${fbId}/respond`, { restaurant_response: txt });
    showToast(res.message, 'success');
    renderMgrQuality();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function renderMgrPreferences() {
  const main = document.getElementById('mgr-main');
  const data = await API.get('/api/manager/customer-preferences');
  main.innerHTML = `
    <div class="dash-header"><div><h1>Subscriber Preferences &amp; Allergies</h1><p>Review dietary restrictions and allergies so the kitchen can prepare safe alternatives.</p></div></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Customer</th><th>Calorie Limit</th><th>Diet Restrictions</th><th>Allergies</th><th>Meal Preferences</th></tr></thead>
        <tbody>
          ${(data.customers || []).map((c) => `
            <tr>
              <td><strong>${escapeHtml(c.name)}</strong></td>
              <td>${c.calorie_limit} kcal</td>
              <td>${escapeHtml(c.diet_restrictions || 'None')}</td>
              <td style="color:${c.allergies ? 'var(--danger)' : 'inherit'}; font-weight:${c.allergies ? '600' : '400'};">${escapeHtml(c.allergies || 'None')}</td>
              <td>${escapeHtml(c.meal_preferences || '—')}</td>
            </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;">No active subscribers.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}
