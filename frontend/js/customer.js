/* Customer Dashboard — All 9 Core + Extension Features */

let currentUser = null;
let currentTab = 'overview';
let currentMonth = '2026-12';
let activeSub = null;
let allSubs = [];
let calendarCache = null;

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = API.requireRole(['customer']);
  if (!currentUser) return;

  document.getElementById('brand-mount').innerHTML = brandLogoHtml();
  document.getElementById('sidebar-user-name').textContent = currentUser.full_name;
  document.getElementById('sidebar-user-meta').textContent =
    currentUser.customer_type === 'membership_holder' ? 'Membership Holder' : 'Regular Customer';

  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  if (tabParam) currentTab = tabParam;

  await refreshDashboardMeta();
  switchTab(currentTab);
});

async function refreshDashboardMeta() {
  const data = await API.get(`/api/customer/dashboard?month=${currentMonth}`);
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
    const pct = s ? Number(s.budget_used_pct || 0) : 0;
    const cap = s ? Number(s.monthly_budget) + Number(s.carried_fwd_credit) : 0;
    const fillCls = pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : '';

    let alertHtml = '';
    if (s && pct >= 100) {
      alertHtml = `<div class="alert-banner alert-danger"><span><strong>Budget Exceeded:</strong> You have spent ${fmtMoney(s.total_spent)} of your ${fmtMoney(cap)} budget (${pct.toFixed(1)}%).</span><button class="btn btn-danger btn-sm" onclick="switchTab('budget')">Adjust Budget</button></div>`;
    } else if (s && pct >= 80) {
      alertHtml = `<div class="alert-banner alert-warning"><span><strong>Approaching Monthly Budget:</strong> You have used ${pct.toFixed(1)}% of ${fmtMoney(cap)}. Remaining: <strong>${fmtMoney(s.remaining_budget)}</strong>.</span><button class="btn btn-outline btn-sm" onclick="switchTab('budget')">View Expenses</button></div>`;
    }

    main.innerHTML = `
      <div class="dash-header">
        <div>
          <h1>Welcome back, ${escapeHtml(currentUser.full_name.split(' ')[0])}</h1>
          <p>${s ? `${escapeHtml(s.plan_name)} • ${escapeHtml(s.restaurant_name)} (${currentMonth})` : `No active subscription for ${currentMonth}`}</p>
        </div>
        <button class="btn btn-primary" onclick="switchTab('calendar')">+ Book Meals</button>
      </div>
      ${alertHtml}
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Actual Spent</div>
          <div class="kpi-value" style="color:var(--seafood);">${fmtMoney(s ? s.total_spent : 0)}</div>
          <div class="kpi-sub">Delivered meals only</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Remaining Budget</div>
          <div class="kpi-value" style="color:var(--vegetarian);">${fmtMoney(s ? s.remaining_budget : 0)}</div>
          <div class="kpi-sub">Cap: ${fmtMoney(cap)} (incl. credit)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Meals Booked</div>
          <div class="kpi-value">${s ? s.meals_booked : 0} / ${s ? s.meals_per_month : 0}</div>
          <div class="kpi-sub">${c.upcoming_count || 0} upcoming • ${c.cancelled_count || 0} cancelled</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Delivered</div>
          <div class="kpi-value" style="color:var(--bbq);">${c.delivered_count || 0}</div>
          <div class="kpi-sub">${c.missed_count || 0} missed ($0 charged)</div>
        </div>
      </div>

      ${s ? `
        <div class="surface-card" style="margin-bottom:22px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <strong>Monthly Budget Utilization (${currentMonth})</strong>
            <span class="badge ${pct >= 100 ? 'badge-danger' : pct >= 80 ? 'badge-warning' : 'badge-success'}">${pct.toFixed(1)}% Used</span>
          </div>
          <div class="progress-track"><div class="progress-fill ${fillCls}" style="width:${Math.min(pct, 100)}%;"></div></div>
          <div style="display:flex; justify-content:space-between; font-size:0.84rem; color:var(--text-muted);">
            <span>Spent: ${fmtMoney(s.total_spent)}</span>
            <span>Estimated Booked: ${fmtMoney(s.estimated_cost)}</span>
            <span>Carried Forward Credit: ${fmtMoney(s.carried_fwd_credit)}</span>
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
    const data = await API.get(`/api/customer/calendar?month=${currentMonth}${restFilter ? `&restaurant_id=${restFilter}` : ''}`);
    calendarCache = data;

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

    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let cells = weekdays.map((w) => `<div class="cal-weekday">${w}</div>`).join('');
    for (let i = 0; i < firstDay; i++) cells += `<div class="cal-day empty"></div>`;

    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${currentMonth}-${String(d).padStart(2, '0')}`;
      const isToday = ds === '2026-12-23';
      const booked = byDateBook[ds] || [];
      const menus = byDateMenu[ds] || [];

      const chips = [
        ...booked.map((b) => `
          <div class="cal-chip booked ${b.status === 'cancelled' ? 'cancelled' : ''}" onclick="openBookingDetailModal('${ds}', ${b.restaurant_id}, ${b.entry_no}, ${b.booking_no})" title="${escapeHtml(b.item_name)} (${b.status})">
            ✓ ${escapeHtml(b.meal_slot[0])}: ${escapeHtml(b.item_name)}
          </div>`),
        ...menus.slice(0, Math.max(0, 3 - booked.length)).map((e) => {
          const cls = e.category === 'Seafood' ? 'menu-seafood' : e.category === 'BBQ / Meat' ? 'menu-bbq' : 'menu-veg';
          const warn = e.conflict_info && e.conflict_info.has_conflict ? '⚠ ' : '';
          return `<div class="cal-chip ${cls}" onclick="openDayMenuModal('${ds}')" title="View menu for ${ds}">${warn}${escapeHtml(e.meal_slot[0])}: ${escapeHtml(e.item_name)}</div>`;
        }),
      ].join('');

      const more = menus.length > Math.max(0, 3 - booked.length)
        ? `<div style="font-size:0.7rem; color:var(--text-muted); cursor:pointer;" onclick="openDayMenuModal('${ds}')">+${menus.length - Math.max(0, 3 - booked.length)} more</div>`
        : '';

      cells += `
        <div class="cal-day ${isToday ? 'today' : ''}">
          <div class="cal-day-num">
            <span>${d}</span>
            ${menus.length ? `<button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px; font-size:0.7rem;" onclick="openDayMenuModal('${ds}')">+</button>` : ''}
          </div>
          ${chips}${more}
        </div>`;
    }

    main.innerHTML = `
      <div class="dash-header">
        <div>
          <h1>Monthly Meal Calendar (${currentMonth})</h1>
          <p>Breakfast, Lunch, Dinner &amp; Snacks • Bookings enforce cutoff times, stock limits &amp; allergen checks.</p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <span class="badge badge-seafood">Seafood</span>
          <span class="badge badge-veg">Vegetarian</span>
          <span class="badge badge-bbq">BBQ / Meat</span>
          <span class="badge badge-success">✓ Booked</span>
        </div>
      </div>
      ${!activeSub ? `<div class="alert-banner alert-warning">You need an active subscription for ${currentMonth} to book meals. <button class="btn btn-primary btn-sm" onclick="switchTab('plans')">Browse Plans</button></div>` : ''}
      <div class="calendar-grid">${cells}</div>
    `;
  } catch (err) {
    main.innerHTML = `<div class="alert-banner alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

function openDayMenuModal(dateStr) {
  const entries = (calendarCache.menu_entries || []).filter((e) => e.menu_date === dateStr);
  if (!entries.length) return;
  const html = `
    <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:14px;">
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
            <button type="button" class="btn btn-cat-solid btn-sm" ${(!e.can_book || e.remaining_qty <= 0 || !activeSub) ? 'disabled' : ''}
              onclick="submitBooking(${e.restaurant_id}, '${e.menu_date}', ${e.entry_no}, ${conflict && conflict.has_conflict ? 'true' : 'false'})">
              ${!e.can_book ? 'Cutoff Passed' : e.remaining_qty <= 0 ? 'Sold Out' : 'Book Meal'}
            </button>
          </div>
        </div>`;
    }).join('')}
  `;
  openModal(`Menu for ${dateStr}`, html);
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
        <p>One active subscription per plan per month. Meals booked cannot exceed the plan limit.</p>
      </div>
    </div>

    <h3 style="margin-bottom:12px;">Your Subscriptions</h3>
    <div class="table-wrap" style="margin-bottom:28px;">
      <table>
        <thead><tr><th>Month</th><th>Plan</th><th>Restaurant</th><th>Meals Used</th><th>Budget Cap</th><th>Spent (Derived)</th><th>Remaining</th><th>Status</th></tr></thead>
        <tbody>
          ${subs.map((s) => `
            <tr>
              <td><strong>${s.month_year}</strong></td>
              <td>${escapeHtml(s.plan_name)}</td>
              <td>${escapeHtml(s.restaurant_name)}</td>
              <td>${s.meals_booked} / ${s.meals_per_month}</td>
              <td>${fmtMoney(Number(s.monthly_budget) + Number(s.carried_fwd_credit))}</td>
              <td>${fmtMoney(s.total_spent)}</td>
              <td style="font-weight:700; color:var(--vegetarian);">${fmtMoney(s.remaining_budget)}</td>
              <td>${statusBadge(s.status)}</td>
            </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;">No subscriptions yet.</td></tr>'}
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
          <button class="btn btn-cat-solid" onclick="openSubscribeModal(${p.plan_id}, '${escapeHtml(p.plan_name)}', ${p.monthly_price})">Subscribe for ${currentMonth}</button>
        </article>`).join('')}
    </div>
  `;
}

function openSubscribeModal(planId, planName, defaultPrice) {
  openModal(`Subscribe: ${planName}`, `
    <div class="form-group">
      <label>Month</label>
      <input type="text" id="sub-month" class="form-control" value="${currentMonth}" placeholder="YYYY-MM">
    </div>
    <div class="form-group">
      <label>Your Monthly Meal Budget ($)</label>
      <input type="number" id="sub-budget" class="form-control" value="${defaultPrice}" step="1" min="10">
    </div>
    <div class="form-group">
      <label>Preferred Schedule</label>
      <input type="text" id="sub-sched" class="form-control" value="Mon-Sun • Lunch & Dinner">
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="confirmSubscribe(${planId})">Activate Subscription</button>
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
  const daily = data.daily_expenses || [];
  const weekly = data.weekly_expenses || [];
  const maxDay = Math.max(...daily.map((d) => Number(d.day_cost)), 1);
  const maxWeek = Math.max(...weekly.map((w) => Number(w.week_cost)), 1);

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Monthly Budget Management (${currentMonth})</h1>
        <p>Total spent &amp; remaining budget are calculated dynamically from delivered meals.</p>
      </div>
    </div>
    ${s ? `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Monthly Budget</div><div class="kpi-value">${fmtMoney(s.monthly_budget)}</div><div class="kpi-sub">+ ${fmtMoney(s.carried_fwd_credit)} carried credit</div></div>
        <div class="kpi-card"><div class="kpi-label">Actual Spent</div><div class="kpi-value" style="color:var(--seafood);">${fmtMoney(s.total_spent)}</div><div class="kpi-sub">${s.budget_used_pct}% utilized</div></div>
        <div class="kpi-card"><div class="kpi-label">Remaining Budget</div><div class="kpi-value" style="color:var(--vegetarian);">${fmtMoney(s.remaining_budget)}</div><div class="kpi-sub">Derived live</div></div>
        <div class="kpi-card"><div class="kpi-label">Estimated Booked</div><div class="kpi-value" style="color:var(--bbq);">${fmtMoney(s.estimated_cost)}</div><div class="kpi-sub">Incl. upcoming meals</div></div>
      </div>

      <div class="surface-card" style="margin-bottom:22px;">
        <h3 style="margin-bottom:12px;">Update Your Monthly Budget Target</h3>
        <div style="display:flex; gap:12px; flex-wrap:wrap; align-items:flex-end;">
          <div class="form-group" style="margin:0; min-width:180px;">
            <label>New Monthly Budget ($)</label>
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
    ` : `<div class="empty-state">No subscription found for ${currentMonth}.</div>`}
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
        <h1>Daily Food Consumption Records (${currentMonth})</h1>
        <p>Only delivered, collected, or partially received meals are recorded and charged.</p>
      </div>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Meals Received</div><div class="kpi-value">${sm.total_meals || 0}</div><div class="kpi-sub">Confirmed deliveries</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Cost</div><div class="kpi-value" style="color:var(--seafood);">${fmtMoney(sm.total_cost)}</div><div class="kpi-sub">Actual meal charges</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Calories</div><div class="kpi-value" style="color:var(--vegetarian);">${sm.total_calories || 0}</div><div class="kpi-sub">kcal consumed</div></div>
      <div class="kpi-card"><div class="kpi-label">Avg Meal Cost</div><div class="kpi-value">${fmtMoney(sm.avg_meal_cost)}</div><div class="kpi-sub">Per received portion</div></div>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Delivered</th><th>Dish</th><th>Slot</th><th>Qty</th><th>Cost</th><th>Status</th><th>Feedback</th></tr></thead>
        <tbody>
          ${(data.records || []).map((r) => `
            <tr>
              <td>${escapeHtml(r.delivered_date)}</td>
              <td><strong>${escapeHtml(r.item_name)}</strong><br><small style="color:var(--text-muted);">${r.calories} kcal • ${escapeHtml(r.restaurant_name)}</small></td>
              <td>${r.meal_slot}</td>
              <td>${r.qty_received}</td>
              <td style="font-weight:700;">${fmtMoney(r.actual_cost)}</td>
              <td>${statusBadge(r.confirmation_status)}</td>
              <td>
                ${r.feedback_id
                  ? `<span style="color:var(--warning); font-weight:700;">${starIcons(r.rating)}</span>${r.restaurant_response ? `<br><small style="color:var(--vegetarian);">Replied</small>` : ''}`
                  : `<button class="btn btn-outline btn-sm" onclick="openFeedbackModal(${r.record_id}, '${escapeHtml(r.item_name)}')">Rate Meal</button>`}
              </td>
            </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;">No received meals recorded for this month.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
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
  const data = await API.get('/api/customer/invoices');
  const invoices = data.invoices || [];
  const payments = data.payments || [];

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Monthly Invoices &amp; Payments</h1>
        <p>Full or partial payments supported. Outstanding balances are calculated dynamically.</p>
      </div>
    </div>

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

    <h3 style="margin-bottom:12px;">Payment History &amp; Digital Receipts</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Receipt #</th><th>Date</th><th>Invoice</th><th>Method</th><th>Transaction Ref</th><th>Amount</th><th>Receipt</th></tr></thead>
        <tbody>
          ${payments.map((p) => `
            <tr>
              <td><strong>${escapeHtml(p.receipt_no)}</strong></td>
              <td>${escapeHtml(p.payment_date)}</td>
              <td>#${p.invoice_id} (${p.billing_month})</td>
              <td>${escapeHtml(p.payment_method.replace('_', ' '))}</td>
              <td><code>${escapeHtml(p.transaction_ref)}</code></td>
              <td style="font-weight:700; color:var(--vegetarian);">${fmtMoney(p.amount)}</td>
              <td><button class="btn btn-outline btn-sm" onclick='showReceipt(${escapeHtml(JSON.stringify(p))})'>View Receipt</button></td>
            </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;">No payments made yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function openPayModal(invoiceId, balance) {
  openModal(`Pay Invoice #${invoiceId}`, `
    <p style="margin-bottom:14px; color:var(--text-muted);">Outstanding Balance: <strong style="color:var(--text-dark);">${fmtMoney(balance)}</strong></p>
    <div class="form-group">
      <label>Amount to Pay ($) — full or partial</label>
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
