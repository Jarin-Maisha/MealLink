/* Restaurant Manager Dashboard */

let mgrUser = null;
let mgrTab = 'overview';
let mgrMonth = '2026-12';
let mgrPrepDate = '2026-12-23';

document.addEventListener('DOMContentLoaded', () => {
  mgrUser = API.requireRole(['manager']);
  if (!mgrUser) return;
  document.getElementById('brand-mount').innerHTML = brandLogoHtml();
  document.getElementById('sidebar-user-name').textContent = mgrUser.full_name;
  document.getElementById('sidebar-user-meta').textContent = mgrUser.restaurant_name || 'Restaurant Manager';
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
      <div class="kpi-card"><div class="kpi-label">Delivered Revenue</div><div class="kpi-value" style="color:var(--seafood);">${fmtMoney(k.delivered_revenue)}</div><div class="kpi-sub">Confirmed deliveries</div></div>
      <div class="kpi-card"><div class="kpi-label">Wastage / Rating</div><div class="kpi-value" style="color:var(--bbq);">${k.total_wasted_portions || 0} <small style="font-size:0.9rem;">• ★${k.avg_rating || '-'}</small></div><div class="kpi-sub">Derived waste • ${k.open_issues || 0} open issues</div></div>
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
      <div class="form-group"><label>Monthly Price ($)</label><input id="mp-price" type="number" step="0.01" class="form-control" value="${p?.monthly_price || 150}"></div>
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
      <div class="form-group"><label>Price ($)</label><input id="di-price" type="number" step="0.01" class="form-control" value="${item?.price || 7.90}"></div>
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
  main.innerHTML = `
    <div class="dash-header"><div><h1>Daily Menus &amp; Cutoff Times</h1><p>Saving a daily menu notifies active subscribers automatically.</p></div></div>
    <div class="cards-2" style="margin-bottom:22px;">
      <div class="surface-card">
        <h3 style="margin-bottom:12px;">Create / Update Daily Menu</h3>
        <div class="form-grid">
          <div class="form-group full"><label>Menu Date</label><input id="dm-date" type="date" class="form-control" value="2026-12-24"></div>
          <div class="form-group"><label>Booking Cutoff</label><input id="dm-bcut" class="form-control" value="2026-12-24 10:30:00"></div>
          <div class="form-group"><label>Modify Cutoff</label><input id="dm-mcut" class="form-control" value="2026-12-24 09:00:00"></div>
          <div class="form-group full"><label>Update Note (sent to customers)</label><input id="dm-notes" class="form-control" placeholder="e.g., Fresh salmon restocked for Dec 24!"></div>
        </div>
        <button class="btn btn-primary" onclick="saveDailyMenu()">Save Menu &amp; Notify Subscribers</button>
      </div>
      <div class="surface-card">
        <h3 style="margin-bottom:12px;">Add Sequential Menu Entry</h3>
        <div class="form-grid">
          <div class="form-group"><label>Menu Date</label><input id="me-date" type="date" class="form-control" value="2026-12-24"></div>
          <div class="form-group"><label>Meal Slot</label><select id="me-slot" class="form-control"><option>Breakfast</option><option selected>Lunch</option><option>Dinner</option><option>Snacks</option></select></div>
          <div class="form-group full"><label>Dish</label><select id="me-item" class="form-control">${(itemRes.items || []).map((i) => `<option value="${i.item_id}">${escapeHtml(i.item_name)} ($${i.price})</option>`).join('')}</select></div>
          <div class="form-group"><label>Available Qty</label><input id="me-qty" type="number" class="form-control" value="25"></div>
          <div class="form-group"><label>Price on Day ($)</label><input id="me-price" type="number" step="0.01" class="form-control" value="8.90"></div>
        </div>
        <button class="btn btn-outline" onclick="addMenuEntry()">+ Add Entry to Menu</button>
      </div>
    </div>

    <div class="table-wrap">
      <table>
        <thead><tr><th>Date</th><th>Entry #</th><th>Slot</th><th>Dish</th><th>Price</th><th>Booked / Available</th></tr></thead>
        <tbody>
          ${(menuRes.entries || []).map((e) => `
            <tr>
              <td>${e.menu_date}</td>
              <td>#${e.entry_no}</td>
              <td>${e.meal_slot}</td>
              <td><strong>${escapeHtml(e.item_name)}</strong></td>
              <td>${fmtMoney(e.price_on_day)}</td>
              <td>${e.booked_qty} / ${e.available_qty}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function saveDailyMenu() {
  try {
    const res = await API.post('/api/manager/daily-menus', {
      menu_date: document.getElementById('dm-date').value,
      booking_cutoff_time: document.getElementById('dm-bcut').value.trim(),
      modify_cutoff_time: document.getElementById('dm-mcut').value.trim(),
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
    <h3 style="margin-bottom:10px;">Active Subscribers</h3>
    <div class="table-wrap" style="margin-bottom:24px;">
      <table>
        <thead><tr><th>Customer</th><th>Type</th><th>Plan</th><th>Meals Used</th><th>Budget</th><th>Spent</th><th>Remaining</th><th>Status</th></tr></thead>
        <tbody>
          ${(subRes.subscriptions || []).map((s) => `
            <tr>
              <td><strong>${escapeHtml(s.customer_name)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(s.address)}</small></td>
              <td>${escapeHtml(s.customer_type.replace('_', ' '))}</td>
              <td>${escapeHtml(s.plan_name)}</td>
              <td>${s.meals_booked} / ${s.meals_per_month}</td>
              <td>${fmtMoney(s.monthly_budget)}</td>
              <td>${fmtMoney(s.total_spent)}</td>
              <td>${fmtMoney(s.remaining_budget)}</td>
              <td>${statusBadge(s.status)}</td>
            </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;">No subscribers this month.</td></tr>'}
        </tbody>
      </table>
    </div>
    <h3 style="margin-bottom:10px;">Recent Meal Bookings</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Date</th><th>Slot</th><th>Customer</th><th>Dish</th><th>Qty</th><th>Cost</th><th>Booking Status</th><th>Delivery</th></tr></thead>
        <tbody>
          ${(bkRes.bookings || []).map((b) => `
            <tr>
              <td>${b.menu_date}</td><td>${b.meal_slot}</td><td>${escapeHtml(b.customer_name)}</td>
              <td><strong>${escapeHtml(b.item_name)}</strong></td><td>${b.quantity}</td><td>${fmtMoney(b.meal_cost)}</td>
              <td>${statusBadge(b.status)}</td><td>${b.confirmation_status ? statusBadge(b.confirmation_status) : '—'}</td>
            </tr>`).join('')}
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
  main.innerHTML = `
    <div class="dash-header">
      <div><h1>Invoices &amp; Adjustments (${mgrMonth})</h1><p>Totals, payments, and outstanding balances are calculated dynamically.</p></div>
      <button class="btn btn-primary" onclick='openAdjModal(${escapeHtml(JSON.stringify(subs))})'>+ Add Adjustment</button>
    </div>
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
    <h3 style="margin-bottom:10px;">Applied Adjustments</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>ID</th><th>Customer</th><th>Type</th><th>Amount</th><th>Reason</th><th>Date</th></tr></thead>
        <tbody>
          ${(invRes.adjustments || []).map((a) => `
            <tr><td>#${a.adjustment_id}</td><td>${escapeHtml(a.customer_name)}</td><td>${escapeHtml(a.adjustment_type)}</td><td>${fmtMoney(a.amount)}</td><td>${escapeHtml(a.reason)}</td><td>${escapeHtml(a.created_at)}</td></tr>`).join('')
            || '<tr><td colspan="6" style="text-align:center;">No adjustments recorded.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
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
      <div class="form-group"><label>Amount (negative reduces bill)</label><input id="adj-amt" type="number" step="0.01" class="form-control" value="-2.00"></div>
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
