/* Restaurant Staff Kitchen Operations Dashboard */

let staffUser = null;
let staffTab = 'prep';
let staffDate = '2026-12-23';
let staffCache = null;

document.addEventListener('DOMContentLoaded', () => {
  staffUser = API.requireRole(['staff', 'manager']);
  if (!staffUser) return;
  document.getElementById('brand-mount').innerHTML = brandLogoHtml();
  document.getElementById('sidebar-user-name').textContent = staffUser.full_name;
  document.getElementById('sidebar-user-meta').textContent = `${staffUser.restaurant_name || 'Kitchen'} • Staff`;
  refreshAndRender();
});

function changeDate(d) {
  staffDate = d;
  refreshAndRender();
}

function switchTab(tab) {
  staffTab = tab;
  document.querySelectorAll('.side-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  renderActiveTab();
}

async function refreshAndRender() {
  try {
    staffCache = await API.get(`/api/staff/dashboard?date=${staffDate}`);
    renderActiveTab();
  } catch (err) {
    document.getElementById('staff-main').innerHTML = `<div class="alert-banner alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

function renderActiveTab() {
  if (!staffCache) return;
  if (staffTab === 'deliveries') return renderDeliveries();
  if (staffTab === 'issues') return renderIssues();
  return renderPrep();
}

function renderPrep() {
  const main = document.getElementById('staff-main');
  const preps = staffCache.preparations || [];
  const totalPrepared = preps.reduce((a, p) => a + Number(p.prepared_qty || 0), 0);
  const totalActual = preps.reduce((a, p) => a + Number(p.actual_qty || 0), 0);
  const totalWasted = preps.reduce((a, p) => a + Number(p.wasted_qty || 0), 0);

  main.innerHTML = `
    <div class="dash-header">
      <div>
        <h1>Daily Meal Preparation (${staffDate})</h1>
        <p>${escapeHtml(staffCache.restaurant?.restaurant_name || '')} • Wastage is automatically derived as Prepared − Actual.</p>
      </div>
      <button class="btn btn-primary" onclick="openPrepModal()">+ Record Prep Batch</button>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Menu Dishes</div><div class="kpi-value">${(staffCache.menu_items || []).length}</div><div class="kpi-sub">Scheduled today</div></div>
      <div class="kpi-card"><div class="kpi-label">Prepared Qty</div><div class="kpi-value" style="color:var(--seafood);">${totalPrepared}</div><div class="kpi-sub">Portions cooked</div></div>
      <div class="kpi-card"><div class="kpi-label">Actual Qty</div><div class="kpi-value" style="color:var(--vegetarian);">${totalActual}</div><div class="kpi-sub">Consumed / delivered</div></div>
      <div class="kpi-card"><div class="kpi-label">Derived Wastage</div><div class="kpi-value" style="color:${totalWasted > 0 ? 'var(--danger)' : 'var(--vegetarian)'};">${totalWasted}</div><div class="kpi-sub">Prepared − Actual</div></div>
    </div>
      <h3 style="margin-bottom:10px;">Individual Orders</h3>
    <div class="table-wrap" style="margin-bottom:20px;">
      <table>
        <thead><tr><th>Slot</th><th>Customer</th><th>Dish</th><th>Qty</th><th>Preparation Status</th></tr></thead>
        <tbody>
          ${(staffCache.deliveries || []).map((o) => `
            <tr>
              <td>${o.meal_slot}</td>
              <td>${escapeHtml(o.customer_name)}</td>
              <td><strong>${escapeHtml(o.item_name)}</strong></td>
              <td>${o.quantity}</td>
              <td>
                <select class="form-control" style="width:130px;" onchange="updateOrderPrepStatus('${o.menu_date}', ${o.entry_no}, ${o.booking_no}, this.value)">
                  ${['pending', 'ready', 'completed'].map((s) => `<option value="${s}" ${o.prep_status === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}
                </select>
              </td>
            </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;">No orders for this date.</td></tr>'}
        </tbody>
      </table>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Slot</th><th>Dish</th><th>Mode</th><th>Forecast</th><th>Prepared</th><th>Served</th><th>Actual</th><th>Leftover</th><th>Wasted</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${preps.map((p) => `
            <tr>
              <td>${p.meal_slot}</td>
              <td><strong>${escapeHtml(p.item_name)}</strong></td>
              <td>${escapeHtml(p.prep_mode)}</td>
              <td>${p.forecast_qty}</td>
              <td>${p.prepared_qty}</td>
              <td>${p.served_qty}</td>
              <td>${p.actual_qty}</td>
              <td>${p.leftover_qty}</td>
              <td style="font-weight:700; color:${p.wasted_qty > 0 ? 'var(--danger)' : 'var(--vegetarian)'};">${p.wasted_qty}</td>
              <td>
                <select class="form-control" style="width:130px; padding:4px 8px; font-size:0.8rem;" onchange="quickUpdatePrepStatus(${p.item_id}, '${p.prep_date}', '${escapeHtml(p.meal_slot)}', this.value)">
                  ${p.prep_status === 'in_progress' ? `<option value="in_progress" selected disabled>In Progress</option>` : ''}
                  <option value="pending" ${p.prep_status === 'pending' ? 'selected' : ''}>Pending</option>
                  <option value="ready" ${p.prep_status === 'ready' ? 'selected' : ''}>Ready</option>
                  <option value="completed" ${p.prep_status === 'completed' ? 'selected' : ''}>Completed</option>
                </select>
              </td>
              <td><button class="btn btn-outline btn-sm" onclick='openPrepModal(${escapeHtml(JSON.stringify(p))})'>Update</button></td>
            </tr>`).join('') || '<tr><td colspan="11" style="text-align:center;">No prep records for this date yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

async function quickUpdatePrepStatus(itemId, prepDate, mealSlot, newStatus) {
  try {
    const res = await API.request('/api/staff/preparations/status', {
      method: 'PATCH',
      body: JSON.stringify({
        item_id: itemId,
        prep_date: prepDate,
        meal_slot: mealSlot,
        prep_status: newStatus,
      }),
    });
    showToast(res.message, 'success');
    refreshAndRender();
  } catch (err) {
    showToast(err.message, 'error');
    refreshAndRender();
  }
}
async function updateOrderPrepStatus(menuDate, entryNo, bookingNo, newStatus) {
  try {
    const res = await API.request('/api/staff/orders/prep-status', {
      method: 'PATCH',
      body: JSON.stringify({ menu_date: menuDate, entry_no: entryNo, booking_no: bookingNo, prep_status: newStatus }),
    });
    showToast(res.message, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
  refreshAndRender();
}
function openPrepModal(p = null) {
  const items = staffCache.menu_items || [];
  openModal(p ? `Update Prep: ${p.item_name}` : 'Record Meal Preparation Batch', `
    <div class="form-grid">
      <div class="form-group full"><label>Dish</label>
        <select id="pr-item" class="form-control">
          ${items.map((i) => `<option value="${i.item_id}" data-slot="${i.meal_slot}" ${p && p.item_id === i.item_id ? 'selected' : ''}>${escapeHtml(i.item_name)} (${i.meal_slot} — ${i.booked_qty} booked)</option>`).join('')}
        </select>
      </div>
      <div class="form-group"><label>Meal Slot</label>
        <select id="pr-slot" class="form-control">
          <option ${p?.meal_slot === 'Breakfast' ? 'selected' : ''}>Breakfast</option>
          <option ${(!p || p?.meal_slot === 'Lunch') ? 'selected' : ''}>Lunch</option>
          <option ${p?.meal_slot === 'Dinner' ? 'selected' : ''}>Dinner</option>
          <option ${p?.meal_slot === 'Snacks' ? 'selected' : ''}>Snacks</option>
        </select>
      </div>
      <div class="form-group"><label>Prep Mode</label>
        <select id="pr-mode" class="form-control">
          <option value="batch" ${p?.prep_mode === 'batch' ? 'selected' : ''}>Batch</option>
          <option value="cook_to_order" ${p?.prep_mode === 'cook_to_order' ? 'selected' : ''}>Cook to Order</option>
          <option value="hybrid" ${p?.prep_mode === 'hybrid' ? 'selected' : ''}>Hybrid</option>
        </select>
      </div>
      <div class="form-group"><label>Forecast Qty</label><input id="pr-forecast" type="number" class="form-control" value="${p?.forecast_qty ?? 20}"></div>
      <div class="form-group"><label>Prepared Qty</label><input id="pr-prepared" type="number" class="form-control" value="${p?.prepared_qty ?? 20}"></div>
      <div class="form-group"><label>Served Qty</label><input id="pr-served" type="number" class="form-control" value="${p?.served_qty ?? 0}"></div>
      <div class="form-group"><label>Actual Qty</label><input id="pr-actual" type="number" class="form-control" value="${p?.actual_qty ?? 0}"></div>
      <div class="form-group"><label>Leftover Qty</label><input id="pr-leftover" type="number" class="form-control" value="${p?.leftover_qty ?? 0}"></div>
      <div class="form-group"><label>Status</label>
        <select id="pr-status" class="form-control">
          <option value="pending" ${p?.prep_status === 'pending' ? 'selected' : ''}>Pending</option>
          <option value="in_progress" ${p?.prep_status === 'in_progress' ? 'selected' : ''}>In Progress</option>
          <option value="ready" ${p?.prep_status === 'ready' ? 'selected' : ''}>Ready</option>
          <option value="completed" ${p?.prep_status === 'completed' ? 'selected' : ''}>Completed</option>
        </select>
      </div>
      <div class="form-group full"><label>Notes</label><input id="pr-notes" class="form-control" value="${escapeHtml(p?.notes || '')}"></div>
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="savePrep()">Save Preparation Record</button>
  `);
}

async function savePrep() {
  try {
    const res = await API.post('/api/staff/preparations', {
      item_id: Number(document.getElementById('pr-item').value),
      prep_date: staffDate,
      meal_slot: document.getElementById('pr-slot').value,
      prep_mode: document.getElementById('pr-mode').value,
      forecast_qty: Number(document.getElementById('pr-forecast').value),
      prepared_qty: Number(document.getElementById('pr-prepared').value),
      served_qty: Number(document.getElementById('pr-served').value),
      actual_qty: Number(document.getElementById('pr-actual').value),
      leftover_qty: Number(document.getElementById('pr-leftover').value),
      prep_status: document.getElementById('pr-status').value,
      notes: document.getElementById('pr-notes').value.trim() || null,
    });
    showToast(res.message, 'success');
    closeModal();
    refreshAndRender();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderDeliveries() {
  const main = document.getElementById('staff-main');
  const rows = staffCache.deliveries || [];
  main.innerHTML = `
    <div class="dash-header">
      <div><h1>Delivery &amp; Collection Confirmations (${staffDate})</h1><p>Missed meals are automatically charged ৳0.</p></div>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Slot</th><th>Customer</th><th>Dish</th><th>Booked</th><th>Confirmation</th><th>Charged</th><th>Actions</th></tr></thead>
        <tbody>
          ${rows.map((d) => `
            <tr>
              <td>${d.meal_slot}</td>
              <td><strong>${escapeHtml(d.customer_name)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(d.address)}</small></td>
              <td><strong>${escapeHtml(d.item_name)}</strong>${d.special_request ? `<br><small style="color:var(--warning);">Note: ${escapeHtml(d.special_request)}</small>` : ''}</td>
              <td>${d.quantity}× ${d.portion_size}</td>
              <td>${d.confirmation_status ? statusBadge(d.confirmation_status) : statusBadge('pending')}</td>
              <td>${d.actual_cost != null ? fmtMoney(d.actual_cost) : '—'}</td>
              <td style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="btn btn-primary btn-sm" onclick='openConfirmModal(${escapeHtml(JSON.stringify(d))})'>Confirm</button>
                <button class="btn btn-danger btn-sm" onclick='openLogIssueModal(${escapeHtml(JSON.stringify(d))})'>Log Issue</button>
              </td>
            </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;">No active bookings for this date.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function openConfirmModal(d) {
  openModal(`Confirm Delivery: ${d.customer_name}`, `
    <p style="font-size:0.86rem; color:var(--text-muted); margin-bottom:12px;">${escapeHtml(d.item_name)} • ${d.meal_slot} (${d.quantity} booked)</p>
    <div class="form-grid">
      <div class="form-group"><label>Confirmation Status</label>
        <select id="cd-status" class="form-control">
          <option value="delivered">Delivered</option>
          <option value="collected">Collected</option>
          <option value="partial">Partial</option>
          <option value="missed">Missed (৳0 charged)</option>
        </select>
      </div>
      <div class="form-group"><label>Qty Received</label><input id="cd-qty" type="number" class="form-control" value="${d.quantity}" min="0" max="${d.quantity}"></div>
      <div class="form-group full"><label>Substitution Applied (optional)</label><input id="cd-sub" class="form-control" placeholder="e.g., Tahini on side"></div>
      <div class="form-group full"><label>Notes</label><input id="cd-notes" class="form-control" placeholder="Handed over at lobby..."></div>
    </div>
    <button class="btn btn-primary" style="width:100%;" onclick="submitConfirmDelivery(${d.restaurant_id}, '${d.menu_date}', ${d.entry_no}, ${d.booking_no})">Save Confirmation</button>
  `);
}

async function submitConfirmDelivery(restId, menuDate, entryNo, bookingNo) {
  try {
    const statusVal = document.getElementById('cd-status').value;
    const res = await API.post('/api/staff/confirm-delivery', {
      restaurant_id: restId,
      menu_date: menuDate,
      entry_no: entryNo,
      booking_no: bookingNo,
      confirmation_status: statusVal,
      qty_received: statusVal === 'missed' ? 0 : Number(document.getElementById('cd-qty').value),
      substitution_applied: document.getElementById('cd-sub').value.trim() || null,
      notes: document.getElementById('cd-notes').value.trim() || null,
    });
    showToast(res.message, 'success');
    closeModal();
    refreshAndRender();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openLogIssueModal(d) {
  openModal(`Log Issue: ${d.item_name}`, `
    <div class="form-group"><label>Issue Type</label>
      <select id="iss-type" class="form-control">
        <option value="missing_item">Missing Item</option>
        <option value="incorrect_item">Incorrect Item</option>
        <option value="poor_quality">Poor Quality</option>
        <option value="late_delivery">Late Delivery</option>
        <option value="allergy_concern">Allergy Concern</option>
        <option value="portion_issue">Portion Issue</option>
      </select>
    </div>
    <div class="form-group"><label>Description</label><textarea id="iss-desc" class="form-control" placeholder="Describe the reported meal issue..."></textarea></div>
    <button class="btn btn-danger" style="width:100%;" onclick="submitIssue(${d.restaurant_id}, '${d.menu_date}', ${d.entry_no}, ${d.booking_no})">Log Meal Issue</button>
  `);
}

async function submitIssue(restId, menuDate, entryNo, bookingNo) {
  try {
    const res = await API.post('/api/staff/issues', {
      restaurant_id: restId,
      menu_date: menuDate,
      entry_no: entryNo,
      booking_no: bookingNo,
      issue_type: document.getElementById('iss-type').value,
      description: document.getElementById('iss-desc').value.trim(),
    });
    showToast(res.message, 'success');
    closeModal();
    refreshAndRender();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderIssues() {
  const main = document.getElementById('staff-main');
  const issues = staffCache.issues || [];
  main.innerHTML = `
    <div class="dash-header"><div><h1>Reported Meal Issues</h1><p>Track missing, incorrect, or quality issues through resolution.</p></div></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Date</th><th>Customer</th><th>Dish</th><th>Type</th><th>Description</th><th>Status</th><th>Update</th></tr></thead>
        <tbody>
          ${issues.map((i) => `
            <tr>
              <td>${i.menu_date}</td>
              <td>${escapeHtml(i.customer_name)}</td>
              <td><strong>${escapeHtml(i.item_name)}</strong></td>
              <td><span class="badge badge-danger">${escapeHtml(i.issue_type.replace('_', ' '))}</span></td>
              <td>${escapeHtml(i.description)}${i.resolution_note ? `<br><small style="color:var(--vegetarian);">Note: ${escapeHtml(i.resolution_note)}</small>` : ''}</td>
              <td>${statusBadge(i.resolution_status)}</td>
              <td>
                <select class="form-control" style="width:130px; padding:4px 8px; font-size:0.8rem;" onchange="updateIssueStatus(${i.issue_id}, this.value)">
                  <option value="open" ${i.resolution_status === 'open' ? 'selected' : ''}>Open</option>
                  <option value="investigating" ${i.resolution_status === 'investigating' ? 'selected' : ''}>Investigating</option>
                  <option value="resolved" ${i.resolution_status === 'resolved' ? 'selected' : ''}>Resolved</option>
                </select>
              </td>
            </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;">No reported issues.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

async function updateIssueStatus(issueId, newStatus) {
  try {
    const res = await API.put(`/api/staff/issues/${issueId}`, {
      resolution_status: newStatus,
      resolution_note: `Updated to ${newStatus} by ${staffUser.full_name}`,
    });
    showToast(res.message, 'success');
    refreshAndRender();
  } catch (err) {
    showToast(err.message, 'error');
  }
}
