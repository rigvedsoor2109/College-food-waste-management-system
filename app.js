(() => {
  const STORAGE_KEY = 'sprout-canteen-tracker-v1';
  const starterMenu = [
    { id: 'starter-thali', name: 'Veg thali', note: 'Rice, dal, vegetables and roti', icon: '🥗' },
    { id: 'starter-wrap', name: 'Paneer wrap', note: 'A quick, filling lunch', icon: '🌯' },
    { id: 'starter-rice', name: 'Lemon rice', note: 'Light, bright and simple', icon: '🍋' }
  ];

  const defaultState = () => ({
    menu: starterMenu.map(item => ({ ...item })),
    orders: [],
    service: [],
    bufferPercent: 8,
    cutoffTime: null,
    baselineAverage: null,
    targetPercent: 15,
    bannerDismissed: false,
    adminPinHash: null
  });

  let state = readState();
  let adminAuthenticated = false;
  let toastTimer;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function readState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return defaultState();
      const parsed = JSON.parse(saved);
      return {
        ...defaultState(),
        ...parsed,
        menu: Array.isArray(parsed.menu) ? parsed.menu : starterMenu.map(item => ({ ...item })),
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        service: Array.isArray(parsed.service) ? parsed.service : []
      };
    } catch {
      return defaultState();
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      $('#storageNotice').hidden = true;
    } catch {
      $('#storageNotice').hidden = false;
      $('#storageNotice').textContent = 'This browser is blocking local storage. Your entries may reset when you close the page.';
    }
  }

  function localDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function parseDate(key) {
    const [year, month, day] = key.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function selectedDay() {
    return $('#serviceDate').value || localDateKey();
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function formatShortDate(key) {
    return parseDate(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function formatLongDate(key) {
    return parseDate(key).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  function formatTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  function menuItem(id) {
    return state.menu.find(item => item.id === id);
  }

  function itemName(id) {
    const found = menuItem(id);
    return found ? found.name : 'Removed menu item';
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
  }

  function setView(name) {
    if (['overview', 'waste', 'insights'].includes(name) && !adminAuthenticated) name = 'login';
    const labels = { overview: 'Staff overview', orders: 'Student orders', waste: 'Service & waste', insights: 'Insights', login: 'Admin login' };
    $$('.page-view').forEach(view => {
      const active = view.id === `view-${name}`;
      view.classList.toggle('active', active);
      view.hidden = !active;
    });
    $$('.nav-link').forEach(button => button.classList.toggle('active', button.dataset.view === name));
    $('#breadcrumbCurrent').textContent = labels[name] || 'Overview';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderAdminAccess() {
    const isSetup = !state.adminPinHash;
    $('#pinSetupPanel').hidden = !isSetup;
    $('#pinLoginPanel').hidden = isSetup;
    $$('[data-staff-only]').forEach(element => { element.hidden = !adminAuthenticated; });
    const adminNav = $('#navAdmin');
    adminNav.hidden = adminAuthenticated;
  }

  async function hashAdminPin(pin) {
    if (globalThis.crypto?.subtle && typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(`sprout-prototype:${pin}`);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    }
    return `demo-${[...pin].reverse().join('')}`;
  }

  function ordersFor(day) {
    return state.orders.filter(order => order.date === day);
  }

  function serviceFor(day) {
    return state.service.filter(record => record.date === day);
  }

  function renderSelects() {
    const orderSelect = $('#orderItem');
    const serviceSelect = $('#serviceItem');
    const oldOrderValue = orderSelect.value;
    const oldServiceValue = serviceSelect.value;
    const options = state.menu.length
      ? state.menu.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')
      : '<option value="">Add a menu item first</option>';
    orderSelect.innerHTML = options;
    serviceSelect.innerHTML = options;
    if (state.menu.some(item => item.id === oldOrderValue)) orderSelect.value = oldOrderValue;
    if (state.menu.some(item => item.id === oldServiceValue)) serviceSelect.value = oldServiceValue;
    const disabled = state.menu.length === 0;
    orderSelect.disabled = disabled;
    serviceSelect.disabled = disabled;
    $('#orderForm button[type="submit"]').disabled = disabled;
    $('#serviceForm button[type="submit"]').disabled = disabled;
  }

  function renderOverview() {
    const day = selectedDay();
    const dayOrders = ordersFor(day);
    const dayService = serviceFor(day);
    const orderCount = dayOrders.reduce((sum, entry) => sum + entry.quantity, 0);
    const servedTotal = dayService.reduce((sum, entry) => sum + entry.served, 0);
    const leftoversTotal = dayService.reduce((sum, entry) => sum + entry.leftovers, 0);
    const plannedTotal = state.menu.reduce((sum, item) => {
      const count = dayOrders.filter(order => order.itemId === item.id).reduce((total, order) => total + order.quantity, 0);
      return sum + (count ? Math.ceil(count * (1 + Number(state.bufferPercent || 0) / 100)) : 0);
    }, 0);
    $('#metricOrders').textContent = orderCount;
    $('#metricPlanned').textContent = plannedTotal;
    $('#metricServed').textContent = servedTotal;
    $('#metricLeftovers').textContent = leftoversTotal;
    $('#metricOrdersHint').textContent = orderCount ? `${dayOrders.length} anonymous submission${dayOrders.length === 1 ? '' : 's'}` : 'No orders recorded yet';
    $('#bufferFoot').textContent = `Includes a ${Number(state.bufferPercent || 0)}% planning buffer`;
    $('#bufferPercent').value = Number(state.bufferPercent ?? 8);
    $('#cutoffTime').value = state.cutoffTime || '';
    $('#metricServedHint').textContent = dayService.length ? `${dayService.length} menu item${dayService.length === 1 ? '' : 's'} logged` : 'Add a service record below';
    $('#metricWasteHint').textContent = dayService.length ? 'Recorded after service' : 'No waste logged yet';
    $('#todayLabel').textContent = day === localDateKey() ? 'YOUR SERVICE SNAPSHOT · TODAY' : 'YOUR SERVICE SNAPSHOT · SELECTED DAY';
    $('#headerDateText').textContent = formatLongDate(day).toUpperCase();

    const rows = state.menu.map((item, index) => {
      const itemOrders = dayOrders.filter(order => order.itemId === item.id);
      const ordered = itemOrders.reduce((sum, order) => sum + order.quantity, 0);
      const smallCount = itemOrders.filter(order => order.portion === 'Small').reduce((sum, order) => sum + order.quantity, 0);
      const regularCount = itemOrders.filter(order => order.portion === 'Regular').reduce((sum, order) => sum + order.quantity, 0);
      const plan = ordered ? Math.ceil(ordered * (1 + Number(state.bufferPercent || 0) / 100)) : 0;
      const itemService = dayService.filter(record => record.itemId === item.id);
      const itemServed = itemService.reduce((sum, record) => sum + record.served, 0);
      return `<tr><td><span class="table-item"><i class="dish-dot dot-${index % 4}"></i>${escapeHtml(item.name)}</span></td><td><span class="table-count">${ordered}</span>${ordered ? `<small class="portion-split">${smallCount} small · ${regularCount} regular</small>` : ''}</td><td><span class="table-plan">${plan}<span class="plan-plus">${ordered ? `+${plan - ordered}` : ''}</span></span></td><td><span class="table-count">${itemService.length ? itemServed : '—'}</span></td></tr>`;
    }).join('');
    $('#planRows').innerHTML = rows || '<tr><td colspan="4" class="empty-inline">Add menu items to start planning.</td></tr>';

    $('#todayMenu').innerHTML = state.menu.length ? state.menu.slice(0, 4).map((item, index) => {
      const count = dayOrders.filter(order => order.itemId === item.id).reduce((sum, entry) => sum + entry.quantity, 0);
      return `<div class="today-menu-row"><span class="dish-thumb">${item.icon || ['🥗', '🌯', '🍋', '🍲'][index % 4]}</span><span class="dish-info"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.note || 'Canteen menu item')}</small></span><span class="dish-orders">${count} ordered</span></div>`;
    }).join('') : '<div class="empty-inline">No menu items yet. Add dishes from Staff menu tools.</div>';

    const activity = [
      ...dayOrders.map(order => ({ type: 'order', time: order.createdAt, text: `<strong>${escapeHtml(order.quantity)} portion${order.quantity === 1 ? '' : 's'}</strong> pre-ordered · ${escapeHtml(itemName(order.itemId))}` })),
      ...dayService.map(record => ({ type: 'waste', time: record.updatedAt, text: `<strong>${escapeHtml(record.leftovers)} edible portion${record.leftovers === 1 ? '' : 's'}</strong> left · ${escapeHtml(itemName(record.itemId))}` }))
    ].sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 4);
    $('#activityList').innerHTML = activity.length ? activity.map(entry => `<div class="activity-row"><span class="activity-icon ${entry.type === 'waste' ? 'waste' : ''}">${entry.type === 'waste' ? '⌁' : '↗'}</span><span class="activity-copy">${entry.text}</span><span class="activity-time">${formatTime(entry.time)}</span></div>`).join('') : '<div class="empty-inline">No activity yet. A student order or service log will appear here.</div>';
  }

  function renderOrders() {
    const day = selectedDay();
    const items = state.menu;
    const dayOrders = ordersFor(day);
    const total = dayOrders.reduce((sum, order) => sum + order.quantity, 0);
    const isOpen = isOrderWindowOpen(day);
    $('#orderItem').disabled = !items.length || !isOpen;
    $('#orderForm button[type="submit"]').disabled = !items.length || !isOpen;
    const orderNote = $('#orderWindowNote');
    orderNote.classList.toggle('closed', !isOpen);
    if (day < localDateKey()) orderNote.textContent = 'This service day has passed. Choose today or a future day to accept orders.';
    else if (!isOpen) orderNote.textContent = `Pre-orders closed at ${formatCutoff(state.cutoffTime)}. Change the cut-off in the overview if needed.`;
    else if (day === localDateKey() && state.cutoffTime) orderNote.textContent = `Pre-orders are open until ${formatCutoff(state.cutoffTime)}.`;
    else if (day > localDateKey() && state.cutoffTime) orderNote.textContent = `Pre-orders open for this service day; the cut-off is ${formatCutoff(state.cutoffTime)}.`;
    else orderNote.textContent = 'Orders are open for this prototype. Canteen staff can set a cut-off in Admin.';
    $('#menuCount').textContent = `${items.length} dish${items.length === 1 ? '' : 'es'}`;
    $('#orderMenuCards').innerHTML = items.length ? items.map((item, index) => {
      return `<article class="order-menu-card"><div class="order-menu-top"><span class="dish-illustration">${item.icon || ['🥗', '🌯', '🍋', '🍲'][index % 4]}</span><span class="order-dish-copy"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.note || 'Choose small or regular')}</small></span></div><div class="order-card-footer"><span>Small · Regular</span><strong>Available to pre-order</strong></div></article>`;
    }).join('') : '<div class="history-empty">No dishes on the menu yet. Check back after canteen staff updates it.</div>';
    $('#menuManageList').innerHTML = items.length ? items.map(item => `<span class="menu-manage-chip"><span>${escapeHtml(item.name)}</span><button type="button" data-remove-menu="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)} from menu">×</button></span>`).join('') : '<span class="empty-inline">The menu is empty. Add dishes from the staff area.</span>';
  }

  function renderService() {
    const day = selectedDay();
    const records = serviceFor(day).sort((a, b) => itemName(a.itemId).localeCompare(itemName(b.itemId)));
    $('#logDateChip').textContent = formatShortDate(day).toUpperCase();
    $('#serviceHistory').innerHTML = records.length ? `<div class="table-wrap"><table class="history-table"><thead><tr><th>MENU ITEM</th><th>PREP.</th><th>SERVED</th><th>LEFT</th></tr></thead><tbody>${records.map(record => `<tr><td>${escapeHtml(itemName(record.itemId))}</td><td>${record.prepared}</td><td>${record.served}</td><td>${record.leftovers}</td></tr>`).join('')}</tbody></table></div>` : '<div class="history-empty">No service entries for this day yet.<br>Record each menu item after service.</div>';
  }

  function isOrderWindowOpen(day) {
    const today = localDateKey();
    if (day < today) return false;
    if (day > today || !state.cutoffTime) return true;
    const [hours, minutes] = state.cutoffTime.split(':').map(Number);
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() < hours * 60 + minutes;
  }

  function formatCutoff(value) {
    if (!value) return '';
    const [hours, minutes] = value.split(':').map(Number);
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  function renderInsights() {
    const end = parseDate(selectedDay());
    const series = [];
    for (let offset = 6; offset >= 0; offset--) {
      const day = new Date(end);
      day.setDate(day.getDate() - offset);
      const key = localDateKey(day);
      const total = serviceFor(key).reduce((sum, record) => sum + record.leftovers, 0);
      series.push({ key, total, logged: serviceFor(key).length > 0, label: day.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2) });
    }
    const weeklyTotal = series.reduce((sum, day) => sum + day.total, 0);
    const loggedDays = series.filter(day => day.logged).length;
    const average = loggedDays ? weeklyTotal / loggedDays : 0;
    const hasRecentRecords = loggedDays > 0;
    $('#weeklyAverage').textContent = hasRecentRecords ? `${average.toFixed(1)}` : '—';
    $('#weeklyAverageHint').textContent = hasRecentRecords ? `${weeklyTotal} portions across ${loggedDays} logged service day${loggedDays === 1 ? '' : 's'}` : 'Log service days to see a trend';
    $('#targetDisplay').textContent = Number(state.targetPercent || 15);
    $('#targetPercent').value = Number(state.targetPercent || 15);
    $('#baselineAverage').value = state.baselineAverage == null ? '' : state.baselineAverage;

    let reduction = null;
    const baseline = Number(state.baselineAverage);
    if (Number.isFinite(baseline) && baseline > 0 && hasRecentRecords) reduction = ((baseline - average) / baseline) * 100;
    $('#reductionValue').textContent = reduction == null ? '—' : `${reduction > 0 ? '+' : ''}${reduction.toFixed(1)}%`;
    $('#reductionHint').textContent = reduction == null
      ? (state.baselineAverage == null ? 'Enter a measured baseline below' : !hasRecentRecords ? 'Log at least one service day to compare' : baseline === 0 ? 'A zero baseline cannot show a percentage reduction' : 'Log at least one service day to compare')
      : `Baseline: ${baseline.toFixed(1)} portions / day`;
    const target = Number(state.targetPercent || 15);
    const progress = reduction == null || target <= 0 ? 0 : Math.max(0, Math.min(100, (reduction / target) * 100));
    $('#targetProgress').style.width = `${progress}%`;
    $('#progressCopy').textContent = reduction == null ? 'Not measured yet' : `${Math.round(progress)}% of target`;

    const maxValue = Math.max(1, ...series.map(day => day.total));
    $('#trendChart').innerHTML = series.map(day => {
      const height = day.total === 0 ? 0 : Math.max(5, (day.total / maxValue) * 100);
      const valueLabel = day.logged ? day.total : '—';
      const description = day.logged ? `${day.total} edible portions` : 'no service record';
      return `<div class="chart-day ${day.logged ? '' : 'unlogged'}" title="${formatLongDate(day.key)}: ${description}"><span class="chart-value">${valueLabel}</span><span class="chart-bar-track"><span class="chart-bar" style="height:${height}%"></span></span><span class="chart-label">${day.label}</span></div>`;
    }).join('');
  }

  function renderAll() {
    renderSelects();
    renderOverview();
    renderOrders();
    renderService();
    renderInsights();
    $('#sampleBanner').hidden = Boolean(state.bannerDismissed);
  }

  $$('.nav-link').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  $$('[data-go]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    setView(button.dataset.go);
  }));

  $('#serviceDate').value = localDateKey();
  $('#serviceDate').addEventListener('change', renderAll);
  $('#bufferPercent').addEventListener('change', () => {
    const value = Number($('#bufferPercent').value);
    if (!Number.isInteger(value) || value < 0 || value > 30) {
      $('#bufferPercent').value = Number(state.bufferPercent ?? 8);
      showToast('Choose a planning buffer from 0% to 30%.');
      return;
    }
    state.bufferPercent = value;
    persist();
    renderAll();
    showToast(`Planning buffer set to ${value}%.`);
  });
  $('#cutoffTime').addEventListener('change', () => {
    state.cutoffTime = $('#cutoffTime').value || null;
    persist();
    renderAll();
    showToast(state.cutoffTime ? `Pre-order cut-off set to ${formatCutoff(state.cutoffTime)}.` : 'Pre-order cut-off cleared.');
  });
  $('#dismissBanner').addEventListener('click', () => {
    state.bannerDismissed = true;
    persist();
    renderAll();
  });

  $('#quantityMinus').addEventListener('click', () => {
    const input = $('#orderQuantity');
    input.value = Math.max(1, Number(input.value || 1) - 1);
  });
  $('#quantityPlus').addEventListener('click', () => {
    const input = $('#orderQuantity');
    input.value = Math.min(20, Number(input.value || 1) + 1);
  });

  $('#orderForm').addEventListener('submit', event => {
    event.preventDefault();
    if (!isOrderWindowOpen(selectedDay())) {
      showToast('The pre-order window is closed for this service day.');
      renderAll();
      return;
    }
    const itemId = $('#orderItem').value;
    const quantity = Number($('#orderQuantity').value);
    const portion = $('input[name="portion"]:checked').value;
    if (!itemId || !menuItem(itemId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      showToast('Choose a menu item and a quantity from 1 to 20.');
      return;
    }
    state.orders.push({ id: `order-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, itemId, quantity, portion, date: selectedDay(), createdAt: new Date().toISOString() });
    persist();
    renderAll();
    $('#orderQuantity').value = 1;
    showToast('Pre-order added. Thanks for helping the canteen plan.');
  });

  $('#serviceForm').addEventListener('submit', event => {
    event.preventDefault();
    const itemId = $('#serviceItem').value;
    const prepared = Number($('#preparedCount').value);
    const served = Number($('#servedCount').value);
    const leftovers = Number($('#leftoverCount').value);
    if (!itemId || !menuItem(itemId)) {
      showToast('Add a menu item before saving a service record.');
      return;
    }
    if (![prepared, served, leftovers].every(value => Number.isInteger(value) && value >= 0)) {
      showToast('Enter whole, non-negative portion counts.');
      return;
    }
    if (leftovers > prepared) {
      showToast('Leftover portions can’t exceed the number prepared. Please check the entry.');
      return;
    }
    const date = selectedDay();
    const existing = state.service.find(record => record.date === date && record.itemId === itemId);
    const updatedRecord = { id: existing?.id || `service-${Date.now()}`, itemId, prepared, served, leftovers, date, updatedAt: new Date().toISOString() };
    if (existing) state.service = state.service.map(record => record.id === existing.id ? updatedRecord : record);
    else state.service.push(updatedRecord);
    persist();
    renderAll();
    showToast(existing ? 'Service record updated for this dish.' : 'Service record saved.');
  });

  $('#openMenuDialog').addEventListener('click', () => $('#menuDialog').showModal());
  $('#cancelMenuDialog').addEventListener('click', () => $('#menuDialog').close());
  $('#menuForm').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('#newMenuName').value.trim();
    const note = $('#newMenuNote').value.trim();
    if (!name) return;
    if (state.menu.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showToast('That dish is already on the menu.');
      return;
    }
    const icons = ['🥘', '🍛', '🥙', '🍲'];
    state.menu.push({ id: `menu-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, name, note: note || 'Choose a small or regular portion', icon: icons[state.menu.length % icons.length] });
    persist();
    renderAll();
    $('#menuForm').reset();
    $('#menuDialog').close();
    showToast(`${name} added to the menu.`);
  });

  $('#menuManageList').addEventListener('click', event => {
    const button = event.target.closest('[data-remove-menu]');
    if (!button) return;
    const id = button.dataset.removeMenu;
    const hasHistory = state.orders.some(order => order.itemId === id) || state.service.some(record => record.itemId === id);
    if (hasHistory) {
      showToast('This dish has saved records, so it can’t be removed.');
      return;
    }
    const item = menuItem(id);
    state.menu = state.menu.filter(menuEntry => menuEntry.id !== id);
    persist();
    renderAll();
    if (item) showToast(`${item.name} removed from the menu.`);
  });

  $('#baselineForm').addEventListener('submit', event => {
    event.preventDefault();
    const baselineInput = $('#baselineAverage').value.trim();
    const baseline = baselineInput === '' ? null : Number(baselineInput);
    const target = Number($('#targetPercent').value);
    if (baseline !== null && (!Number.isFinite(baseline) || baseline < 0)) {
      showToast('Enter a measured baseline of zero or more portions per day.');
      return;
    }
    if (!Number.isInteger(target) || target < 1 || target > 90) {
      showToast('Choose a target between 1% and 90%.');
      return;
    }
    state.baselineAverage = baseline;
    state.targetPercent = target;
    persist();
    renderAll();
    showToast('Baseline and pilot target saved.');
  });

  $('#resetData').addEventListener('click', () => {
    if (!window.confirm('Clear all student orders, service logs, and baseline values saved in this browser? Your menu and buffer setting will stay.')) return;
    state.orders = [];
    state.service = [];
    state.baselineAverage = null;
    state.bannerDismissed = false;
    persist();
    renderAll();
    showToast('Activity cleared. Your menu and buffer are unchanged.');
  });

  $('#adminSetupForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (state.adminPinHash) return;
    const pin = $('#setupPin').value;
    const confirmation = $('#setupPinConfirm').value;
    if (!/^\d{4,12}$/.test(pin)) {
      showToast('Choose a PIN with 4 to 12 digits.');
      return;
    }
    if (pin !== confirmation) {
      showToast('The PINs do not match.');
      return;
    }
    state.adminPinHash = await hashAdminPin(pin);
    persist();
    adminAuthenticated = true;
    renderAdminAccess();
    setView('overview');
    showToast('Staff PIN created for this browser.');
  });

  $('#adminLoginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const pin = $('#loginPin').value;
    if (!state.adminPinHash || await hashAdminPin(pin) !== state.adminPinHash) {
      $('#loginPin').value = '';
      showToast('That staff PIN doesn’t match this browser.');
      return;
    }
    adminAuthenticated = true;
    renderAdminAccess();
    setView('overview');
    $('#loginPin').value = '';
    showToast('Signed in to the staff area.');
  });

  $('#adminSignOut').addEventListener('click', () => {
    adminAuthenticated = false;
    $('#serviceDate').value = localDateKey();
    renderAdminAccess();
    renderAll();
    setView('orders');
    showToast('Signed out. Student ordering stays open.');
  });

  renderAdminAccess();
  setView('orders');
  persist();
  renderAll();
})();
