/**
 * ClearBill Solutions | Smart Invoice and Billing Manager
 * Accurate Accounts, Honest Bills
 * Vanilla ES6+ SPA Controller
 */

// Official Indian States & Union Territories with GST State Codes
const INDIAN_STATES = [
    { code: '01', name: 'Jammu & Kashmir' },
    { code: '02', name: 'Himachal Pradesh' },
    { code: '03', name: 'Punjab' },
    { code: '04', name: 'Chandigarh' },
    { code: '05', name: 'Uttarakhand' },
    { code: '06', name: 'Haryana' },
    { code: '07', name: 'Delhi' },
    { code: '08', name: 'Rajasthan' },
    { code: '09', name: 'Uttar Pradesh' },
    { code: '10', name: 'Bihar' },
    { code: '11', name: 'Sikkim' },
    { code: '12', name: 'Arunachal Pradesh' },
    { code: '13', name: 'Nagaland' },
    { code: '14', name: 'Manipur' },
    { code: '15', name: 'Mizoram' },
    { code: '16', name: 'Tripura' },
    { code: '17', name: 'Meghalaya' },
    { code: '18', name: 'Assam' },
    { code: '19', name: 'West Bengal' },
    { code: '20', name: 'Jharkhand' },
    { code: '21', name: 'Odisha' },
    { code: '22', name: 'Chhattisgarh' },
    { code: '23', name: 'Madhya Pradesh' },
    { code: '24', name: 'Gujarat' },
    { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
    { code: '27', name: 'Maharashtra' },
    { code: '29', name: 'Karnataka' },
    { code: '30', name: 'Goa' },
    { code: '31', name: 'Lakshadweep' },
    { code: '32', name: 'Kerala' },
    { code: '33', name: 'Tamil Nadu' },
    { code: '34', name: 'Puducherry' },
    { code: '35', name: 'Andaman and Nicobar Islands' },
    { code: '36', name: 'Telangana' },
    { code: '37', name: 'Andhra Pradesh' },
    { code: '38', name: 'Ladakh' }
];

const GSTIN_REGEX = /^[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z]{1}[1-9A-Za-z]{1}[Zz][0-9A-Za-z]{1}$/;

// Application State
const state = {
    currentView: 'dashboard',
    activeFilter: 'ALL',
    productGstFilter: 'ALL',
    chartPeriod: '6m', // '6m', '12m', or 'year'
    isSidebarCollapsed: false,
    customers: [],
    products: [],
    invoices: [],
    allInvoices: [],
    dashboardStats: null,
    dashboardCharts: null,
    businessSettings: {
        companyName: 'ClearBill Solutions',
        state: 'Karnataka',
        stateCode: '29',
        currencySymbol: '₹',
        upiId: 'clearbill@upi',
        logoUrl: ''
    },
    editingInvoiceId: null,
    editorDirty: false,
    pendingLeaveView: null,
    quickCustomerCallback: false,
    currentModalInvoiceId: null,
    currentModalInvoiceTemplate: 'red',
    selectedTemplate: 'red',
    previewZoom: 'fit',
    previewTimeout: null,
    previewAbortController: null,
    deleteTarget: { type: null, id: null },
    notificationsDismissed: false,
    paletteItems: [],
    paletteSelectedIndex: -1,
    filteredReportInvoices: []
};

// Chart.js Instances
let revenueChartInstance = null;
let statusDoughnutInstance = null;
let reportTaxChartInstance = null;
let sparklineInstances = {};

// ==========================================
// Initialization
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    document.documentElement.classList.add('dark');
    try { localStorage.setItem('clearbill_theme', 'dark'); } catch (e) {}

    restoreSidebarCollapse();
    populateStateDropdowns();
    updateDashboardDateBadge();
    setupKeyboardShortcuts();
    setupNotificationListeners();
    window.addEventListener('resize', applyPreviewFrameScale);
    window.addEventListener('hashchange', handleHashNavigation);

    await Promise.all([
        loadSettings(),
        loadCustomers(),
        loadProducts(),
        loadInvoices('ALL'),
        loadDashboard()
    ]);

    const hash = window.location.hash.replace('#', '');
    if (['dashboard', 'invoices', 'customers', 'products', 'reports', 'settings'].includes(hash)) {
        navigateTo(hash, { skipDirtyCheck: true });
    } else {
        navigateTo('dashboard', { skipDirtyCheck: true });
    }
});

function handleHashNavigation() {
    const hash = window.location.hash.replace('#', '');
    if (['dashboard', 'invoices', 'customers', 'products', 'reports', 'settings'].includes(hash) && hash !== state.currentView) {
        navigateTo(hash, { skipHashUpdate: true });
    }
}

function updateDashboardDateBadge() {
    const el = document.getElementById('dashboard-date-label');
    if (el) {
        el.textContent = new Date().toLocaleDateString('en-IN', {
            weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
        });
    }
}

function populateStateDropdowns() {
    populateStateSelect('setting-state', 'Karnataka');
    populateStateSelect('customer-state', 'Karnataka');
}

function populateStateSelect(selectId, selectedValue = '') {
    const select = document.getElementById(selectId);
    if (!select) return;
    let html = '<option value="">-- Select State / UT --</option>';
    let matched = false;
    INDIAN_STATES.forEach(s => {
        const isSel = selectedValue && s.name.toLowerCase() === selectedValue.trim().toLowerCase();
        if (isSel) matched = true;
        html += `<option value="${escapeHtml(s.name)}" ${isSel ? 'selected' : ''}>${escapeHtml(s.name)} (${s.code})</option>`;
    });
    if (selectedValue && !matched) {
        html += `<option value="${escapeHtml(selectedValue)}" selected>${escapeHtml(selectedValue)}</option>`;
    }
    select.innerHTML = html;
}

// ==========================================
// Error Parsing & Helpers
// ==========================================
async function extractApiErrorMessage(res) {
    try {
        const err = await res.json();
        if (err.validationErrors && typeof err.validationErrors === 'object') {
            const details = Object.values(err.validationErrors).join(' • ');
            if (details) return details;
        }
        return err.message || err.error || MESSAGES.toasts.error;
    } catch (e) {
        return MESSAGES.toasts.error;
    }
}

function setButtonLoading(btnId, isLoading, loadingText = 'Saving...') {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    if (isLoading) {
        if (!btn.dataset.originalHtml) btn.dataset.originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner"></span><span>${escapeHtml(loadingText)}</span>`;
    } else {
        btn.disabled = false;
        if (btn.dataset.originalHtml) {
            btn.innerHTML = btn.dataset.originalHtml;
        }
    }
}

// ==========================================
// Notifications Popover System
// ==========================================
function setupNotificationListeners() {
    document.addEventListener('click', (e) => {
        const dropdown = document.getElementById('notification-dropdown');
        const container = document.getElementById('notification-bell-container');
        if (dropdown && !dropdown.classList.contains('hidden')) {
            if (container && !container.contains(e.target)) {
                dropdown.classList.add('hidden');
            }
        }
    });
}

async function toggleNotificationDropdown(event) {
    if (event) event.stopPropagation();
    const dropdown = document.getElementById('notification-dropdown');
    if (!dropdown) return;
    const isOpening = dropdown.classList.contains('hidden');
    dropdown.classList.toggle('hidden');
    if (isOpening) {
        if (!state.allInvoices || state.allInvoices.length === 0) {
            try {
                const res = await fetch('/api/invoices');
                if (res.ok) state.allInvoices = await res.json();
            } catch (e) {
                console.error('Failed to pre-fetch invoices for notifications:', e);
            }
        }
        renderNotificationsDropdown();
    }
}

function closeNotificationDropdown() {
    const dropdown = document.getElementById('notification-dropdown');
    if (dropdown) dropdown.classList.add('hidden');
}

function dismissAllNotifications() {
    state.notificationsDismissed = true;
    const bellBadge = document.getElementById('bell-overdue-count');
    if (bellBadge) bellBadge.classList.add('hidden');
    const pill = document.getElementById('notif-badge-pill');
    if (pill) pill.classList.add('hidden');
    showToast('Notification badge dismissed', 'info');
}

function updateNotificationBadge() {
    const sourceList = (state.allInvoices && state.allInvoices.length > 0) ? state.allInvoices : state.invoices;
    const overdueCount = (state.dashboardStats && state.dashboardStats.overdueInvoicesCount != null)
        ? state.dashboardStats.overdueInvoicesCount
        : sourceList.filter(isInvoiceOverdue).length;

    const bellBadge = document.getElementById('bell-overdue-count');
    const pill = document.getElementById('notif-badge-pill');
    const navBadge = document.getElementById('nav-overdue-badge');

    if (bellBadge) {
        if (overdueCount > 0 && !state.notificationsDismissed) {
            bellBadge.textContent = overdueCount;
            bellBadge.classList.remove('hidden');
        } else {
            bellBadge.classList.add('hidden');
        }
    }
    if (pill) {
        if (overdueCount > 0) {
            pill.textContent = `${overdueCount} Overdue`;
            pill.classList.remove('hidden');
        } else {
            pill.classList.add('hidden');
        }
    }
    if (navBadge) {
        if (overdueCount > 0) {
            navBadge.textContent = overdueCount;
            navBadge.classList.remove('hidden');
        } else {
            navBadge.classList.add('hidden');
        }
    }
}

function renderNotificationsDropdown() {
    const container = document.getElementById('notification-items-list');
    if (!container) return;

    const sourceList = (state.allInvoices && state.allInvoices.length > 0) ? state.allInvoices : state.invoices;
    const overdueInvoices = sourceList.filter(isInvoiceOverdue);

    let html = '';

    if (overdueInvoices.length > 0) {
        overdueInvoices.forEach(inv => {
            const overdueDays = daysPastDue(inv.dueDate);
            html += `
                <div class="p-3.5 hover:bg-white/[0.04] transition-colors flex items-start gap-3">
                    <div class="w-8 h-8 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
                    </div>
                    <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-bold text-xs text-[var(--text-main)] truncate">${escapeHtml(inv.invoiceNumber)}</span>
                            <span class="text-[11px] text-rose-400 font-bold tabular-nums">${formatCurrency(inv.totalAmount)}</span>
                        </div>
                        <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                            ${escapeHtml(inv.customerName || 'Customer')} &bull; Due ${formatDate(inv.dueDate)}
                            ${overdueDays > 0 ? `<span class="text-rose-400 font-semibold">(${overdueDays}d overdue)</span>` : ''}
                        </p>
                        <div class="flex items-center gap-1.5 mt-2 flex-wrap">
                            <button type="button" class="btn-outline-theme !py-0.5 !px-2 text-[10px]" onclick="closeNotificationDropdown(); openPreviewModal(${inv.id}, '${escapeAttr(inv.templateName)}')">View</button>
                            <button type="button" class="btn-outline-theme !py-0.5 !px-2 text-[10px] !text-[#13DEB9] !border-[#13DEB9]/40 hover:!bg-[#13DEB9]/15" onclick="quickUpdateInvoiceStatus(${inv.id}, 'PAID')">Mark Paid</button>
                            <button type="button" class="btn-outline-theme !py-0.5 !px-2 text-[10px] !text-[#25D366] !border-[#25D366]/40 hover:!bg-[#25D366]/15" onclick="sendInvoiceOnWhatsApp(${inv.id})">WhatsApp</button>
                        </div>
                    </div>
                </div>
            `;
        });
    } else {
        html += `
            <div class="p-6 text-center space-y-1">
                <div class="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-2">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
                </div>
                <div class="text-xs font-bold text-[var(--text-main)]">All Invoices Settled</div>
                <p class="text-[11px] text-[var(--text-muted)]">No overdue bills or payment delays detected.</p>
            </div>
        `;
    }

    html += `
        <div class="p-3 bg-[var(--table-header)]/70 flex items-center gap-3">
            <div class="w-8 h-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </div>
            <div class="flex-1 min-w-0">
                <div class="text-xs font-bold text-[var(--text-main)]">GST Billing Engine Ready</div>
                <div class="text-[10px] text-[var(--text-muted)]">Automatic CGST+SGST / IGST &amp; UPI QR active.</div>
            </div>
        </div>
    `;

    container.innerHTML = html;
}

// ==========================================
// Sidebar Collapse & Mobile Drawer
// ==========================================
function restoreSidebarCollapse() {
    try {
        const saved = localStorage.getItem('clearbill_sidebar_collapsed');
        if (saved === 'true') {
            state.isSidebarCollapsed = true;
            const sidebar = document.getElementById('main-sidebar');
            if (sidebar) sidebar.classList.add('sidebar-collapsed');
        }
    } catch (e) {}
}

function toggleSidebarCollapse() {
    state.isSidebarCollapsed = !state.isSidebarCollapsed;
    const sidebar = document.getElementById('main-sidebar');
    if (!sidebar) return;
    sidebar.classList.toggle('sidebar-collapsed', state.isSidebarCollapsed);
    try { localStorage.setItem('clearbill_sidebar_collapsed', String(state.isSidebarCollapsed)); } catch (e) {}
}

function toggleMobileSidebar() {
    const sidebar = document.getElementById('main-sidebar');
    const overlay = document.getElementById('mobile-drawer-overlay');
    if (!sidebar || !overlay) return;

    const isClosed = sidebar.classList.contains('-translate-x-full');
    if (isClosed) {
        sidebar.classList.remove('-translate-x-full');
        overlay.classList.remove('hidden');
    } else {
        sidebar.classList.add('-translate-x-full');
        overlay.classList.add('hidden');
    }
}

// ==========================================
// Navigation & Unsaved Guard
// ==========================================
function attemptLeaveEditor(targetView) {
    if (state.currentView === 'invoice-editor' && state.editorDirty) {
        state.pendingLeaveView = targetView;
        const modal = document.getElementById('unsaved-modal');
        if (modal) modal.classList.remove('hidden');
        return;
    }
    navigateTo(targetView, { skipDirtyCheck: true });
}

function closeUnsavedModal() {
    const modal = document.getElementById('unsaved-modal');
    if (modal) modal.classList.add('hidden');
    state.pendingLeaveView = null;
}

function confirmDiscardAndLeave() {
    const target = state.pendingLeaveView || 'invoices';
    state.editorDirty = false;
    updateDirtyIndicator();
    closeUnsavedModal();
    navigateTo(target, { skipDirtyCheck: true });
}

function navigateTo(viewName, options = {}) {
    if (!options.skipDirtyCheck && state.currentView === 'invoice-editor' && viewName !== 'invoice-editor' && state.editorDirty) {
        attemptLeaveEditor(viewName);
        return;
    }

    state.currentView = viewName;
    if (!options.skipHashUpdate && viewName !== 'invoice-editor') {
        window.location.hash = viewName;
    }

    // Close mobile drawer if open
    const sidebar = document.getElementById('main-sidebar');
    const overlay = document.getElementById('mobile-drawer-overlay');
    if (sidebar && overlay && !sidebar.classList.contains('-translate-x-full') && window.innerWidth < 768) {
        sidebar.classList.add('-translate-x-full');
        overlay.classList.add('hidden');
    }

    document.querySelectorAll('main > section').forEach(sec => sec.classList.add('hidden'));

    const target = document.getElementById(`view-${viewName}`);
    if (target) {
        target.classList.remove('hidden');
        // Restart animation smoothly
        target.classList.remove('view-animate');
        void target.offsetWidth;
        target.classList.add('view-animate');
    }

    // Highlight sidebar item (keep Invoices highlighted inside invoice-editor)
    const activeSidebarView = viewName === 'invoice-editor' ? 'invoices' : viewName;
    document.querySelectorAll('#sidebar-nav .nav-item-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-view') === activeSidebarView);
    });

    // Hide quick "New Bill" in topbar while already editing an invoice
    const topbarBtn = document.getElementById('topbar-new-invoice-btn');
    if (topbarBtn) {
        topbarBtn.classList.toggle('hidden', viewName === 'invoice-editor');
    }

    // Update Breadcrumb Trail
    const bcTrail = document.getElementById('breadcrumb-trail');
    if (bcTrail) {
        if (viewName === 'invoice-editor') {
            const editorLabel = state.editingInvoiceId ? 'Edit Invoice' : 'Create New Invoice';
            bcTrail.innerHTML = `
                <button type="button" onclick="navigateTo('dashboard')" class="hover:text-white transition-colors">Home</button>
                <span>/</span>
                <button type="button" onclick="attemptLeaveEditor('invoices')" class="hover:text-white transition-colors">Invoices</button>
                <span>/</span>
                <span id="breadcrumb-current" class="font-semibold text-[#38BDF8]">${editorLabel}</span>
            `;
        } else {
            const titles = {
                dashboard: 'Dashboard',
                customers: 'Customers',
                products: 'Products & Services',
                invoices: 'Invoices',
                reports: 'Business Reports',
                settings: 'Business Settings'
            };
            bcTrail.innerHTML = `
                <button type="button" onclick="navigateTo('dashboard')" class="hover:text-white transition-colors">Home</button>
                <span>/</span>
                <span id="breadcrumb-current" class="font-semibold text-[#38BDF8]">${titles[viewName] || viewName}</span>
            `;
        }
    }

    if (viewName === 'dashboard') {
        loadDashboard();
    } else if (viewName === 'invoices') {
        loadInvoices(state.activeFilter);
    } else if (viewName === 'customers') {
        loadCustomers();
    } else if (viewName === 'products') {
        loadProducts();
    } else if (viewName === 'reports') {
        loadReports();
    } else if (viewName === 'settings') {
        loadSettings();
    } else if (viewName === 'invoice-editor') {
        setTimeout(applyPreviewFrameScale, 40);
    }
}

// ==========================================
// Keyboard Shortcuts & Command Palette
// ==========================================
function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === '/') {
            e.preventDefault();
            openSearchModal();
        } else if (e.key === 'Escape') {
            closeAllModals();
        }
    });
}

function closeAllModals() {
    closeSearchModal();
    closeCustomerModal();
    closeProductModal();
    closePreviewModal();
    closeDeleteModal();
    closeUnsavedModal();
    closeNotificationDropdown();
}

function closeModalOnBackdrop(event, modalId, closeFn) {
    if (event.target.id === modalId && typeof closeFn === 'function') {
        closeFn();
    }
}

function openSearchModal() {
    const modal = document.getElementById('search-palette-modal');
    const input = document.getElementById('palette-search-input');
    if (modal) {
        modal.classList.remove('hidden');
        if (input) {
            input.value = '';
            setTimeout(() => input.focus(), 10);
            runGlobalPaletteSearch('');
        }
    }
}

function closeSearchModal() {
    const modal = document.getElementById('search-palette-modal');
    if (modal) modal.classList.add('hidden');
}

function closeSearchModalOnBackdrop(e) {
    if (e.target.id === 'search-palette-modal') {
        closeSearchModal();
    }
}

function handlePaletteKeyDown(e) {
    if (!state.paletteItems.length) return;
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.paletteSelectedIndex = (state.paletteSelectedIndex + 1) % state.paletteItems.length;
        highlightPaletteSelection();
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.paletteSelectedIndex = (state.paletteSelectedIndex - 1 + state.paletteItems.length) % state.paletteItems.length;
        highlightPaletteSelection();
    } else if (e.key === 'Enter') {
        e.preventDefault();
        const idx = state.paletteSelectedIndex >= 0 ? state.paletteSelectedIndex : 0;
        const item = state.paletteItems[idx];
        if (item && typeof item.action === 'function') {
            closeSearchModal();
            item.action();
        }
    }
}

function highlightPaletteSelection() {
    document.querySelectorAll('#palette-results .palette-item').forEach((el, idx) => {
        const active = idx === state.paletteSelectedIndex;
        el.classList.toggle('palette-active', active);
        if (active) el.scrollIntoView({ block: 'nearest' });
    });
}

function executePaletteItem(idx) {
    const item = state.paletteItems[idx];
    if (item && typeof item.action === 'function') {
        closeSearchModal();
        item.action();
    }
}

function runGlobalPaletteSearch(q) {
    const container = document.getElementById('palette-results');
    if (!container) return;
    const clean = (q || '').trim().toLowerCase();

    const quickActions = [
        { label: 'Create New Invoice', hint: 'Open side-by-side GST editor', tag: 'Action', action: () => openInvoiceEditor() },
        { label: 'Add New Customer', hint: 'Register client & GSTIN', tag: 'Action', action: () => { navigateTo('customers'); openCustomerModal(); } },
        { label: 'Add Product / Service', hint: 'Add catalog HSN & GST slab', tag: 'Action', action: () => { navigateTo('products'); openProductModal(); } },
        { label: 'View Business Reports', hint: 'CGST, SGST, IGST & CSV export', tag: 'Navigate', action: () => navigateTo('reports') },
        { label: 'Business Settings & UPI QR', hint: 'Logo, GSTIN, state code & UPI', tag: 'Navigate', action: () => navigateTo('settings') }
    ];

    state.paletteItems = [];
    state.paletteSelectedIndex = 0;

    if (!clean) {
        let html = `<div class="px-3 py-1.5 font-bold text-[10px] text-[var(--text-muted)] uppercase tracking-wider">Quick Actions</div>`;
        quickActions.forEach(qa => {
            const idx = state.paletteItems.length;
            state.paletteItems.push(qa);
            html += `
                <button type="button" class="palette-item w-full text-left p-2.5 rounded-xl border border-transparent hover:bg-white/5 flex items-center justify-between transition-colors ${idx === 0 ? 'palette-active' : ''}" onclick="executePaletteItem(${idx})">
                    <div>
                        <span class="font-semibold text-[var(--text-main)]">${escapeHtml(qa.label)}</span>
                        <span class="text-[var(--text-muted)] ml-2 text-[11px]">${escapeHtml(qa.hint)}</span>
                    </div>
                    <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#0085FF]/15 text-[#38BDF8]">${qa.tag}</span>
                </button>
            `;
        });
        container.innerHTML = html;
        return;
    }

    const invoiceSource = (state.allInvoices && state.allInvoices.length) ? state.allInvoices : state.invoices;

    const matchedActions = quickActions.filter(a => a.label.toLowerCase().includes(clean) || a.hint.toLowerCase().includes(clean));
    const matchedInvoices = invoiceSource.filter(inv =>
        (inv.invoiceNumber && inv.invoiceNumber.toLowerCase().includes(clean)) ||
        (inv.customerName && inv.customerName.toLowerCase().includes(clean)) ||
        (inv.status && inv.status.toLowerCase().includes(clean))
    );
    const matchedCustomers = state.customers.filter(c =>
        (c.name && c.name.toLowerCase().includes(clean)) ||
        (c.phone && c.phone.toLowerCase().includes(clean)) ||
        (c.email && c.email.toLowerCase().includes(clean)) ||
        (c.city && c.city.toLowerCase().includes(clean)) ||
        (c.state && c.state.toLowerCase().includes(clean)) ||
        (c.gstin && c.gstin.toLowerCase().includes(clean))
    );
    const matchedProducts = state.products.filter(p =>
        (p.name && p.name.toLowerCase().includes(clean)) ||
        (p.hsnCode && p.hsnCode.toLowerCase().includes(clean))
    );

    let html = '';

    if (matchedInvoices.length > 0) {
        html += `<div class="px-3 py-1.5 font-bold text-[10px] text-[var(--text-muted)] uppercase tracking-wider">Invoices (${matchedInvoices.length})</div>`;
        matchedInvoices.forEach(inv => {
            const idx = state.paletteItems.length;
            state.paletteItems.push({ action: () => openPreviewModal(inv.id, inv.templateName) });
            html += `
                <button type="button" class="palette-item w-full text-left p-2.5 rounded-xl border border-transparent hover:bg-white/5 flex items-center justify-between transition-colors ${idx === 0 ? 'palette-active' : ''}" onclick="executePaletteItem(${idx})">
                    <div class="flex items-center gap-2 min-w-0">
                        <span class="font-bold text-[var(--text-main)] font-mono">${escapeHtml(inv.invoiceNumber)}</span>
                        <span class="text-[var(--text-muted)] truncate">${escapeHtml(inv.customerName || 'N/A')}</span>
                        ${renderStatusBadge(inv.status)}
                    </div>
                    <span class="font-bold text-[var(--text-main)] tabular-nums shrink-0 ml-2">${formatCurrency(inv.totalAmount)}</span>
                </button>
            `;
        });
    }

    if (matchedCustomers.length > 0) {
        html += `<div class="px-3 py-1.5 font-bold text-[10px] text-[var(--text-muted)] uppercase tracking-wider mt-1">Customers (${matchedCustomers.length})</div>`;
        matchedCustomers.forEach(c => {
            const idx = state.paletteItems.length;
            state.paletteItems.push({ action: () => { navigateTo('customers'); openCustomerModal(c.id); } });
            html += `
                <button type="button" class="palette-item w-full text-left p-2.5 rounded-xl border border-transparent hover:bg-white/5 flex items-center justify-between transition-colors ${idx === 0 ? 'palette-active' : ''}" onclick="executePaletteItem(${idx})">
                    <div class="min-w-0">
                        <span class="font-bold text-[var(--text-main)]">${escapeHtml(c.name)}</span>
                        <span class="text-[var(--text-muted)] ml-2 text-[11px]">${escapeHtml(c.city || '')}${c.city && c.state ? ', ' : ''}${escapeHtml(c.state || '')}</span>
                    </div>
                    <span class="text-[var(--text-muted)] text-[11px] shrink-0 ml-2">${escapeHtml(c.phone || c.email || '')}</span>
                </button>
            `;
        });
    }

    if (matchedProducts.length > 0) {
        html += `<div class="px-3 py-1.5 font-bold text-[10px] text-[var(--text-muted)] uppercase tracking-wider mt-1">Products &amp; Services (${matchedProducts.length})</div>`;
        matchedProducts.forEach(p => {
            const idx = state.paletteItems.length;
            state.paletteItems.push({ action: () => openInvoiceEditor(null, { prefillProductId: p.id }) });
            html += `
                <button type="button" class="palette-item w-full text-left p-2.5 rounded-xl border border-transparent hover:bg-white/5 flex items-center justify-between transition-colors ${idx === 0 ? 'palette-active' : ''}" onclick="executePaletteItem(${idx})">
                    <div class="min-w-0">
                        <span class="font-bold text-[var(--text-main)]">${escapeHtml(p.name)}</span>
                        <span class="text-[var(--text-muted)] ml-2 text-[11px] font-mono">HSN: ${escapeHtml(p.hsnCode || '-')} &bull; ${p.gstRate || p.taxRate || 0}% GST</span>
                    </div>
                    <span class="font-bold text-[#38BDF8] tabular-nums shrink-0 ml-2">${formatCurrency(p.unitPrice)}</span>
                </button>
            `;
        });
    }

    if (matchedActions.length > 0) {
        html += `<div class="px-3 py-1.5 font-bold text-[10px] text-[var(--text-muted)] uppercase tracking-wider mt-1">Quick Actions</div>`;
        matchedActions.forEach(qa => {
            const idx = state.paletteItems.length;
            state.paletteItems.push(qa);
            html += `
                <button type="button" class="palette-item w-full text-left p-2.5 rounded-xl border border-transparent hover:bg-white/5 flex items-center justify-between transition-colors ${idx === 0 ? 'palette-active' : ''}" onclick="executePaletteItem(${idx})">
                    <span class="font-semibold text-[var(--text-main)]">${escapeHtml(qa.label)}</span>
                    <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#0085FF]/15 text-[#38BDF8]">${qa.tag}</span>
                </button>
            `;
        });
    }

    if (state.paletteItems.length === 0) {
        html = `<div class="p-6 text-center text-[var(--text-muted)]">${MESSAGES.empty.noResults}</div>`;
    }

    container.innerHTML = html;
}

// ==========================================
// Formatting & Date Utilities (Timezone Safe)
// ==========================================
function formatCurrency(amount) {
    const num = Number(amount) || 0;
    const absStr = Math.abs(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return num < 0 ? `-₹${absStr}` : `₹${absStr}`;
}

function parseLocalDate(dateStr) {
    if (!dateStr) return null;
    const parts = String(dateStr).split('T')[0].split('-');
    if (parts.length !== 3) return new Date(dateStr);
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function todayLocalMidnight() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function isInvoiceOverdue(inv) {
    if (!inv) return false;
    const s = String(inv.status || '').toUpperCase();
    if (s === 'OVERDUE') return true;
    if (s === 'PAID' || !inv.dueDate) return false;
    const due = parseLocalDate(inv.dueDate);
    return due && due < todayLocalMidnight();
}

function daysPastDue(dateStr) {
    const due = parseLocalDate(dateStr);
    if (!due) return 0;
    const diffMs = todayLocalMidnight().getTime() - due.getTime();
    return Math.max(0, Math.floor(diffMs / 86400000));
}

function formatDate(dateStr) {
    if (!dateStr) return 'N/A';
    const d = parseLocalDate(dateStr);
    if (!d || isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatIsoDateLocal(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function escapeAttr(str) {
    return escapeHtml(str).replace(/\\/g, '\\\\');
}

function csvEscape(val) {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
}

function renderEmptyRow(colspan, message, actionText = null, actionFn = null, subtitle = 'Get started by creating a new entry or clearing filters.') {
    return `<tr><td colspan="${colspan}" class="p-6">
        <div class="empty-state-box">
            <div class="empty-state-icon">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"/></svg>
            </div>
            <p class="text-sm font-semibold text-[var(--text-main)] mb-1">${escapeHtml(message)}</p>
            <p class="text-xs text-[var(--text-muted)]">${escapeHtml(subtitle)}</p>
            ${actionText && actionFn ? `<button type="button" class="btn-primary-gradient text-xs mt-3.5 !py-1.5 !px-3.5" onclick="${actionFn}">${escapeHtml(actionText)}</button>` : ''}
        </div>
    </td></tr>`;
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `clearbill-toast toast-${type}`;

    let iconSvg = `<svg class="w-4 h-4 text-[#13DEB9] shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>`;
    if (type === 'error') {
        iconSvg = `<svg class="w-4 h-4 text-[#FA896B] shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>`;
    } else if (type === 'info') {
        iconSvg = `<svg class="w-4 h-4 text-[#38BDF8] shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`;
    }
    toast.innerHTML = `${iconSvg}<span class="flex-1">${escapeHtml(message)}</span>`;

    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        toast.style.transition = 'all 0.25s ease';
        setTimeout(() => toast.remove(), 250);
    }, 3500);
}

// ==========================================
// Dashboard View & Charts
// ==========================================
async function loadDashboard() {
    try {
        const [statsRes, chartsRes] = await Promise.all([
            fetch('/api/dashboard'),
            fetch('/api/dashboard/charts')
        ]);
        if (statsRes.ok) {
            state.dashboardStats = await statsRes.json();
            renderDashboardStats();
        }
        if (chartsRes.ok) {
            state.dashboardCharts = await chartsRes.json();
            renderRevenueChart();
            renderStatusDoughnut();
            renderSparklines();
        }
    } catch (e) {
        console.error('Failed to load dashboard:', e);
    }
}

function updateChangePill(elId, pct) {
    const el = document.getElementById(elId);
    if (!el) return;
    const num = Number(pct) || 0;
    if (num >= 0) {
        el.innerHTML = `&uarr; +${num}%`;
        el.className = 'inline-flex items-center gap-0.5 font-semibold text-[#13DEB9] bg-[#13DEB9]/12 px-2 py-0.5 rounded-full tabular-nums';
    } else {
        el.innerHTML = `&darr; ${num}%`;
        el.className = 'inline-flex items-center gap-0.5 font-semibold text-[#FA896B] bg-[#FA896B]/15 px-2 py-0.5 rounded-full tabular-nums';
    }
}

function renderDashboardStats() {
    const s = state.dashboardStats;
    if (!s) return;

    document.getElementById('stat-total-revenue').textContent = formatCurrency(s.totalRevenue);
    document.getElementById('stat-paid-amount').textContent = formatCurrency(s.paidAmount);
    document.getElementById('stat-pending-amount').textContent = formatCurrency(s.pendingAmount != null ? s.pendingAmount : s.unpaidAmount);
    document.getElementById('stat-overdue-amount').textContent = formatCurrency(s.overdueAmount != null ? s.overdueAmount : 0);

    updateChangePill('stat-revenue-change', s.revenueChangePercent);
    updateChangePill('stat-paid-change', s.paidChangePercent);

    const totalCountEl = document.getElementById('stat-total-count');
    if (totalCountEl) totalCountEl.textContent = `${s.totalInvoices} bills`;

    const paidCountEl = document.getElementById('stat-paid-count');
    if (paidCountEl) paidCountEl.textContent = `${s.paidInvoicesCount} paid`;

    const pendingCountEl = document.getElementById('stat-pending-count');
    const pendingCount = Math.max(0, (s.totalInvoices || 0) - (s.paidInvoicesCount || 0) - (s.overdueInvoicesCount || 0));
    if (pendingCountEl) pendingCountEl.textContent = `${pendingCount} bills`;

    const overdueCountEl = document.getElementById('stat-overdue-count');
    if (overdueCountEl) overdueCountEl.textContent = `${s.overdueInvoicesCount} Overdue`;

    const overdueSubEl = document.getElementById('stat-overdue-sub');
    if (overdueSubEl) {
        overdueSubEl.textContent = s.overdueInvoicesCount > 0 ? 'Needs Action' : 'All Clear';
    }

    updateNotificationBadge();

    const tbody = document.getElementById('dashboard-recent-invoices-body');
    if (tbody) {
        if (!s.recentInvoices || s.recentInvoices.length === 0) {
            tbody.innerHTML = renderEmptyRow(6, MESSAGES.empty.recentInvoices, 'Create First Invoice', 'openInvoiceEditor()');
            return;
        }
        tbody.innerHTML = s.recentInvoices.map(inv => {
            const isPaid = String(inv.status).toUpperCase() === 'PAID';
            return `
            <tr>
                <td class="font-bold font-mono text-xs text-[var(--text-main)]">${escapeHtml(inv.invoiceNumber)}</td>
                <td>
                    <div class="font-semibold text-[var(--text-main)]">${escapeHtml(inv.customerName || 'N/A')}</div>
                </td>
                <td class="text-xs text-[var(--text-muted)] tabular-nums">${formatDate(inv.issueDate)}</td>
                <td class="font-bold tabular-nums">${formatCurrency(inv.totalAmount)}</td>
                <td>${renderStatusBadge(inv.status)}</td>
                <td class="text-right whitespace-nowrap">
                    ${!isPaid ? `<button type="button" class="icon-action-btn !text-[#13DEB9]" title="Mark as Paid" onclick="quickUpdateInvoiceStatus(${inv.id}, 'PAID')">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
                    </button>` : ''}
                    <button type="button" class="icon-action-btn hover:!text-[#38BDF8]" title="Preview" onclick="openPreviewModal(${inv.id}, '${escapeAttr(inv.templateName)}')">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                    </button>
                    <button type="button" class="icon-action-btn hover:!text-[#13DEB9]" title="Download PDF" onclick="downloadPdf(${inv.id}, '${escapeAttr(inv.templateName)}')">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                    </button>
                    <button type="button" class="icon-action-btn !text-[#25D366]" title="Send on WhatsApp" onclick="sendInvoiceOnWhatsApp(${inv.id})">
                        <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.668-.699c.969.587 1.771.884 2.792.884 3.179 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.768-5.77zm4.316 8.167c-.18.508-.901.938-1.246.999-.344.062-.77.106-2.434-.582-1.665-.688-2.73-2.39-2.812-2.5-.083-.11-.667-.887-.667-1.691 0-.804.421-1.2.571-1.363.15-.163.327-.204.436-.204.108 0 .217.001.312.006.1.005.234-.038.366.279.136.327.464 1.134.505 1.216.041.082.069.178.014.288-.055.109-.083.177-.164.273-.082.095-.172.213-.245.286-.082.082-.168.172-.072.336.095.163.424.701.91 1.134.626.557 1.154.729 1.318.811.163.082.259.068.355-.041.096-.11.409-.477.518-.641.109-.163.218-.136.367-.082.15.055.955.45 1.119.532.164.082.273.123.313.191.041.069.041.402-.139.91z"/></svg>
                    </button>
                </td>
            </tr>`;
        }).join('');
    }
}

function renderStatusBadge(status) {
    const s = String(status || '').toUpperCase();
    if (s === 'PAID') return `<span class="badge-paid px-2.5 py-0.5 text-[11px] font-bold inline-flex items-center gap-1">Paid</span>`;
    if (s === 'SENT') return `<span class="badge-sent px-2.5 py-0.5 text-[11px] font-bold inline-flex items-center gap-1">Sent</span>`;
    if (s === 'OVERDUE') return `<span class="badge-overdue px-2.5 py-0.5 text-[11px] font-bold inline-flex items-center gap-1">Overdue</span>`;
    return `<span class="badge-draft px-2.5 py-0.5 text-[11px] font-bold inline-flex items-center gap-1">Draft</span>`;
}

function renderSparklines() {
    const s = state.dashboardStats;
    if (!s) return;

    createSparkline('sparkline-revenue', s.sparklineRevenue, '#38BDF8', 'rgba(56, 189, 248, 0.22)');
    createSparkline('sparkline-paid', s.sparklinePaid, '#13DEB9', 'rgba(19, 222, 185, 0.22)');
    createSparkline('sparkline-pending', s.sparklinePending, '#FFAE1F', 'rgba(255, 174, 31, 0.20)');
    createSparkline('sparkline-overdue', s.sparklineOverdue, '#FA896B', 'rgba(250, 137, 107, 0.22)');
}

function createSparkline(canvasId, dataPoints, strokeColor, fillTop) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    if (sparklineInstances[canvasId]) {
        sparklineInstances[canvasId].destroy();
    }

    const data = (dataPoints && dataPoints.length) ? dataPoints.map(Number) : [0, 0, 0, 0, 0, 0];
    const labels = data.map((_, i) => `M${i + 1}`);
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 36);
    grad.addColorStop(0, fillTop);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    sparklineInstances[canvasId] = new Chart(canvas, {
        type: 'line',
        data: {
            labels,
            datasets: [{
                data,
                borderColor: strokeColor,
                backgroundColor: grad,
                borderWidth: 2,
                pointRadius: 0,
                fill: true,
                tension: 0.38
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: {
                x: { display: false },
                y: { display: false, beginAtZero: true }
            }
        }
    });
}

function setChartPeriod(period) {
    state.chartPeriod = period;
    const mapping = {
        '6m': 'chart-toggle-6m',
        '12m': 'chart-toggle-12m',
        'year': 'chart-toggle-year'
    };
    Object.entries(mapping).forEach(([key, id]) => {
        const btn = document.getElementById(id);
        if (btn) btn.classList.toggle('active', key === period);
    });
    renderRevenueChart();
}

function getRevenueChartSeries() {
    const c = state.dashboardCharts;
    if (!c) return { labels: [], invoiced: [], paid: [] };
    if (state.chartPeriod === 'year') {
        return {
            labels: c.yearlyLabels || [],
            invoiced: c.yearlyInvoiced || [],
            paid: c.yearlyPaid || []
        };
    }
    if (state.chartPeriod === '12m' && c.monthly12Labels && c.monthly12Labels.length) {
        return {
            labels: c.monthly12Labels,
            invoiced: c.monthly12Invoiced || [],
            paid: c.monthly12Paid || []
        };
    }
    return {
        labels: c.monthlyLabels || [],
        invoiced: c.monthlyInvoiced || c.monthlyRevenue || [],
        paid: c.monthlyPaid || []
    };
}

function renderRevenueChart() {
    const canvas = document.getElementById('monthly-revenue-chart');
    if (!canvas || !state.dashboardCharts) return;

    if (revenueChartInstance) {
        revenueChartInstance.destroy();
    }

    const { labels, invoiced, paid } = getRevenueChartSeries();
    const gridColor = 'rgba(255, 255, 255, 0.06)';
    const textColor = '#8E9CB3';
    const fontFamily = "'Plus Jakarta Sans', 'Inter', sans-serif";

    const ctx = canvas.getContext('2d');
    const invoicedGradient = ctx.createLinearGradient(0, 0, 0, 280);
    invoicedGradient.addColorStop(0, 'rgba(0, 133, 255, 0.28)');
    invoicedGradient.addColorStop(1, 'rgba(0, 133, 255, 0.01)');

    revenueChartInstance = new Chart(canvas, {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Invoiced (Billed)',
                    data: invoiced.map(Number),
                    borderColor: '#0085FF',
                    backgroundColor: invoicedGradient,
                    borderWidth: 2.5,
                    fill: true,
                    tension: 0.35,
                    pointBackgroundColor: '#38BDF8',
                    pointBorderColor: '#0E1424',
                    pointBorderWidth: 1.5,
                    pointRadius: 4,
                    pointHoverRadius: 6
                },
                {
                    label: 'Paid (Settled)',
                    data: paid.map(Number),
                    borderColor: '#13DEB9',
                    backgroundColor: 'transparent',
                    borderWidth: 2.5,
                    borderDash: [5, 4],
                    tension: 0.35,
                    pointBackgroundColor: '#13DEB9',
                    pointBorderColor: '#0E1424',
                    pointBorderWidth: 1.5,
                    pointRadius: 4,
                    pointHoverRadius: 6
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    align: 'end',
                    labels: { color: textColor, usePointStyle: true, boxWidth: 8, font: { family: fontFamily, size: 12, weight: '600' } }
                },
                tooltip: {
                    backgroundColor: '#18213A',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderWidth: 1,
                    padding: 10,
                    callbacks: {
                        label: (ctx) => ` ${ctx.dataset.label}: ${formatCurrency(ctx.raw)}`
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { family: fontFamily, size: 11 } }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: gridColor },
                    ticks: {
                        color: textColor,
                        font: { family: fontFamily, size: 11 },
                        callback: (v) => `₹${Number(v).toLocaleString('en-IN')}`
                    }
                }
            }
        }
    });
}

function downloadRevenueChartCsv() {
    if (!state.dashboardCharts) return;
    const { labels, invoiced, paid } = getRevenueChartSeries();

    let csv = `Period,Invoiced (INR),Paid (INR)\n`;
    labels.forEach((lbl, idx) => {
        csv += `${csvEscape(lbl)},${invoiced[idx] || 0},${paid[idx] || 0}\n`;
    });

    triggerCsvDownload(csv, `clearbill_revenue_${state.chartPeriod}.csv`);
    showToast(MESSAGES.toasts.revenueCsvDownloaded);
}

function renderStatusDoughnut() {
    const canvas = document.getElementById('status-doughnut-chart');
    if (!canvas || !state.dashboardCharts) return;

    if (statusDoughnutInstance) {
        statusDoughnutInstance.destroy();
    }

    const c = state.dashboardCharts;
    const amounts = (c.statusAmounts || [0, 0, 0]).map(Number);
    const labels = c.statusLabels || ['Paid', 'Pending', 'Overdue'];
    const colors = ['#13DEB9', '#FFAE1F', '#FA896B'];

    const paidAmt = amounts[0] || 0;
    const pendingAmt = amounts[1] || 0;
    const overdueAmt = amounts[2] || 0;
    const totalAmt = paidAmt + pendingAmt + overdueAmt;
    const rate = totalAmt > 0 ? Math.round((paidAmt / totalAmt) * 100) : 0;

    const rateEl = document.getElementById('doughnut-collection-rate');
    if (rateEl) rateEl.textContent = `${rate}%`;

    const paidEl = document.getElementById('doughnut-paid-val');
    const pendingEl = document.getElementById('doughnut-pending-val');
    const overdueEl = document.getElementById('doughnut-overdue-val');
    if (paidEl) paidEl.textContent = formatCurrency(paidAmt);
    if (pendingEl) pendingEl.textContent = formatCurrency(pendingAmt);
    if (overdueEl) overdueEl.textContent = formatCurrency(overdueAmt);

    const hasAny = amounts.some(a => a > 0);

    statusDoughnutInstance = new Chart(canvas, {
        type: 'doughnut',
        data: {
            labels: hasAny ? labels : ['No Data'],
            datasets: [{
                data: hasAny ? amounts : [1],
                backgroundColor: hasAny ? colors : ['#283657'],
                borderWidth: 3,
                borderColor: '#18213A',
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '74%',
            plugins: {
                legend: { display: false },
                tooltip: {
                    enabled: hasAny,
                    backgroundColor: '#18213A',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderWidth: 1,
                    callbacks: {
                        label: (ctx) => ` ${ctx.label}: ${formatCurrency(ctx.raw)}`
                    }
                }
            }
        }
    });
}

// ==========================================
// Invoices List, Filters, Sorting & Quick Status
// ==========================================
async function loadInvoices(filter = state.activeFilter || 'ALL') {
    state.activeFilter = filter;
    updateInvoiceFilterPills(filter);
    try {
        const requests = [fetch(filter && filter !== 'ALL' ? `/api/invoices?status=${filter}` : '/api/invoices')];
        if (filter !== 'ALL') {
            requests.push(fetch('/api/invoices'));
        }
        const responses = await Promise.all(requests);
        if (responses[0].ok) {
            state.invoices = await responses[0].json();
            if (filter === 'ALL') {
                state.allInvoices = state.invoices;
            } else if (responses[1] && responses[1].ok) {
                state.allInvoices = await responses[1].json();
            }
            updateInvoiceFilterCounts();
            applyInvoicesTableState();
            updateNotificationBadge();
        }
    } catch (e) {
        console.error('Failed to load invoices:', e);
    }
}

function updateInvoiceFilterPills(filter) {
    document.querySelectorAll('.invoice-filter-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-filter') === filter);
    });
}

function updateInvoiceFilterCounts() {
    const source = state.allInvoices || [];
    const counts = { ALL: source.length, DRAFT: 0, SENT: 0, PAID: 0, OVERDUE: 0 };
    source.forEach(inv => {
        const s = String(inv.status || '').toUpperCase();
        if (counts[s] !== undefined) counts[s]++;
    });
    Object.entries(counts).forEach(([key, val]) => {
        const el = document.getElementById(`filter-count-${key}`);
        if (el) el.textContent = val;
    });
}

function filterInvoices(filter) {
    if (state.currentView !== 'invoices') {
        navigateTo('invoices');
    }
    loadInvoices(filter);
}

function handleInvoicesSearch() {
    applyInvoicesTableState();
}

function resetInvoiceFilters() {
    const searchEl = document.getElementById('invoices-search');
    if (searchEl) searchEl.value = '';
    const sortEl = document.getElementById('invoices-sort');
    if (sortEl) sortEl.value = 'newest';
    loadInvoices('ALL');
}

function applyInvoicesTableState() {
    const query = (document.getElementById('invoices-search')?.value || '').trim().toLowerCase();
    const sortVal = document.getElementById('invoices-sort')?.value || 'newest';

    let list = [...(state.invoices || [])];
    if (query) {
        list = list.filter(inv =>
            (inv.invoiceNumber && inv.invoiceNumber.toLowerCase().includes(query)) ||
            (inv.customerName && inv.customerName.toLowerCase().includes(query)) ||
            (inv.customerState && inv.customerState.toLowerCase().includes(query))
        );
    }

    list.sort((a, b) => {
        if (sortVal === 'oldest') {
            return (a.issueDate || '').localeCompare(b.issueDate || '') || (a.id - b.id);
        }
        if (sortVal === 'amount-desc') {
            return (Number(b.totalAmount) || 0) - (Number(a.totalAmount) || 0);
        }
        if (sortVal === 'amount-asc') {
            return (Number(a.totalAmount) || 0) - (Number(b.totalAmount) || 0);
        }
        if (sortVal === 'due-soon') {
            return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
        }
        // newest
        return (b.createdAt || b.issueDate || '').localeCompare(a.createdAt || a.issueDate || '') || (b.id - a.id);
    });

    const showingCountEl = document.getElementById('invoices-showing-count');
    const showingTotalEl = document.getElementById('invoices-showing-total');
    const resetBtn = document.getElementById('invoices-reset-filter-btn');
    const totalSum = list.reduce((acc, inv) => acc + (Number(inv.totalAmount) || 0), 0);
    if (showingCountEl) showingCountEl.textContent = list.length;
    if (showingTotalEl) showingTotalEl.textContent = formatCurrency(totalSum);
    if (resetBtn) {
        resetBtn.classList.toggle('hidden', state.activeFilter === 'ALL' && !query && sortVal === 'newest');
    }

    renderInvoicesTable(list, query || state.activeFilter !== 'ALL');
}

function renderInvoicesTable(list, isFiltered = false) {
    const tbody = document.getElementById('invoices-table-body');
    if (!tbody) return;
    if (!list || list.length === 0) {
        if (isFiltered) {
            tbody.innerHTML = renderEmptyRow(7, MESSAGES.empty.filteredInvoices, MESSAGES.buttons.clearFilters, 'resetInvoiceFilters()', 'Try adjusting your search or status filter.');
        } else {
            tbody.innerHTML = renderEmptyRow(7, MESSAGES.empty.invoices, 'Create Invoice', 'openInvoiceEditor()');
        }
        return;
    }

    tbody.innerHTML = list.map(inv => {
        const statusUpper = String(inv.status || '').toUpperCase();
        const isPaid = statusUpper === 'PAID';
        const overdueDays = statusUpper === 'OVERDUE' ? daysPastDue(inv.dueDate) : 0;

        return `
        <tr>
            <td>
                <div class="font-bold font-mono text-xs text-[var(--text-main)]">${escapeHtml(inv.invoiceNumber)}</div>
                <div class="text-[10px] text-[var(--text-muted)] uppercase">${escapeHtml(inv.templateName || 'red')}</div>
            </td>
            <td>
                <div class="font-semibold text-[var(--text-main)]">${escapeHtml(inv.customerName || 'N/A')}</div>
                <div class="text-[11px] text-[var(--text-muted)]">${escapeHtml(inv.customerState || '')} ${inv.isInterState ? '&bull; IGST' : '&bull; CGST+SGST'}</div>
            </td>
            <td class="text-xs text-[var(--text-muted)] tabular-nums">${formatDate(inv.issueDate)}</td>
            <td class="text-xs tabular-nums">
                <div class="${statusUpper === 'OVERDUE' ? 'text-rose-400 font-semibold' : 'text-[var(--text-muted)]'}">${formatDate(inv.dueDate)}</div>
                ${overdueDays > 0 ? `<div class="text-[10px] text-rose-400">${overdueDays}d overdue</div>` : ''}
            </td>
            <td>${renderStatusBadge(inv.status)}</td>
            <td class="font-bold text-[var(--text-main)] tabular-nums">${formatCurrency(inv.totalAmount)}</td>
            <td class="text-right whitespace-nowrap">
                ${!isPaid ? `<button type="button" class="icon-action-btn !text-[#13DEB9]" title="Mark as Paid" onclick="quickUpdateInvoiceStatus(${inv.id}, 'PAID')">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
                </button>` : ''}
                <button type="button" class="icon-action-btn hover:!text-[#38BDF8]" title="Preview &amp; Switch Template" onclick="openPreviewModal(${inv.id}, '${escapeAttr(inv.templateName)}')">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                </button>
                <button type="button" class="icon-action-btn hover:!text-[#38BDF8]" title="Edit Invoice" onclick="openInvoiceEditor(${inv.id})">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>
                <button type="button" class="icon-action-btn hover:!text-amber-400" title="Duplicate Invoice" onclick="openInvoiceEditor(null, { duplicateFromId: ${inv.id} })">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                </button>
                <button type="button" class="icon-action-btn hover:!text-[#13DEB9]" title="Download PDF" onclick="downloadPdf(${inv.id}, '${escapeAttr(inv.templateName)}')">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                </button>
                <button type="button" class="icon-action-btn !text-[#25D366]" title="Send on WhatsApp" onclick="sendInvoiceOnWhatsApp(${inv.id})">
                    <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.668-.699c.969.587 1.771.884 2.792.884 3.179 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.768-5.77zm4.316 8.167c-.18.508-.901.938-1.246.999-.344.062-.77.106-2.434-.582-1.665-.688-2.73-2.39-2.812-2.5-.083-.11-.667-.887-.667-1.691 0-.804.421-1.2.571-1.363.15-.163.327-.204.436-.204.108 0 .217.001.312.006.1.005.234-.038.366.279.136.327.464 1.134.505 1.216.041.082.069.178.014.288-.055.109-.083.177-.164.273-.082.095-.172.213-.245.286-.082.082-.168.172-.072.336.095.163.424.701.91 1.134.626.557 1.154.729 1.318.811.163.082.259.068.355-.041.096-.11.409-.477.518-.641.109-.163.218-.136.367-.082.15.055.955.45 1.119.532.164.082.273.123.313.191.041.069.041.402-.139.91z"/></svg>
                </button>
                <button type="button" class="icon-action-btn !text-rose-400 hover:!bg-rose-500/15" title="Delete" onclick="openDeleteModal('invoice', ${inv.id})">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                </button>
            </td>
        </tr>`;
    }).join('');
}

async function quickUpdateInvoiceStatus(invoiceId, newStatus) {
    try {
        const res = await fetch(`/api/invoices/${invoiceId}/status?status=${encodeURIComponent(newStatus)}`, {
            method: 'PATCH'
        });
        if (res.ok) {
            const updated = await res.json();
            showToast(`${updated.invoiceNumber} marked as ${MESSAGES.status[updated.status] || updated.status}`);
            await Promise.all([loadInvoices(state.activeFilter), loadDashboard()]);
            if (state.currentModalInvoiceId === invoiceId) {
                openPreviewModal(invoiceId, state.currentModalInvoiceTemplate);
            }
            if (!document.getElementById('notification-dropdown')?.classList.contains('hidden')) {
                renderNotificationsDropdown();
            }
        } else {
            showToast(await extractApiErrorMessage(res), 'error');
        }
    } catch (e) {
        console.error('Status update failed:', e);
        showToast(MESSAGES.toasts.error, 'error');
    }
}

// ==========================================
// Invoice Editor & Live Preview
// ==========================================
function markEditorDirty(isDirty = true) {
    state.editorDirty = isDirty;
    updateDirtyIndicator();
}

function updateDirtyIndicator() {
    const badge = document.getElementById('editor-dirty-badge');
    if (badge) {
        badge.classList.toggle('hidden', !state.editorDirty);
    }
}

async function autoGenerateInvoiceNumber(silent = false) {
    try {
        const res = await fetch('/api/invoices/next-number');
        if (res.ok) {
            const data = await res.json();
            const nextNum = data.invoiceNumber || data.nextInvoiceNumber;
            if (nextNum) {
                document.getElementById('input-invoice-number').value = nextNum;
                if (!silent) {
                    markEditorDirty();
                    triggerPreviewUpdate();
                }
                return;
            }
        }
    } catch (e) {
        console.warn('Could not fetch auto invoice number:', e);
    }
    document.getElementById('input-invoice-number').value = `INV-${new Date().getFullYear()}-0001`;
    if (!silent) triggerPreviewUpdate();
}

async function openInvoiceEditor(invoiceId = null, options = {}) {
    state.editingInvoiceId = invoiceId;
    state.editorDirty = false;
    updateDirtyIndicator();
    navigateTo('invoice-editor', { skipDirtyCheck: true });

    if (state.customers.length === 0) await loadCustomers();
    if (state.products.length === 0) await loadProducts();

    const titleEl = document.getElementById('invoice-editor-title');
    const container = document.getElementById('line-items-container');
    container.innerHTML = '';

    populateCustomerDropdown();
    populateQuickProductDropdown();

    const sourceId = invoiceId || options.duplicateFromId || null;

    if (sourceId) {
        if (titleEl) {
            titleEl.textContent = invoiceId ? MESSAGES.headings.editInvoice : MESSAGES.headings.duplicateInvoice;
        }
        try {
            const res = await fetch(`/api/invoices/${sourceId}`);
            if (res.ok) {
                const inv = await res.json();
                if (invoiceId) {
                    document.getElementById('input-invoice-number').value = inv.invoiceNumber || '';
                    document.getElementById('input-issue-date').value = inv.issueDate || '';
                    document.getElementById('input-due-date').value = inv.dueDate || '';
                    const safeStatus = inv.status === 'OVERDUE' ? 'SENT' : (inv.status || 'DRAFT');
                    document.getElementById('select-status').value = safeStatus;
                } else {
                    await autoGenerateInvoiceNumber(true);
                    const today = new Date();
                    const due = new Date(Date.now() + 15 * 86400000);
                    document.getElementById('input-issue-date').value = formatIsoDateLocal(today);
                    document.getElementById('input-due-date').value = formatIsoDateLocal(due);
                    document.getElementById('select-status').value = 'DRAFT';
                    showToast(MESSAGES.toasts.invoiceDuplicated, 'info');
                }

                document.getElementById('select-customer').value = inv.customerId || '';
                document.getElementById('input-discount-percent').value = inv.discountRate || 0;
                document.getElementById('input-invoice-notes').value = inv.notes || '';

                selectTemplate(inv.templateName || 'red', true);

                if (inv.items && inv.items.length) {
                    inv.items.forEach(it => addLineItemRow(it, true));
                } else {
                    addLineItemRow(null, true);
                }
            }
        } catch (e) {
            console.error('Failed to load invoice for editing:', e);
            showToast(MESSAGES.toasts.error, 'error');
        }
    } else {
        if (titleEl) titleEl.textContent = MESSAGES.headings.newInvoice;
        await autoGenerateInvoiceNumber(true);

        const today = new Date();
        const due = new Date(Date.now() + 15 * 86400000);
        document.getElementById('input-issue-date').value = formatIsoDateLocal(today);
        document.getElementById('input-due-date').value = formatIsoDateLocal(due);
        document.getElementById('select-customer').value = options.prefillCustomerId ? String(options.prefillCustomerId) : '';
        document.getElementById('select-status').value = 'DRAFT';
        document.getElementById('input-discount-percent').value = '0';
        document.getElementById('input-invoice-notes').value = state.businessSettings.notesDefault || 'Thank you for your business!';

        selectTemplate('red', true);

        if (options.prefillProductId) {
            const p = state.products.find(item => String(item.id) === String(options.prefillProductId));
            if (p) {
                addLineItemRow({
                    productId: p.id,
                    description: p.name,
                    hsnCode: p.hsnCode,
                    quantity: 1,
                    unitPrice: p.unitPrice,
                    gstRate: p.gstRate || p.taxRate || 18
                }, true);
            } else {
                addLineItemRow(null, true);
            }
        } else {
            addLineItemRow(null, true);
        }
    }

    updateGstSupplyBanner();
    validateEditorDates();
    checkOverdueBanner();
    updateLiveSummaryCard();
    fetchLivePreviewHtml();
}

function applyDueDateOffset(days) {
    const issueVal = document.getElementById('input-issue-date')?.value;
    const base = issueVal ? parseLocalDate(issueVal) : new Date();
    const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
    document.getElementById('input-due-date').value = formatIsoDateLocal(target);
    markEditorDirty();
    validateEditorDates();
    checkOverdueBanner();
    triggerPreviewUpdate();
}

function validateEditorDates() {
    const issueVal = document.getElementById('input-issue-date')?.value;
    const dueVal = document.getElementById('input-due-date')?.value;
    const warnEl = document.getElementById('date-validation-warning');
    const dueEl = document.getElementById('input-due-date');

    const isInvalid = issueVal && dueVal && parseLocalDate(dueVal) < parseLocalDate(issueVal);
    if (warnEl) warnEl.classList.toggle('hidden', !isInvalid);
    if (dueEl) dueEl.classList.toggle('input-invalid', Boolean(isInvalid));
    checkOverdueBanner();
    return !isInvalid;
}

function checkOverdueBanner() {
    const notice = document.getElementById('editor-overdue-notice');
    if (!notice) return;
    const dueVal = document.getElementById('input-due-date')?.value;
    const statusVal = document.getElementById('select-status')?.value;
    const isPastDue = dueVal && statusVal !== 'PAID' && parseLocalDate(dueVal) < todayLocalMidnight();
    notice.classList.toggle('hidden', !isPastDue);
}

function getSelectedCustomerObj() {
    const customerId = document.getElementById('select-customer')?.value;
    if (!customerId) return null;
    return state.customers.find(c => String(c.id) === String(customerId)) || null;
}

function isEditorInterState() {
    const customer = getSelectedCustomerObj();
    const bizState = (state.businessSettings?.state || '').trim().toLowerCase();
    const custState = (customer?.state || '').trim().toLowerCase();
    if (!bizState || !custState) return false;
    return bizState !== custState;
}

function updateGstSupplyBanner() {
    const banner = document.getElementById('editor-gst-banner');
    if (!banner) return;
    const customer = getSelectedCustomerObj();
    const bizState = state.businessSettings?.state || 'Home State';

    if (!customer) {
        banner.className = 'flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-xs text-[var(--text-muted)]';
        banner.innerHTML = `<svg class="w-4 h-4 text-[#38BDF8] shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg><span>${MESSAGES.helpers.gstSupplyUnknown}</span>`;
        return;
    }

    const inter = isEditorInterState();
    const custState = customer.state || 'Unspecified';
    if (inter) {
        banner.className = 'flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-purple-500/10 border border-purple-500/25 text-xs text-purple-200';
        banner.innerHTML = `<span><strong>Inter-State Supply</strong> (${escapeHtml(bizState)} &rarr; ${escapeHtml(custState)}): Full <strong>IGST</strong> applies</span><span class="font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-[10px]">IGST</span>`;
    } else {
        banner.className = 'flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200';
        banner.innerHTML = `<span><strong>Intra-State Supply</strong> (${escapeHtml(bizState)} &rarr; ${escapeHtml(custState)}): Split 50/50 <strong>CGST + SGST</strong></span><span class="font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">CGST + SGST</span>`;
    }
}

function selectTemplate(templateName, silent = false) {
    const valid = ['red', 'blue', 'green', 'orange', 'black'];
    const chosen = valid.includes(templateName) ? templateName : 'red';
    state.selectedTemplate = chosen;

    document.querySelectorAll('#template-selector-container .template-pill-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-template') === chosen);
    });

    if (!silent) {
        markEditorDirty();
        triggerPreviewUpdate();
    }
}

function addLineItemRow(item = null, silent = false) {
    const container = document.getElementById('line-items-container');
    const rowId = `item-row-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const desc = item ? item.description : '';
    const hsn = item ? (item.hsnCode || '') : '';
    const qty = item ? item.quantity : 1;
    const price = item ? item.unitPrice : 0;
    const gst = item ? (item.gstRate != null ? item.gstRate : (item.taxRate != null ? item.taxRate : 18)) : 18;
    const productId = item && item.productId ? item.productId : '';

    const tr = document.createElement('tr');
    tr.id = rowId;
    tr.className = 'item-row';
    tr.dataset.productId = productId;
    tr.innerHTML = `
        <td class="py-2 pr-2">
            <input type="text" class="form-input !py-1.5 text-xs item-desc" value="${escapeHtml(desc)}" placeholder="Item or service description" oninput="markEditorDirty(); updateLiveSummaryCard(); triggerPreviewUpdate()" required />
        </td>
        <td class="py-2 pr-2">
            <input type="text" class="form-input !py-1.5 text-xs font-mono item-hsn" value="${escapeHtml(hsn)}" placeholder="HSN/SAC" oninput="markEditorDirty(); triggerPreviewUpdate()" />
        </td>
        <td class="py-2 pr-2">
            <input type="number" min="1" step="1" class="form-input !py-1.5 text-xs tabular-nums item-qty" value="${qty}" oninput="markEditorDirty(); updateLiveSummaryCard(); triggerPreviewUpdate()" />
        </td>
        <td class="py-2 pr-2">
            <input type="number" min="0" step="0.01" class="form-input !py-1.5 text-xs tabular-nums item-price" value="${price}" oninput="markEditorDirty(); updateLiveSummaryCard(); triggerPreviewUpdate()" />
        </td>
        <td class="py-2 pr-2">
            <select class="form-input !py-1.5 text-xs item-gst" onchange="markEditorDirty(); updateLiveSummaryCard(); triggerPreviewUpdate()">
                <option value="0" ${Number(gst) === 0 ? 'selected' : ''}>0%</option>
                <option value="5" ${Number(gst) === 5 ? 'selected' : ''}>5%</option>
                <option value="12" ${Number(gst) === 12 ? 'selected' : ''}>12%</option>
                <option value="18" ${Number(gst) === 18 ? 'selected' : ''}>18%</option>
                <option value="28" ${Number(gst) === 28 ? 'selected' : ''}>28%</option>
            </select>
        </td>
        <td class="py-2 pr-2 text-right font-bold item-line-total text-[var(--text-main)] tabular-nums">&#8377;0.00</td>
        <td class="py-2 text-right whitespace-nowrap">
            <button type="button" class="icon-action-btn hover:!text-[#38BDF8]" title="Duplicate row" onclick="duplicateLineItemRow('${rowId}')">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
            </button>
            <button type="button" class="icon-action-btn hover:!text-rose-400" title="Remove row" onclick="removeLineItemRow('${rowId}')">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
        </td>
    `;
    container.appendChild(tr);
    updateLiveSummaryCard();
    if (!silent) {
        markEditorDirty();
        triggerPreviewUpdate();
        tr.querySelector('.item-desc')?.focus();
    }
}

function duplicateLineItemRow(rowId) {
    const row = document.getElementById(rowId);
    if (!row) return;
    addLineItemRow({
        productId: row.dataset.productId || null,
        description: row.querySelector('.item-desc').value,
        hsnCode: row.querySelector('.item-hsn').value,
        quantity: parseInt(row.querySelector('.item-qty').value, 10) || 1,
        unitPrice: parseFloat(row.querySelector('.item-price').value) || 0,
        gstRate: parseFloat(row.querySelector('.item-gst').value) || 0
    });
}

function removeLineItemRow(rowId) {
    const row = document.getElementById(rowId);
    if (row) row.remove();
    const rows = document.querySelectorAll('#line-items-container .item-row');
    if (rows.length === 0) {
        addLineItemRow(null, true);
    }
    markEditorDirty();
    updateLiveSummaryCard();
    triggerPreviewUpdate();
}

function addPickedProduct() {
    const select = document.getElementById('quick-product-select');
    const val = select.value;
    if (!val) return;
    const p = state.products.find(item => String(item.id) === String(val));
    if (p) {
        // Reuse first row if completely blank
        const rows = document.querySelectorAll('#line-items-container .item-row');
        if (rows.length === 1) {
            const firstDesc = rows[0].querySelector('.item-desc').value.trim();
            const firstPrice = parseFloat(rows[0].querySelector('.item-price').value) || 0;
            if (!firstDesc && firstPrice === 0) {
                rows[0].remove();
            }
        }
        addLineItemRow({
            productId: p.id,
            description: p.name,
            hsnCode: p.hsnCode,
            quantity: 1,
            unitPrice: p.unitPrice,
            gstRate: p.gstRate || p.taxRate || 18
        });
        select.value = '';
    }
}

function onCustomerSelect() {
    markEditorDirty();
    updateGstSupplyBanner();
    updateLiveSummaryCard();
    triggerPreviewUpdate();
}

function roundMoney(val) {
    return Math.round((val + Number.EPSILON) * 100) / 100;
}

function updateLiveSummaryCard() {
    const interState = isEditorInterState();
    let subtotal = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;

    document.querySelectorAll('#line-items-container .item-row').forEach(row => {
        const qty = Math.max(1, parseInt(row.querySelector('.item-qty').value, 10) || 1);
        const price = Math.max(0, parseFloat(row.querySelector('.item-price').value) || 0);
        const gstRate = Math.max(0, parseFloat(row.querySelector('.item-gst').value) || 0);

        const lineTotal = roundMoney(qty * price);
        const totalSpan = row.querySelector('.item-line-total');
        if (totalSpan) totalSpan.textContent = formatCurrency(lineTotal);

        const itemTax = roundMoney((lineTotal * gstRate) / 100);
        if (interState) {
            totalIgst = roundMoney(totalIgst + itemTax);
        } else {
            const cgst = roundMoney(itemTax / 2);
            const sgst = roundMoney(itemTax - cgst);
            totalCgst = roundMoney(totalCgst + cgst);
            totalSgst = roundMoney(totalSgst + sgst);
        }
        subtotal = roundMoney(subtotal + lineTotal);
    });

    const discountPct = Math.min(100, Math.max(0, parseFloat(document.getElementById('input-discount-percent')?.value) || 0));
    const discountAmount = roundMoney((subtotal * discountPct) / 100);
    const totalTax = roundMoney(totalCgst + totalSgst + totalIgst);
    const grandTotal = roundMoney(subtotal - discountAmount + totalTax);

    document.getElementById('summary-subtotal').textContent = formatCurrency(subtotal);
    const discRow = document.getElementById('summary-discount-row');
    if (discRow) {
        discRow.classList.toggle('hidden', discountAmount <= 0);
        document.getElementById('summary-discount-label').textContent = `Discount (${discountPct}%)`;
        document.getElementById('summary-discount-val').textContent = `-${formatCurrency(discountAmount)}`;
    }

    document.getElementById('summary-cgst-row').classList.toggle('hidden', interState);
    document.getElementById('summary-sgst-row').classList.toggle('hidden', interState);
    document.getElementById('summary-igst-row').classList.toggle('hidden', !interState);

    document.getElementById('summary-cgst-val').textContent = formatCurrency(totalCgst);
    document.getElementById('summary-sgst-val').textContent = formatCurrency(totalSgst);
    document.getElementById('summary-igst-val').textContent = formatCurrency(totalIgst);
    document.getElementById('summary-grand-total').textContent = formatCurrency(grandTotal);
}

// Live HTML Preview Debounce + AbortController + Smooth Scroll Preservation
function triggerPreviewUpdate() {
    clearTimeout(state.previewTimeout);
    state.previewTimeout = setTimeout(fetchLivePreviewHtml, 200);
}

function setPreviewZoom(mode) {
    state.previewZoom = mode;
    const fitBtn = document.getElementById('preview-zoom-fit');
    const fullBtn = document.getElementById('preview-zoom-full');
    if (fitBtn && fullBtn) {
        if (mode === 'fit') {
            fitBtn.className = 'px-2 py-0.5 rounded bg-white text-slate-800 shadow-sm';
            fullBtn.className = 'px-2 py-0.5 rounded text-slate-600';
        } else {
            fullBtn.className = 'px-2 py-0.5 rounded bg-white text-slate-800 shadow-sm';
            fitBtn.className = 'px-2 py-0.5 rounded text-slate-600';
        }
    }
    applyPreviewFrameScale();
}

function applyPreviewFrameScale() {
    const viewport = document.getElementById('live-preview-viewport');
    const frame = document.getElementById('live-preview-frame');
    if (!viewport || !frame) return;

    if (state.previewZoom === 'full') {
        frame.className = 'preview-frame-full';
        frame.style.transform = 'none';
        frame.style.height = '100%';
    } else {
        frame.className = 'preview-frame-fit';
        const availWidth = Math.max(300, viewport.clientWidth - 4);
        const scale = Math.min(1, availWidth / 794);
        frame.style.transform = `scale(${scale})`;
        frame.style.height = `${Math.round(1123 * scale)}px`;
    }
}

async function fetchLivePreviewHtml() {
    const frame = document.getElementById('live-preview-frame');
    const syncEl = document.getElementById('preview-sync-indicator');
    if (!frame) return;

    if (state.previewAbortController) {
        state.previewAbortController.abort();
    }
    state.previewAbortController = new AbortController();
    if (syncEl) syncEl.classList.replace('hidden', 'inline-flex');

    const payload = buildInvoicePayload();

    try {
        const res = await fetch(`/api/invoices/preview?template=${state.selectedTemplate}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: state.previewAbortController.signal
        });
        if (res.ok) {
            const html = await res.text();
            let prevScrollY = 0;
            try {
                prevScrollY = frame.contentWindow?.scrollY || 0;
            } catch (e) {}

            frame.onload = () => {
                try {
                    if (prevScrollY > 0) frame.contentWindow.scrollTo(0, prevScrollY);
                } catch (e) {}
                applyPreviewFrameScale();
            };
            frame.srcdoc = html;
        }
    } catch (e) {
        if (e.name !== 'AbortError') {
            console.warn('Live preview fetch failed:', e);
        }
    } finally {
        if (syncEl) syncEl.classList.replace('inline-flex', 'hidden');
    }
}

function buildInvoicePayload() {
    const items = [];
    document.querySelectorAll('#line-items-container .item-row').forEach(row => {
        const desc = row.querySelector('.item-desc').value.trim();
        const hsn = row.querySelector('.item-hsn').value.trim();
        const qty = Math.max(1, parseInt(row.querySelector('.item-qty').value, 10) || 1);
        const price = Math.max(0, parseFloat(row.querySelector('.item-price').value) || 0);
        const gst = Math.max(0, parseFloat(row.querySelector('.item-gst').value) || 0);
        const prodId = row.dataset.productId ? Number(row.dataset.productId) : null;

        if (desc) {
            items.push({
                productId: prodId,
                description: desc,
                hsnCode: hsn,
                quantity: qty,
                unitPrice: price,
                gstRate: gst,
                taxRate: gst
            });
        }
    });

    const rawNumber = (document.getElementById('input-invoice-number')?.value || '').trim();
    const invoiceNumber = (rawNumber && rawNumber.toLowerCase() !== 'undefined') ? rawNumber : null;
    const discountRate = parseFloat(document.getElementById('input-discount-percent')?.value) || 0;

    return {
        invoiceNumber,
        customerId: document.getElementById('select-customer').value || null,
        issueDate: document.getElementById('input-issue-date').value || null,
        dueDate: document.getElementById('input-due-date').value || null,
        status: document.getElementById('select-status').value || 'DRAFT',
        template: state.selectedTemplate,
        templateName: state.selectedTemplate,
        discountPercent: discountRate,
        discountRate: discountRate,
        notes: document.getElementById('input-invoice-notes').value.trim(),
        items
    };
}

async function submitInvoiceForm(downloadAfterSave = false) {
    const payload = buildInvoicePayload();
    if (!payload.customerId) {
        showToast(MESSAGES.toasts.selectCustomer, 'error');
        document.getElementById('select-customer')?.focus();
        return;
    }
    if (!validateEditorDates()) {
        showToast(MESSAGES.toasts.invalidDueDate, 'error');
        return;
    }
    if (payload.discountRate < 0 || payload.discountRate > 100) {
        showToast(MESSAGES.toasts.invalidDiscount, 'error');
        return;
    }
    if (!payload.items || payload.items.length === 0) {
        showToast(MESSAGES.toasts.itemRequired, 'error');
        return;
    }

    const activeBtnId = downloadAfterSave ? 'save-download-btn' : 'save-invoice-btn';
    setButtonLoading(activeBtnId, true, 'Saving...');

    try {
        const isEdit = !!state.editingInvoiceId;
        const url = isEdit ? `/api/invoices/${state.editingInvoiceId}` : '/api/invoices';
        const method = isEdit ? 'PUT' : 'POST';

        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (res.ok) {
            const saved = await res.json();
            state.editorDirty = false;
            updateDirtyIndicator();
            showToast(isEdit ? MESSAGES.toasts.invoiceUpdated : MESSAGES.toasts.invoiceCreated);
            await Promise.all([loadInvoices(state.activeFilter), loadDashboard()]);
            if (downloadAfterSave && saved && saved.id) {
                downloadPdf(saved.id, saved.templateName || state.selectedTemplate);
            }
            navigateTo('invoices', { skipDirtyCheck: true });
        } else {
            showToast(await extractApiErrorMessage(res), 'error');
        }
    } catch (e) {
        console.error('Invoice save failed:', e);
        showToast(MESSAGES.toasts.error, 'error');
    } finally {
        setButtonLoading(activeBtnId, false);
    }
}

// ==========================================
// Preview Modal, Print, PDF & WhatsApp
// ==========================================
async function openPreviewModal(invoiceId, templateName) {
    state.currentModalInvoiceId = invoiceId;
    state.currentModalInvoiceTemplate = templateName || 'red';

    const modal = document.getElementById('invoice-preview-modal');
    const frame = document.getElementById('modal-preview-frame');
    const titleEl = document.getElementById('modal-invoice-title');
    const statusEl = document.getElementById('modal-invoice-status-badge');
    const markPaidBtn = document.getElementById('modal-mark-paid-btn');

    try {
        const res = await fetch(`/api/invoices/${invoiceId}`);
        if (res.ok) {
            const inv = await res.json();
            state.currentModalInvoiceTemplate = templateName || inv.templateName || 'red';
            if (titleEl) titleEl.textContent = `Invoice ${inv.invoiceNumber} • ${inv.customerName || ''}`;
            if (statusEl) statusEl.innerHTML = renderStatusBadge(inv.status);
            if (markPaidBtn) {
                markPaidBtn.classList.toggle('hidden', String(inv.status).toUpperCase() === 'PAID');
            }
            updateModalTemplateButtons(state.currentModalInvoiceTemplate);
            frame.src = `/api/invoices/${invoiceId}/preview?template=${state.currentModalInvoiceTemplate}`;
            modal.classList.remove('hidden');
        }
    } catch (e) {
        console.error('Failed to open preview:', e);
        showToast(MESSAGES.toasts.error, 'error');
    }
}

function updateModalTemplateButtons(tpl) {
    document.querySelectorAll('#modal-template-switcher .modal-tpl-btn').forEach(btn => {
        const isActive = btn.getAttribute('data-tpl') === tpl;
        btn.className = isActive
            ? 'modal-tpl-btn px-2 py-0.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 bg-white text-slate-900 shadow-sm'
            : 'modal-tpl-btn px-2 py-0.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 text-slate-600 hover:text-slate-900';
    });
}

function switchPreviewModalTemplate(tpl) {
    if (!state.currentModalInvoiceId) return;
    state.currentModalInvoiceTemplate = tpl;
    updateModalTemplateButtons(tpl);
    const frame = document.getElementById('modal-preview-frame');
    if (frame) {
        frame.src = `/api/invoices/${state.currentModalInvoiceId}/preview?template=${tpl}`;
    }
}

function markCurrentModalInvoicePaid() {
    if (state.currentModalInvoiceId) {
        quickUpdateInvoiceStatus(state.currentModalInvoiceId, 'PAID');
    }
}

function editCurrentModalInvoice() {
    if (!state.currentModalInvoiceId) return;
    const id = state.currentModalInvoiceId;
    closePreviewModal();
    openInvoiceEditor(id);
}

function closePreviewModal() {
    const modal = document.getElementById('invoice-preview-modal');
    if (modal) modal.classList.add('hidden');
}

function printIframe(frameId) {
    const frame = document.getElementById(frameId);
    if (!frame || !frame.contentWindow) return;
    frame.contentWindow.focus();
    frame.contentWindow.print();
}

function downloadCurrentModalPdf() {
    if (state.currentModalInvoiceId) {
        downloadPdf(state.currentModalInvoiceId, state.currentModalInvoiceTemplate);
    }
}

function downloadPdf(invoiceId, templateName) {
    const t = templateName || 'red';
    const a = document.createElement('a');
    a.href = `/api/invoices/${invoiceId}/pdf?template=${encodeURIComponent(t)}`;
    a.download = `invoice-${invoiceId}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
}

function sendCurrentInvoiceOnWhatsApp() {
    if (state.currentModalInvoiceId) {
        sendInvoiceOnWhatsApp(state.currentModalInvoiceId);
    }
}

async function sendInvoiceOnWhatsApp(invoiceId) {
    try {
        const res = await fetch(`/api/invoices/${invoiceId}`);
        if (!res.ok) return;
        const inv = await res.json();

        let phone = (inv.customerPhone || '').replace(/\D/g, '');
        if (!phone) {
            showToast(MESSAGES.toasts.missingPhone, 'error');
            return;
        }

        if (phone.length === 10) {
            phone = '91' + phone;
        }

        const company = state.businessSettings.companyName || 'ClearBill';
        const msg = `Hello ${inv.customerName || 'Customer'},\n\nYour invoice *${inv.invoiceNumber}* for *${inv.formattedTotal || '₹' + inv.totalAmount}* has been generated.\nDue Date: *${formatDate(inv.dueDate)}*.\n\nPlease settle the payment before the due date.\nThank you,\n*${company}*`;

        const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
        window.open(waUrl, '_blank', 'noopener');
    } catch (e) {
        console.error('WhatsApp error:', e);
        showToast(MESSAGES.toasts.error, 'error');
    }
}

// ==========================================
// Customer Management
// ==========================================
async function loadCustomers() {
    try {
        const res = await fetch('/api/customers');
        if (res.ok) {
            state.customers = await res.json();
            updateCustomersKpis();
            renderCustomersTable(state.customers);
            populateCustomerDropdown();
        }
    } catch (e) {
        console.error('Failed to load customers:', e);
    }
}

function updateCustomersKpis() {
    const total = state.customers.length;
    const gstCount = state.customers.filter(c => c.gstin && c.gstin.trim().length > 0).length;
    const statesCount = new Set(state.customers.map(c => (c.state || '').trim().toLowerCase()).filter(Boolean)).size;

    const totalEl = document.getElementById('customers-kpi-total');
    const gstEl = document.getElementById('customers-kpi-gst');
    const statesEl = document.getElementById('customers-kpi-states');
    if (totalEl) totalEl.textContent = total;
    if (gstEl) gstEl.textContent = gstCount;
    if (statesEl) statesEl.textContent = statesCount;
}

function populateCustomerDropdown(selectedId = null) {
    const select = document.getElementById('select-customer');
    if (!select) return;
    const prev = selectedId != null ? String(selectedId) : select.value;
    select.innerHTML = '<option value="">-- Choose Customer --</option>' +
        state.customers.map(c => `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(c.state || 'India')})</option>`).join('');
    if (prev) select.value = prev;
}

function renderCustomersTable(list, isFiltered = false) {
    const tbody = document.getElementById('customers-table-body');
    if (!tbody) return;
    if (!list || list.length === 0) {
        tbody.innerHTML = renderEmptyRow(
            5,
            isFiltered ? MESSAGES.empty.filteredCustomers : MESSAGES.empty.customers,
            isFiltered ? null : 'Add Customer',
            isFiltered ? null : 'openCustomerModal()'
        );
        return;
    }
    tbody.innerHTML = list.map(c => `
        <tr>
            <td>
                <div class="font-bold text-[var(--text-main)]">${escapeHtml(c.name)}</div>
                <div class="text-[11px] text-[var(--text-muted)] truncate max-w-[220px]">${escapeHtml(c.address || '')}</div>
            </td>
            <td>
                <div class="text-xs font-medium">${escapeHtml(c.phone || 'N/A')}</div>
                <div class="text-[11px] text-[var(--text-muted)]">${escapeHtml(c.email || '')}</div>
            </td>
            <td class="text-xs">${escapeHtml(c.city || '')}${c.city && c.state ? ', ' : ''}<strong class="text-[var(--text-main)]">${escapeHtml(c.state || '')}</strong></td>
            <td>
                ${c.gstin
                    ? `<span class="font-mono text-xs px-2 py-0.5 rounded-md bg-[#0085FF]/10 text-[#38BDF8] border border-[#0085FF]/20">${escapeHtml(c.gstin)}</span>`
                    : `<span class="text-xs text-[var(--text-muted)]">Unregistered</span>`
                }
            </td>
            <td class="text-right whitespace-nowrap">
                <button type="button" class="btn-outline-theme text-[11px] !py-1 !px-2.5 mr-1" title="Create invoice for customer" onclick="openInvoiceEditor(null, { prefillCustomerId: ${c.id} })">+ Bill</button>
                <button type="button" class="icon-action-btn hover:!text-[#38BDF8]" title="Edit" onclick="openCustomerModal(${c.id})">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>
                <button type="button" class="icon-action-btn !text-rose-400 hover:!bg-rose-500/15" title="Delete" onclick="openDeleteModal('customer', ${c.id})">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                </button>
            </td>
        </tr>
    `).join('');
}

function handleCustomerSearch(q) {
    const clean = (q || '').trim().toLowerCase();
    if (!clean) {
        renderCustomersTable(state.customers, false);
        return;
    }
    const filtered = state.customers.filter(c =>
        (c.name && c.name.toLowerCase().includes(clean)) ||
        (c.phone && c.phone.toLowerCase().includes(clean)) ||
        (c.email && c.email.toLowerCase().includes(clean)) ||
        (c.city && c.city.toLowerCase().includes(clean)) ||
        (c.state && c.state.toLowerCase().includes(clean)) ||
        (c.gstin && c.gstin.toLowerCase().includes(clean))
    );
    renderCustomersTable(filtered, true);
}

function validateCustomerGstinInput(val) {
    const clean = (val || '').trim().toUpperCase();
    const hint = document.getElementById('customer-gstin-hint');
    const input = document.getElementById('customer-gstin');
    if (!hint || !input) return true;

    if (!clean) {
        hint.textContent = '';
        hint.className = 'text-[11px] text-[var(--text-muted)] mt-1';
        input.classList.remove('input-invalid');
        return true;
    }
    if (GSTIN_REGEX.test(clean)) {
        const prefix = clean.substring(0, 2);
        const st = INDIAN_STATES.find(s => s.code === prefix);
        if (st) {
            const stateSel = document.getElementById('customer-state');
            if (stateSel && !stateSel.value) {
                populateStateSelect('customer-state', st.name);
            }
        }
        hint.textContent = st ? `Valid GSTIN • State Code ${prefix} (${st.name})` : 'Valid 15-character GSTIN format';
        hint.className = 'text-[11px] text-[#13DEB9] mt-1';
        input.classList.remove('input-invalid');
        return true;
    }
    hint.textContent = 'Format: 2-digit state code + 10-char PAN + 1 + Z + check digit (15 chars)';
    hint.className = 'text-[11px] text-[#FA896B] mt-1';
    input.classList.toggle('input-invalid', clean.length === 15);
    return false;
}

function openCustomerModal(id = null, fromInvoiceEditor = false) {
    state.quickCustomerCallback = fromInvoiceEditor;
    const modal = document.getElementById('customer-modal');
    const form = document.getElementById('customer-form');
    const title = document.getElementById('customer-modal-title');
    form.reset();
    document.getElementById('customer-id').value = id || '';
    if (title) title.textContent = id ? 'Edit Customer' : 'Add New Customer';
    populateStateSelect('customer-state', state.businessSettings?.state || 'Karnataka');
    validateCustomerGstinInput('');

    if (id) {
        const c = state.customers.find(item => item.id === id);
        if (c) {
            document.getElementById('customer-name').value = c.name || '';
            document.getElementById('customer-phone').value = c.phone || '';
            document.getElementById('customer-email').value = c.email || '';
            document.getElementById('customer-address').value = c.address || '';
            document.getElementById('customer-city').value = c.city || '';
            populateStateSelect('customer-state', c.state || '');
            document.getElementById('customer-postal-code').value = c.postalCode || '';
            document.getElementById('customer-gstin').value = c.gstin || '';
            validateCustomerGstinInput(c.gstin || '');
        }
    }
    modal.classList.remove('hidden');
    setTimeout(() => document.getElementById('customer-name')?.focus(), 20);
}

function closeCustomerModal() {
    const modal = document.getElementById('customer-modal');
    if (modal) modal.classList.add('hidden');
    state.quickCustomerCallback = false;
}

async function handleCustomerSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('customer-id').value;
    const gstinVal = document.getElementById('customer-gstin').value.trim().toUpperCase();
    if (gstinVal && !GSTIN_REGEX.test(gstinVal)) {
        showToast(MESSAGES.toasts.invalidGstin, 'error');
        return;
    }

    const payload = {
        name: document.getElementById('customer-name').value.trim(),
        phone: document.getElementById('customer-phone').value.trim(),
        email: document.getElementById('customer-email').value.trim(),
        address: document.getElementById('customer-address').value.trim(),
        city: document.getElementById('customer-city').value.trim(),
        state: document.getElementById('customer-state').value.trim(),
        postalCode: document.getElementById('customer-postal-code').value.trim(),
        gstin: gstinVal,
        country: 'India'
    };

    setButtonLoading('customer-submit-btn', true, 'Saving...');
    try {
        const url = id ? `/api/customers/${id}` : '/api/customers';
        const method = id ? 'PUT' : 'POST';
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (res.ok) {
            const saved = await res.json();
            const shouldSelectInEditor = state.quickCustomerCallback;
            showToast(MESSAGES.toasts.customerSaved);
            closeCustomerModal();
            await loadCustomers();
            if (shouldSelectInEditor && saved && saved.id) {
                populateCustomerDropdown(saved.id);
                onCustomerSelect();
            }
        } else {
            showToast(await extractApiErrorMessage(res), 'error');
        }
    } catch (e) {
        showToast(MESSAGES.toasts.error, 'error');
    } finally {
        setButtonLoading('customer-submit-btn', false);
    }
}

// ==========================================
// Product Management
// ==========================================
async function loadProducts() {
    try {
        const res = await fetch('/api/products');
        if (res.ok) {
            state.products = await res.json();
            updateProductsKpis();
            applyProductFilters();
            populateQuickProductDropdown();
        }
    } catch (e) {
        console.error('Failed to load products:', e);
    }
}

function updateProductsKpis() {
    const total = state.products.length;
    const avg = total > 0
        ? state.products.reduce((acc, p) => acc + (Number(p.unitPrice) || 0), 0) / total
        : 0;
    const slabs = new Set(state.products.map(p => Number(p.gstRate != null ? p.gstRate : p.taxRate) || 0)).size;

    const totalEl = document.getElementById('products-kpi-total');
    const avgEl = document.getElementById('products-kpi-avg');
    const slabsEl = document.getElementById('products-kpi-slabs');
    if (totalEl) totalEl.textContent = total;
    if (avgEl) avgEl.textContent = formatCurrency(avg);
    if (slabsEl) slabsEl.textContent = slabs;
}

function populateQuickProductDropdown() {
    const select = document.getElementById('quick-product-select');
    if (!select) return;
    select.innerHTML = '<option value="">-- Select from Catalog --</option>' +
        state.products.map(p => {
            const rate = p.gstRate != null ? p.gstRate : (p.taxRate || 0);
            return `<option value="${p.id}">${escapeHtml(p.name)} • ${formatCurrency(p.unitPrice)} (${rate}% GST)</option>`;
        }).join('');
}

function filterProductsByGst(gstVal) {
    state.productGstFilter = gstVal;
    document.querySelectorAll('.product-gst-filter-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-gst') === gstVal);
    });
    applyProductFilters();
}

function handleProductSearch() {
    applyProductFilters();
}

function applyProductFilters() {
    const clean = (document.getElementById('product-search-input')?.value || '').trim().toLowerCase();
    const gst = state.productGstFilter || 'ALL';
    const filtered = state.products.filter(p => {
        const rate = String(Number(p.gstRate != null ? p.gstRate : p.taxRate) || 0);
        const matchesGst = gst === 'ALL' || rate === gst;
        const matchesQuery = !clean ||
            (p.name && p.name.toLowerCase().includes(clean)) ||
            (p.description && p.description.toLowerCase().includes(clean)) ||
            (p.hsnCode && p.hsnCode.toLowerCase().includes(clean));
        return matchesGst && matchesQuery;
    });
    renderProductsTable(filtered, Boolean(clean || gst !== 'ALL'));
}

function renderProductsTable(list, isFiltered = false) {
    const tbody = document.getElementById('products-table-body');
    if (!tbody) return;
    if (!list || list.length === 0) {
        tbody.innerHTML = renderEmptyRow(
            5,
            isFiltered ? MESSAGES.empty.filteredProducts : MESSAGES.empty.products,
            isFiltered ? null : 'Add Product',
            isFiltered ? null : 'openProductModal()'
        );
        return;
    }
    tbody.innerHTML = list.map(p => {
        const rate = Number(p.gstRate != null ? p.gstRate : p.taxRate) || 0;
        return `
        <tr>
            <td>
                <div class="font-bold text-[var(--text-main)]">${escapeHtml(p.name)}</div>
                <div class="text-[11px] text-[var(--text-muted)] max-w-md truncate">${escapeHtml(p.description || '')}</div>
            </td>
            <td><span class="font-mono text-xs px-2 py-0.5 rounded bg-[var(--table-header)] border border-[var(--card-border)]">${escapeHtml(p.hsnCode || '-')}</span></td>
            <td class="font-bold tabular-nums">${formatCurrency(p.unitPrice)}</td>
            <td><span class="px-2.5 py-0.5 rounded-full bg-[#0085FF]/12 text-[#38BDF8] border border-[#0085FF]/25 text-xs font-semibold tabular-nums">${rate}% GST</span></td>
            <td class="text-right whitespace-nowrap">
                <button type="button" class="btn-outline-theme text-[11px] !py-1 !px-2.5 mr-1" title="Create invoice with this product" onclick="openInvoiceEditor(null, { prefillProductId: ${p.id} })">+ Bill</button>
                <button type="button" class="icon-action-btn hover:!text-[#38BDF8]" title="Edit" onclick="openProductModal(${p.id})">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>
                <button type="button" class="icon-action-btn !text-rose-400 hover:!bg-rose-500/15" title="Delete" onclick="openDeleteModal('product', ${p.id})">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                </button>
            </td>
        </tr>`;
    }).join('');
}

function openProductModal(id = null) {
    const modal = document.getElementById('product-modal');
    const form = document.getElementById('product-form');
    const title = document.getElementById('product-modal-title');
    form.reset();
    document.getElementById('product-id').value = id || '';
    if (title) title.textContent = id ? 'Edit Product / Service' : 'Add Product / Service';

    if (id) {
        const p = state.products.find(item => item.id === id);
        if (p) {
            document.getElementById('product-name').value = p.name || '';
            document.getElementById('product-description').value = p.description || '';
            document.getElementById('product-hsn').value = p.hsnCode || '';
            document.getElementById('product-price').value = p.unitPrice || 0;
            const rate = Number(p.gstRate != null ? p.gstRate : p.taxRate);
            document.getElementById('product-tax-rate').value = String(isNaN(rate) ? 18 : rate);
        }
    }
    modal.classList.remove('hidden');
    setTimeout(() => document.getElementById('product-name')?.focus(), 20);
}

function closeProductModal() {
    const modal = document.getElementById('product-modal');
    if (modal) modal.classList.add('hidden');
}

async function handleProductSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('product-id').value;
    const rate = parseFloat(document.getElementById('product-tax-rate').value) || 0;
    const payload = {
        name: document.getElementById('product-name').value.trim(),
        description: document.getElementById('product-description').value.trim(),
        hsnCode: document.getElementById('product-hsn').value.trim(),
        unitPrice: parseFloat(document.getElementById('product-price').value) || 0,
        taxRate: rate,
        gstRate: rate
    };

    setButtonLoading('product-submit-btn', true, 'Saving...');
    try {
        const url = id ? `/api/products/${id}` : '/api/products';
        const method = id ? 'PUT' : 'POST';
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (res.ok) {
            showToast(MESSAGES.toasts.productSaved);
            closeProductModal();
            await loadProducts();
        } else {
            showToast(await extractApiErrorMessage(res), 'error');
        }
    } catch (e) {
        showToast(MESSAGES.toasts.error, 'error');
    } finally {
        setButtonLoading('product-submit-btn', false);
    }
}

// ==========================================
// Reports & Tax View
// ==========================================
async function loadReports() {
    try {
        const res = await fetch('/api/invoices');
        if (!res.ok) return;
        state.allInvoices = await res.json();
        renderReportsView();
    } catch (e) {
        console.error('Reports load error:', e);
    }
}

function renderReportsView() {
    const period = document.getElementById('report-period-filter')?.value || 'ALL';
    const statusFilter = document.getElementById('report-status-filter')?.value || 'ALL';

    const now = new Date();
    const filtered = (state.allInvoices || []).filter(inv => {
        const st = String(inv.status || '').toUpperCase();
        if (statusFilter === 'PAID' && st !== 'PAID') return false;
        if (statusFilter === 'UNPAID' && st === 'PAID') return false;

        if (period !== 'ALL' && inv.issueDate) {
            const d = parseLocalDate(inv.issueDate);
            if (!d) return true;
            if (period === 'THIS_MONTH') {
                return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
            }
            if (period === 'LAST_3M') {
                const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 1);
                return d >= threeMonthsAgo;
            }
            if (period === 'THIS_YEAR') {
                return d.getFullYear() === now.getFullYear();
            }
        }
        return true;
    });

    state.filteredReportInvoices = filtered;

    let totalInvoiced = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    const customerMap = {};
    const slabMap = {};

    filtered.forEach(inv => {
        const amt = Number(inv.totalAmount) || 0;
        totalInvoiced += amt;
        totalCgst += Number(inv.cgstAmount) || 0;
        totalSgst += Number(inv.sgstAmount) || 0;
        totalIgst += Number(inv.igstAmount) || 0;

        const cName = inv.customerName || 'Unknown Customer';
        if (!customerMap[cName]) {
            customerMap[cName] = {
                name: cName,
                state: inv.customerState || 'N/A',
                gstin: inv.customerGstin || 'Unregistered',
                count: 0,
                total: 0,
                paid: 0
            };
        }
        customerMap[cName].count += 1;
        customerMap[cName].total += amt;
        if (String(inv.status).toUpperCase() === 'PAID') {
            customerMap[cName].paid += amt;
        }

        // Group tax summary slabs
        (inv.taxSummary || []).forEach(ts => {
            const rateKey = Number(ts.gstRate || 0);
            if (!slabMap[rateKey]) {
                slabMap[rateKey] = { rate: rateKey, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
            }
            slabMap[rateKey].taxable += Number(ts.taxableAmount) || 0;
            slabMap[rateKey].cgst += Number(ts.cgstAmount) || 0;
            slabMap[rateKey].sgst += Number(ts.sgstAmount) || 0;
            slabMap[rateKey].igst += Number(ts.igstAmount) || 0;
            slabMap[rateKey].total += Number(ts.totalTax) || 0;
        });
    });

    document.getElementById('report-total-invoiced').textContent = formatCurrency(totalInvoiced);
    document.getElementById('report-cgst').textContent = formatCurrency(totalCgst);
    document.getElementById('report-sgst').textContent = formatCurrency(totalSgst);
    document.getElementById('report-igst').textContent = formatCurrency(totalIgst);

    renderReportTaxSplitChart(totalCgst, totalSgst, totalIgst);

    // GST Slab Table
    const slabBody = document.getElementById('reports-gst-slab-body');
    if (slabBody) {
        const slabs = Object.values(slabMap).sort((a, b) => a.rate - b.rate);
        if (!slabs.length) {
            slabBody.innerHTML = renderEmptyRow(6, MESSAGES.empty.reports);
        } else {
            slabBody.innerHTML = slabs.map(s => `
                <tr>
                    <td><span class="px-2 py-0.5 rounded-full bg-[#0085FF]/15 text-[#38BDF8] text-xs font-bold tabular-nums">${s.rate}% GST</span></td>
                    <td class="text-right tabular-nums">${formatCurrency(s.taxable)}</td>
                    <td class="text-right tabular-nums">${formatCurrency(s.cgst)}</td>
                    <td class="text-right tabular-nums">${formatCurrency(s.sgst)}</td>
                    <td class="text-right tabular-nums">${formatCurrency(s.igst)}</td>
                    <td class="text-right font-bold text-[#13DEB9] tabular-nums">${formatCurrency(s.total)}</td>
                </tr>
            `).join('');
        }
    }

    // Customer Sales Breakdown
    const tbody = document.getElementById('reports-customer-table-body');
    if (tbody) {
        const custs = Object.values(customerMap).sort((a, b) => b.total - a.total);
        if (!custs.length) {
            tbody.innerHTML = renderEmptyRow(7, MESSAGES.empty.reports);
            return;
        }
        tbody.innerHTML = custs.map(c => {
            const outstanding = Math.max(0, c.total - c.paid);
            return `
            <tr>
                <td class="font-bold text-[var(--text-main)]">${escapeHtml(c.name)}</td>
                <td class="text-xs">${escapeHtml(c.state)}</td>
                <td><span class="font-mono text-xs">${escapeHtml(c.gstin)}</span></td>
                <td class="tabular-nums">${c.count} bills</td>
                <td class="text-right font-bold tabular-nums">${formatCurrency(c.total)}</td>
                <td class="text-right font-bold text-[#13DEB9] tabular-nums">${formatCurrency(c.paid)}</td>
                <td class="text-right font-semibold ${outstanding > 0 ? 'text-[#FA896B]' : 'text-[var(--text-muted)]'} tabular-nums">${formatCurrency(outstanding)}</td>
            </tr>`;
        }).join('');
    }
}

function renderReportTaxSplitChart(cgst, sgst, igst) {
    const canvas = document.getElementById('report-tax-split-chart');
    if (!canvas) return;
    if (reportTaxChartInstance) reportTaxChartInstance.destroy();

    const hasData = (cgst + sgst + igst) > 0;
    reportTaxChartInstance = new Chart(canvas, {
        type: 'doughnut',
        data: {
            labels: hasData ? ['CGST', 'SGST', 'IGST'] : ['No Tax Data'],
            datasets: [{
                data: hasData ? [cgst, sgst, igst] : [1],
                backgroundColor: hasData ? ['#38BDF8', '#13DEB9', '#c084fc'] : ['#283657'],
                borderWidth: 3,
                borderColor: '#18213A'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '66%',
            plugins: {
                legend: {
                    display: hasData,
                    position: 'bottom',
                    labels: { color: '#8E9CB3', usePointStyle: true, boxWidth: 8, font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 } }
                },
                tooltip: {
                    enabled: hasData,
                    callbacks: { label: (ctx) => ` ${ctx.label}: ${formatCurrency(ctx.raw)}` }
                }
            }
        }
    });
}

function triggerCsvDownload(csvContent, filename) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

function downloadFullReportCsv() {
    const rows = (state.filteredReportInvoices && state.filteredReportInvoices.length)
        ? state.filteredReportInvoices
        : state.allInvoices;

    let csv = `Customer,State,GSTIN,Invoice Number,Date,Due Date,Status,Taxable,Discount,CGST,SGST,IGST,Total\n`;
    rows.forEach(inv => {
        csv += [
            csvEscape(inv.customerName || ''),
            csvEscape(inv.customerState || ''),
            csvEscape(inv.customerGstin || ''),
            csvEscape(inv.invoiceNumber || ''),
            csvEscape(inv.issueDate || ''),
            csvEscape(inv.dueDate || ''),
            csvEscape(inv.status || ''),
            inv.subtotal || 0,
            inv.discountAmount || 0,
            inv.cgstAmount || 0,
            inv.sgstAmount || 0,
            inv.igstAmount || 0,
            inv.totalAmount || 0
        ].join(',') + '\n';
    });

    triggerCsvDownload(csv, `clearbill_tax_report_${formatIsoDateLocal(new Date())}.csv`);
    showToast(MESSAGES.toasts.taxCsvDownloaded);
}

// ==========================================
// Settings, State Sync & Logo Upload
// ==========================================
async function loadSettings() {
    try {
        const res = await fetch('/api/settings');
        if (res.ok) {
            state.businessSettings = await res.json();
            const s = state.businessSettings;
            updateTopbarCompanyBranding(s);

            if (document.getElementById('setting-company-name')) {
                document.getElementById('setting-company-name').value = s.companyName || '';
                document.getElementById('setting-email').value = s.email || '';
                document.getElementById('setting-phone').value = s.phone || '';
                document.getElementById('setting-address').value = s.address || '';
                document.getElementById('setting-city').value = s.city || '';
                populateStateSelect('setting-state', s.state || '');
                document.getElementById('setting-state-code').value = s.stateCode || '';
                document.getElementById('setting-postal-code').value = s.postalCode || '';
                document.getElementById('setting-gstin').value = s.gstin || '';
                document.getElementById('setting-upi-id').value = s.upiId || '';
                document.getElementById('setting-payee-name').value = s.payeeName || '';
                document.getElementById('setting-notes-default').value = s.notesDefault || '';

                renderSettingsLogoPreview(s.logoUrl);
                validateSettingsGstinInput(s.gstin || '');
                updateUpiStatusPill();
            }
        }
    } catch (e) {
        console.error('Failed to load settings:', e);
    }
}

function updateTopbarCompanyBranding(s) {
    const nameEl = document.getElementById('topbar-company-name');
    const avatarEl = document.getElementById('topbar-avatar-initials');
    const stateEl = document.getElementById('topbar-base-state');

    const company = (s?.companyName || 'ClearBill').trim();
    if (nameEl) nameEl.textContent = company;
    if (stateEl) stateEl.textContent = s?.state || 'India';
    if (avatarEl) {
        const words = company.split(/\s+/).filter(Boolean);
        const initials = words.length >= 2
            ? (words[0][0] + words[1][0]).toUpperCase()
            : company.substring(0, 2).toUpperCase();
        avatarEl.textContent = initials || 'CB';
    }
}

function renderSettingsLogoPreview(logoUrl) {
    const img = document.getElementById('setting-logo-preview');
    const placeholder = document.getElementById('setting-logo-placeholder');
    const removeBtn = document.getElementById('setting-logo-remove-btn');
    const statusEl = document.getElementById('setting-logo-status');

    if (!img || !placeholder) return;
    if (logoUrl && logoUrl.trim().length > 0) {
        img.src = logoUrl;
        img.classList.remove('hidden');
        placeholder.classList.add('hidden');
        if (removeBtn) removeBtn.classList.remove('hidden');
        if (statusEl) {
            statusEl.textContent = 'Logo active on all invoice templates & PDFs';
            statusEl.className = 'inline-block text-[11px] text-[#13DEB9] mt-1 font-medium';
        }
    } else {
        img.src = '';
        img.classList.add('hidden');
        placeholder.classList.remove('hidden');
        if (removeBtn) removeBtn.classList.add('hidden');
        if (statusEl) {
            statusEl.textContent = 'Optional: Upload your logo for branded PDF invoices';
            statusEl.className = 'inline-block text-[11px] text-[var(--text-muted)] mt-1';
        }
    }
}

async function normalizeImageToPngBlob(file) {
    // Converts any browser-supported image (SVG, WebP, oversized PNG/JPEG) to crisp PNG for Flying Saucer PDF compatibility
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const maxDim = 480;
            let w = img.naturalWidth || 240;
            let h = img.naturalHeight || 240;
            if (w > maxDim || h > maxDim) {
                const ratio = Math.min(maxDim / w, maxDim / h);
                w = Math.round(w * ratio);
                h = Math.round(h * ratio);
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            URL.revokeObjectURL(url);
            canvas.toBlob(blob => {
                if (blob) resolve(blob);
                else reject(new Error('Could not encode logo image.'));
            }, 'image/png');
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Invalid image file.'));
        };
        img.src = url;
    });
}

async function handleLogoFileUpload(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;

    try {
        const pngBlob = await normalizeImageToPngBlob(file);
        const formData = new FormData();
        formData.append('file', pngBlob, 'company-logo.png');

        const res = await fetch('/api/settings/logo', {
            method: 'POST',
            body: formData
        });
        if (res.ok) {
            const data = await res.json();
            state.businessSettings.logoUrl = data.logoUrl || '';
            renderSettingsLogoPreview(state.businessSettings.logoUrl);
            showToast(MESSAGES.toasts.logoUploaded);
        } else {
            showToast(await extractApiErrorMessage(res), 'error');
        }
    } catch (e) {
        console.error('Logo upload failed:', e);
        showToast(e.message || MESSAGES.toasts.error, 'error');
    }
}

async function removeCompanyLogo() {
    try {
        const res = await fetch('/api/settings/logo', { method: 'DELETE' });
        if (res.ok) {
            state.businessSettings.logoUrl = '';
            renderSettingsLogoPreview('');
            showToast(MESSAGES.toasts.logoRemoved, 'info');
        } else {
            showToast(await extractApiErrorMessage(res), 'error');
        }
    } catch (e) {
        showToast(MESSAGES.toasts.error, 'error');
    }
}

function syncSettingsStateCodeFromState(stateName) {
    const match = INDIAN_STATES.find(s => s.name.toLowerCase() === (stateName || '').trim().toLowerCase());
    if (match) {
        const codeEl = document.getElementById('setting-state-code');
        if (codeEl) codeEl.value = match.code;
    }
}

function syncSettingsStateFromCode(codeVal) {
    const clean = (codeVal || '').trim().padStart(2, '0');
    if (clean.length === 2) {
        const match = INDIAN_STATES.find(s => s.code === clean);
        if (match) {
            populateStateSelect('setting-state', match.name);
        }
    }
}

function validateSettingsGstinInput(val) {
    const clean = (val || '').trim().toUpperCase();
    const hint = document.getElementById('setting-gstin-hint');
    const input = document.getElementById('setting-gstin');
    if (!hint || !input) return true;

    if (!clean) {
        hint.textContent = '';
        input.classList.remove('input-invalid');
        return true;
    }
    if (GSTIN_REGEX.test(clean)) {
        const prefix = clean.substring(0, 2);
        const st = INDIAN_STATES.find(s => s.code === prefix);
        if (st) {
            populateStateSelect('setting-state', st.name);
            document.getElementById('setting-state-code').value = st.code;
        }
        hint.textContent = st ? `Valid GSTIN • ${st.name} (${prefix})` : 'Valid 15-character GSTIN';
        hint.className = 'text-[11px] text-[#13DEB9] mt-1';
        input.classList.remove('input-invalid');
        return true;
    }
    hint.textContent = '15-char GSTIN format required (e.g., 29AABCH1234F1Z8)';
    hint.className = 'text-[11px] text-[#FA896B] mt-1';
    input.classList.toggle('input-invalid', clean.length === 15);
    return false;
}

function updateUpiStatusPill() {
    const upi = (document.getElementById('setting-upi-id')?.value || '').trim();
    const pill = document.getElementById('setting-upi-status-pill');
    if (!pill) return;
    if (upi) {
        pill.textContent = 'QR Active';
        pill.className = 'text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#13DEB9]/15 text-[#13DEB9]';
    } else {
        pill.textContent = 'QR Hidden (No UPI ID)';
        pill.className = 'text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-500/20 text-[var(--text-muted)]';
    }
}

async function submitSettingsForm() {
    const gstinVal = document.getElementById('setting-gstin').value.trim().toUpperCase();
    if (gstinVal && !GSTIN_REGEX.test(gstinVal)) {
        showToast(MESSAGES.toasts.invalidGstin, 'error');
        return;
    }

    const payload = {
        companyName: document.getElementById('setting-company-name').value.trim(),
        email: document.getElementById('setting-email').value.trim(),
        phone: document.getElementById('setting-phone').value.trim(),
        address: document.getElementById('setting-address').value.trim(),
        city: document.getElementById('setting-city').value.trim(),
        state: document.getElementById('setting-state').value.trim(),
        stateCode: document.getElementById('setting-state-code').value.trim(),
        postalCode: document.getElementById('setting-postal-code').value.trim(),
        gstin: gstinVal,
        upiId: document.getElementById('setting-upi-id').value.trim(),
        payeeName: document.getElementById('setting-payee-name').value.trim(),
        notesDefault: document.getElementById('setting-notes-default').value.trim(),
        currencySymbol: '₹',
        country: 'India',
        logoUrl: state.businessSettings?.logoUrl || ''
    };

    if (!payload.companyName) {
        showToast('Company name is required.', 'error');
        document.getElementById('setting-company-name')?.focus();
        return;
    }

    setButtonLoading('save-settings-btn', true, 'Saving...');
    try {
        const res = await fetch('/api/settings', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (res.ok) {
            state.businessSettings = await res.json();
            updateTopbarCompanyBranding(state.businessSettings);
            showToast(MESSAGES.toasts.settingsSaved);
        } else {
            showToast(await extractApiErrorMessage(res), 'error');
        }
    } catch (e) {
        showToast(MESSAGES.toasts.error, 'error');
    } finally {
        setButtonLoading('save-settings-btn', false);
    }
}

// ==========================================
// Delete Confirmation Modal
// ==========================================
function openDeleteModal(type, id) {
    state.deleteTarget = { type, id };
    const titleEl = document.getElementById('delete-modal-title');
    const subEl = document.getElementById('delete-modal-subtitle');
    if (titleEl) {
        const label = type === 'invoice' ? 'Delete this invoice?' : (type === 'customer' ? 'Delete this customer?' : 'Delete this product?');
        titleEl.textContent = label;
    }
    if (subEl) {
        subEl.textContent = MESSAGES.confirmations.deleteSubtitle;
    }
    const modal = document.getElementById('delete-modal');
    if (modal) modal.classList.remove('hidden');
}

function closeDeleteModal() {
    const modal = document.getElementById('delete-modal');
    if (modal) modal.classList.add('hidden');
    state.deleteTarget = { type: null, id: null };
}

async function executeDelete() {
    const { type, id } = state.deleteTarget;
    if (!type || !id) return;

    try {
        let endpoint = '';
        if (type === 'invoice') endpoint = `/api/invoices/${id}`;
        else if (type === 'customer') endpoint = `/api/customers/${id}`;
        else if (type === 'product') endpoint = `/api/products/${id}`;

        const res = await fetch(endpoint, { method: 'DELETE' });
        if (res.ok) {
            closeDeleteModal();
            if (type === 'invoice') {
                showToast(MESSAGES.toasts.invoiceDeleted);
                await Promise.all([loadInvoices(state.activeFilter), loadDashboard()]);
            } else if (type === 'customer') {
                showToast(MESSAGES.toasts.customerDeleted);
                await loadCustomers();
            } else if (type === 'product') {
                showToast(MESSAGES.toasts.productDeleted);
                await loadProducts();
            }
        } else {
            closeDeleteModal();
            showToast(await extractApiErrorMessage(res), 'error');
        }
    } catch (e) {
        showToast(MESSAGES.toasts.error, 'error');
    }
}
