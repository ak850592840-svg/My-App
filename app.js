'use strict';

// ==================== 1. قاعدة البيانات ====================
let db;
let isInitializingDB = false;
let dbInitPromise = null;

async function initializeDatabase() {
    if (dbInitPromise) return dbInitPromise;
    if (isInitializingDB) {
        return new Promise(resolve => {
            const checkInterval = setInterval(() => {
                if (!isInitializingDB && db) { clearInterval(checkInterval); resolve(true); }
            }, 100);
        });
    }
    isInitializingDB = true;
    dbInitPromise = new Promise(async (resolve, reject) => {
        try {
            if (!window.indexedDB) throw new Error("المتصفح لا يدعم قاعدة البيانات.");
            if (typeof Dexie === 'undefined') throw new Error("مكتبة Dexie غير محملة.");
            db = new Dexie('AhmedManagerUltra2026');
            db.version(1).stores({
                students: '++id, name, createdAt, absent',
                payments: '++id, name, amount, fullDate, refMonth',
                outstanding: '++id, name, amount, date, dayName',
                backups: '++id, date, filename, size',
                settings: 'key',
                telegramConfig: '++id, botToken, chatId, enabled',
                notifications: '++id, type, date, read'
            });
            await db.open();
            console.log("✅ قاعدة البيانات تم تهيئتها بنجاح");
            resolve(true);
        } catch (error) {
            console.error("❌ خطأ في تهيئة قاعدة البيانات:", error);
            try {
                if (db) await db.delete();
                setTimeout(async () => {
                    try {
                        db = new Dexie('AhmedManagerUltra2026');
                        db.version(1).stores({
                            students: '++id, name, createdAt, absent',
                            payments: '++id, name, amount, fullDate, refMonth',
                            outstanding: '++id, name, amount, date',
                            backups: '++id, date', settings: 'key',
                            telegramConfig: '++id', notifications: '++id'
                        });
                        await db.open();
                        console.log("✅ تم إصلاح قاعدة البيانات");
                        resolve(true);
                    } catch (retryError) { reject(retryError); }
                }, 500);
            } catch (deleteError) { reject(error); }
        } finally { isInitializingDB = false; }
    });
    return dbInitPromise;
}

// ==================== 2. المتغيرات العامة ====================
let students = [], payments = [], outstanding = [];
let selectedRow = null, selectedCard = null;
let autoRefreshInterval = null, liveClockInterval = null, autoBackupInterval = null;
let rowSelectionTimeout = null;
let currentTheme = 'light';
let currentFilterStatus = 'all', currentMonthFilter = 'all';
let payDateAutoInterval = null; // FIX: auto-update datetime-local

// نظام الباسورد
let appPassword = null, passwordAttempts = 0, isLocked = false, lockEndTime = null;
const MAX_PASSWORD_ATTEMPTS = 5;
const LOCK_DURATION = 15 * 60 * 1000;
const PASSWORD_KEY = 'ahmed_manager_password_2026';
const LOCK_KEY = 'ahmed_manager_lock';

// Telegram
let telegramBotToken = '', telegramChatId = '', telegramConnected = false;

// ==================== 3. نظام الباسورد ====================
function initializePasswordSystem() {
    const lockData = localStorage.getItem(LOCK_KEY);
    if (lockData) {
        const lockInfo = JSON.parse(lockData);
        if (lockInfo.endTime > Date.now()) {
            isLocked = true; lockEndTime = lockInfo.endTime;
            showLockedScreen(); return;
        } else { localStorage.removeItem(LOCK_KEY); passwordAttempts = 0; }
    }
    appPassword = localStorage.getItem(PASSWORD_KEY);
    if (!appPassword) { showPasswordSetup(); } else { showPasswordPrompt(); }
}

function showLockedScreen() {
    const remainingTime = Math.ceil((lockEndTime - Date.now()) / 1000);
    const minutes = Math.floor(remainingTime / 60);
    const seconds = remainingTime % 60;
    const html = `<div class="password-system" id="password-system"><div class="password-container">
        <div class="password-logo"><i class="fas fa-lock"></i></div>
        <div class="password-title">التطبيق مقفل</div>
        <div class="password-subtitle">تم تجاوز الحد الأقصى للمحاولات</div>
        <div class="password-locked"><i class="fas fa-exclamation-triangle"></i><h3>⛔ التطبيق مقفل مؤقتاً</h3>
        <p>يرجى الانتظار قبل المحاولة مرة أخرى</p>
        <div class="lock-timer" id="lock-timer">${minutes.toString().padStart(2,'0')}:${seconds.toString().padStart(2,'0')}</div></div>
        <div class="password-hint"><i class="fas fa-info-circle"></i> سيتم إعادة تشغيل التطبيق تلقائياً بعد انتهاء الوقت</div>
    </div></div>`;
    document.body.insertAdjacentHTML('beforeend', html);
    startLockTimer();
}

function startLockTimer() {
    const timerInterval = setInterval(() => {
        const remainingTime = Math.ceil((lockEndTime - Date.now()) / 1000);
        if (remainingTime <= 0) { clearInterval(timerInterval); localStorage.removeItem(LOCK_KEY); location.reload(); return; }
        const minutes = Math.floor(remainingTime / 60);
        const seconds = remainingTime % 60;
        const timerEl = document.getElementById('lock-timer');
        if (timerEl) timerEl.textContent = `${minutes.toString().padStart(2,'0')}:${seconds.toString().padStart(2,'0')}`;
    }, 1000);
}

function lockApp() {
    isLocked = true; lockEndTime = Date.now() + LOCK_DURATION;
    localStorage.setItem(LOCK_KEY, JSON.stringify({ endTime: lockEndTime, attempts: passwordAttempts }));
    const ps = document.getElementById('password-system'); if (ps) ps.remove();
    showLockedScreen();
}

function showPasswordSetup() {
    const html = `<div class="password-system" id="password-system"><div class="password-container">
        <div class="password-logo"><i class="fas fa-shield-alt"></i></div>
        <div class="password-title">✨ Ahmed Manager 🤍</div>
        <div class="password-subtitle">تعيين كلمة مرور جديدة</div>
        <div class="password-inputs" id="password-inputs">${Array(6).fill().map((_,i)=>`<input type="password" maxlength="1" class="password-digit" data-index="${i}" inputmode="numeric" pattern="[0-9]*">`).join('')}</div>
        <div class="password-error" id="password-error"></div>
        <div class="password-actions"><button class="btn-save" onclick="setNewPassword()" style="border-radius:12px;"><i class="fas fa-lock"></i> تعيين الباسورد</button></div>
        <div class="password-hint"><i class="fas fa-info-circle"></i> سيتم استخدام هذا الباسورد عند كل دخول للتطبيق</div>
    </div></div>`;
    document.body.insertAdjacentHTML('beforeend', html);
    setupPasswordInputs();
    document.querySelector('.password-digit')?.focus();
}

function showPasswordPrompt() {
    const remaining = MAX_PASSWORD_ATTEMPTS - passwordAttempts;
    const html = `<div class="password-system" id="password-system"><div class="password-container">
        <div class="password-logo"><i class="fas fa-lock"></i></div>
        <div class="password-title">✨ Ahmed Manager 🤍</div>
        <div class="password-subtitle">أدخل كلمة المرور للدخول</div>
        <div class="password-inputs" id="password-inputs">${Array(6).fill().map((_,i)=>`<input type="password" maxlength="1" class="password-digit" data-index="${i}" inputmode="numeric" pattern="[0-9]*">`).join('')}</div>
        <div class="password-error" id="password-error"></div>
        <div class="password-attempts ${remaining<=2?'danger':''}" id="password-attempts"><i class="fas fa-shield-alt"></i> المحاولات المتبقية: ${remaining}</div>
        <div class="password-actions"><button class="btn-save" onclick="checkPassword()" style="border-radius:12px;"><i class="fas fa-sign-in-alt"></i> دخول</button></div>
        <div class="password-hint"><i class="fas fa-key"></i> الباسورد مكون من 6 أرقام</div>
    </div></div>`;
    document.body.insertAdjacentHTML('beforeend', html);
    setupPasswordInputs();
    document.querySelector('.password-digit')?.focus();
}

function setupPasswordInputs() {
    const inputs = document.querySelectorAll('.password-digit');
    inputs.forEach((input, index) => {
        input.addEventListener('input', (e) => {
            const value = e.target.value;
            if (!/^\d*$/.test(value)) { e.target.value = value.replace(/\D/g, ''); return; }
            if (value) { input.classList.add('filled'); if (index < 5) inputs[index+1].focus(); }
            else input.classList.remove('filled');
            const allFilled = Array.from(inputs).every(inp => inp.value.length === 1);
            if (allFilled && appPassword) setTimeout(checkPassword, 200);
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !input.value && index > 0) inputs[index-1].focus();
            if (e.key === 'Enter') { appPassword ? checkPassword() : setNewPassword(); }
            if (e.key === 'ArrowRight' && index < 5) inputs[index+1].focus();
            if (e.key === 'ArrowLeft' && index > 0) inputs[index-1].focus();
        });
    });
}

function getPasswordDigits() { return Array.from(document.querySelectorAll('.password-digit')).map(i => i.value).join(''); }

window.setNewPassword = function() {
    const password = getPasswordDigits();
    const errorEl = document.getElementById('password-error');
    if (password.length !== 6 || !/^\d+$/.test(password)) { errorEl.textContent = '❌ الباسورد يجب أن يكون 6 أرقام'; errorEl.classList.add('show'); return; }
    localStorage.setItem(PASSWORD_KEY, btoa(password));
    appPassword = btoa(password);
    errorEl.innerHTML = '<span style="color:#10b981;">✅ تم تعيين الباسورد بنجاح</span>'; errorEl.classList.add('show');
    setTimeout(() => { const ps = document.getElementById('password-system'); if (ps) ps.remove(); initializeApp(); }, 1000);
};

window.checkPassword = function() {
    const password = getPasswordDigits();
    const errorEl = document.getElementById('password-error');
    const attemptsEl = document.getElementById('password-attempts');
    if (password.length !== 6) { errorEl.textContent = '❌ أدخل جميع الأرقام'; errorEl.classList.add('show'); return; }
    if (btoa(password) === localStorage.getItem(PASSWORD_KEY)) {
        passwordAttempts = 0;
        errorEl.innerHTML = '<span style="color:#10b981;">✅ الباسورد صحيح</span>'; errorEl.classList.add('show');
        setTimeout(() => { const ps = document.getElementById('password-system'); if (ps) ps.remove(); initializeApp(); }, 500);
    } else {
        passwordAttempts++;
        const remaining = MAX_PASSWORD_ATTEMPTS - passwordAttempts;
        if (remaining <= 0) { lockApp(); return; }
        errorEl.textContent = '❌ الباسورد غير صحيح'; errorEl.classList.add('show');
        if (attemptsEl) { attemptsEl.innerHTML = `<i class="fas fa-shield-alt"></i> المحاولات المتبقية: ${remaining}`; if (remaining <= 2) attemptsEl.classList.add('danger'); }
        document.querySelectorAll('.password-digit').forEach((input, i) => { setTimeout(() => { input.value = ''; input.classList.remove('filled'); }, i * 50); });
        setTimeout(() => document.querySelector('.password-digit')?.focus(), 300);
    }
};

// ==================== 4. التهيئة الرئيسية ====================
window.onload = async () => {
    initDarkMode(); showLoading(true);
    try {
        if (!window.indexedDB) throw new Error("المتصفح لا يدعم قاعدة البيانات.");
        await initializeDatabase();
        initializePasswordSystem();
        setupClickEvents();
    } catch (error) {
        console.error("خطأ في التهيئة:", error); showLoading(false);
        alert("⚠️ حدث خطأ في التطبيق: " + error.message);
    }
};

async function initializeApp() {
    showLoading(true);
    try {
        fillYearSelect(); fillMonthSelect(); fillPaymentYearSelect();
        const now = new Date();
        now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
        const pTime = document.getElementById('p-time');
        const outstandingDate = document.getElementById('outstanding-date');
        if (pTime) pTime.value = now.toISOString().slice(0, 16);
        if (outstandingDate) outstandingDate.value = now.toISOString().slice(0, 10);
        updateSelectedDate();
        const currentMonth = now.getMonth() + 1;
        const pMonth = document.getElementById('p-month');
        if (pMonth) pMonth.value = currentMonth;
        updateMonthField();
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
        const calcFrom = document.getElementById('calc-from');
        const calcTo = document.getElementById('calc-to');
        if (calcFrom) calcFrom.value = firstDay.toISOString().slice(0, 10);
        if (calcTo) calcTo.value = now.toISOString().slice(0, 10);
        await loadData();
        showLoading(false);
        setTimeout(() => showToast("🎉 مرحباً بك في Ahmed Manager!", false, 'primary'), 500);
        startLiveClock();
        startSmartRefresh();
        startPayDateAutoUpdate(); // FIX: auto-update datetime-local
        loadBackupSettings();
        loadTelegramSettings();
        startAutoBackupScheduler();
    } catch (error) {
        console.error("خطأ في تهيئة التطبيق:", error); showLoading(false);
        showToast("❌ خطأ في التهيئة. جاري إعادة المحاولة...", true);
        setTimeout(initializeApp, 3000);
    }
}

function setupClickEvents() {
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.input-group')) {
            // FIX: Autocomplete - clear innerHTML immediately after hiding
            const stList = document.getElementById('st-list');
            const outstandingList = document.getElementById('outstanding-list');
            if (stList) { stList.classList.remove('show'); stList.innerHTML = ''; }
            if (outstandingList) { outstandingList.classList.remove('show'); outstandingList.innerHTML = ''; }
        }
        if (!e.target.closest('tr') && !e.target.closest('.student-card-month') &&
            !e.target.closest('.btn-icon') && !e.target.closest('.selection-cancel-btn')) {
            clearSelection();
        }
        if (!e.target.closest('.filter-advanced-container')) {
            const fd = document.getElementById('filter-dropdown'); if (fd) fd.classList.remove('show');
        }
    });
}

// ==================== 5. الوضع المظلم ====================
function initDarkMode() {
    const savedTheme = localStorage.getItem('ahmed-manager-theme') || 'light';
    currentTheme = savedTheme;
    document.documentElement.setAttribute('data-theme', savedTheme);
}

window.toggleThemeFromHeart = function() {
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('ahmed-manager-theme', newTheme);
    currentTheme = newTheme;
    showToast(`تم التبديل إلى الوضع ${newTheme === 'dark' ? 'المظلم 🌙' : 'الفاتح ☀️'}`, false, 'info');
};

// ==================== 6. الساعة الحية - 12 ساعة عربي ====================
function startLiveClock() {
    updateLiveClock();
    if (liveClockInterval) clearInterval(liveClockInterval);
    liveClockInterval = setInterval(updateLiveClock, 1000);
}

function updateLiveClock() {
    const now = new Date();
    // FIX: Convert to 12-hour Arabic format with AM/PM (ص/م)
    let hours = now.getHours();
    const ampm = hours >= 12 ? 'م' : 'ص';
    hours = hours % 12;
    if (hours === 0) hours = 12;
    const hoursStr = hours.toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const seconds = now.getSeconds().toString().padStart(2, '0');

    const days = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
    const months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

    const liveTime = document.getElementById('live-time');
    const liveDate = document.getElementById('live-date');
    if (liveTime) liveTime.textContent = `${hoursStr}:${minutes}:${seconds} ${ampm}`;
    if (liveDate) liveDate.textContent = `${days[now.getDay()]} ${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
}

// ==================== 6b. Auto-update datetime-local ====================
function startPayDateAutoUpdate() {
    // FIX: Auto-update p-time every second unless user modified it
    const pTime = document.getElementById('p-time');
    if (!pTime) return;
    pTime.addEventListener('input', () => { pTime.setAttribute('data-user-modified', 'true'); });
    if (payDateAutoInterval) clearInterval(payDateAutoInterval);
    payDateAutoInterval = setInterval(() => {
        if (pTime.getAttribute('data-user-modified') === 'true') return;
        const now = new Date();
        now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
        pTime.value = now.toISOString().slice(0, 16);
    }, 1000);
}

// ==================== 7. التحديث التلقائي ====================
function startSmartRefresh() {
    if (autoRefreshInterval) clearInterval(autoRefreshInterval);
    autoRefreshInterval = setInterval(async () => {
        try {
            const activePage = document.querySelector('.page.active');
            if (!activePage) return;
            if (document.visibilityState === 'visible') {
                await loadData();
                const id = activePage.id;
                if (id === 'page-dashboard') renderDashboard();
                else if (id === 'page-payments') renderPayments();
                else if (id === 'page-outstanding') renderOutstanding();
                else if (id === 'page-students') renderStudents();
                else if (id === 'page-months') renderEnhancedMonthsTracker();
                else if (id === 'page-data') updateDataPage();
            }
        } catch (error) { console.log("تحديث ذكي:", error.message); }
    }, 30000);
}

// ==================== 8. تحميل البيانات ====================
async function loadData() {
    try {
        if (!db) await initializeDatabase();
        students = await db.students.toArray().catch(() => []);
        payments = await db.payments.orderBy('fullDate').reverse().toArray().catch(() => []);
        outstanding = await db.outstanding.orderBy('date').reverse().toArray().catch(() => []);
        students.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
        renderAll();
        return true;
    } catch (error) { console.error("خطأ في تحميل البيانات:", error); showToast("❌ فشل تحميل البيانات", true); return false; }
}

function renderAll() {
    renderDashboard(); renderPayments(); renderOutstanding(); renderStudents(); updateDataPage();
    const monthsPage = document.getElementById('page-months');
    if (monthsPage && monthsPage.classList.contains('active')) renderEnhancedMonthsTracker();
}

// ==================== 9. التنقل ====================
window.nav = function(page) {
    document.querySelectorAll('.page').forEach(e => e.classList.remove('active'));
    const tp = document.getElementById('page-' + page);
    if (tp) tp.classList.add('active');
    document.querySelectorAll('.t-nav-item, .b-item').forEach(e => e.classList.remove('active'));
    const pages = ['dashboard', 'payments', 'outstanding', 'students', 'months', 'data'];
    const index = pages.indexOf(page);
    if (index !== -1) {
        const tNavItems = document.querySelectorAll('.t-nav-item');
        const bItems = document.querySelectorAll('.b-item');
        if (tNavItems[index]) tNavItems[index].classList.add('active');
        if (bItems[index]) bItems[index].classList.add('active');
    }
    if (page === 'months') renderEnhancedMonthsTracker();
    if (page === 'outstanding') { updateSelectedDate(); renderOutstanding(); }
    if (page === 'data') updateDataPage();
    if (page === 'payments') {
        // FIX: Reset auto-update flag when navigating to payments
        const pTime = document.getElementById('p-time');
        if (pTime) pTime.removeAttribute('data-user-modified');
    }
    clearSelection();
    const mainElement = document.querySelector('.main');
    if (mainElement) mainElement.scrollTop = 0;
    const fd = document.getElementById('filter-dropdown');
    if (fd) fd.classList.remove('show');
};

// ==================== 10. نظام التحديد - 60 ثانية ====================
function clearSelection() {
    if (selectedRow) { selectedRow.classList.remove('selected'); const cb = selectedRow.querySelector('.selection-cancel-btn'); if (cb) cb.remove(); selectedRow = null; }
    if (selectedCard) { selectedCard.classList.remove('selected'); const cb = selectedCard.querySelector('.selection-cancel-btn'); if (cb) cb.remove(); selectedCard = null; }
    if (rowSelectionTimeout) { clearTimeout(rowSelectionTimeout); rowSelectionTimeout = null; }
}

window.selectRow = function(row, duration = 60000) {
    if ((selectedRow && selectedRow !== row) || (selectedCard && selectedCard !== row)) clearSelection();
    if (rowSelectionTimeout) clearTimeout(rowSelectionTimeout);
    document.querySelectorAll('tr.selected, .student-card-month.selected').forEach(r => { r.classList.remove('selected'); const cb = r.querySelector('.selection-cancel-btn'); if (cb) cb.remove(); });
    row.classList.add('selected'); selectedRow = row;
    if (!row.querySelector('.selection-cancel-btn')) {
        const cancelBtn = document.createElement('div');
        cancelBtn.className = 'selection-cancel-btn';
        cancelBtn.innerHTML = '<i class="fas fa-times"></i>';
        cancelBtn.onclick = (e) => { e.stopPropagation(); clearSelection(); };
        row.style.position = 'relative';
        row.appendChild(cancelBtn);
    }
    rowSelectionTimeout = setTimeout(() => { if (selectedRow === row) clearSelection(); }, duration);
};

window.selectCard = function(card, duration = 60000) {
    if ((selectedCard && selectedCard !== card) || (selectedRow && selectedRow !== card)) clearSelection();
    if (rowSelectionTimeout) clearTimeout(rowSelectionTimeout);
    document.querySelectorAll('tr.selected, .student-card-month.selected').forEach(c => { c.classList.remove('selected'); const cb = c.querySelector('.selection-cancel-btn'); if (cb) cb.remove(); });
    card.classList.add('selected'); selectedCard = card;
    if (!card.querySelector('.selection-cancel-btn')) {
        const cancelBtn = document.createElement('div');
        cancelBtn.className = 'selection-cancel-btn';
        cancelBtn.innerHTML = '<i class="fas fa-times"></i>';
        cancelBtn.onclick = (e) => { e.stopPropagation(); clearSelection(); };
        card.style.position = 'relative';
        card.appendChild(cancelBtn);
    }
    rowSelectionTimeout = setTimeout(() => { if (selectedCard === card) clearSelection(); }, duration);
};

// ==================== 11. دوال مساعدة ====================
function showLoading(show) { const l = document.getElementById('loading'); if (l) l.style.display = show ? 'flex' : 'none'; }

function fillYearSelect() { const s = document.getElementById('track-year'); if (!s) return; const cy = new Date().getFullYear(); s.innerHTML = ''; for (let i = cy-1; i <= cy+2; i++) { const o = document.createElement('option'); o.value = i; o.textContent = i; if (i === cy) o.selected = true; s.appendChild(o); } }

function fillMonthSelect() { const s = document.getElementById('track-month-specific'); if (!s) return; const cm = new Date().getMonth()+1; const mn = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"]; s.innerHTML = ''; mn.forEach((name, i) => { const o = document.createElement('option'); o.value = i+1; o.textContent = `${name}/${i+1}`; if ((i+1) === cm) o.selected = true; s.appendChild(o); }); }

function fillPaymentYearSelect() { const s = document.getElementById('p-year'); if (!s) return; const cy = new Date().getFullYear(); s.innerHTML = ''; for (let i = cy-2; i <= cy+2; i++) { const o = document.createElement('option'); o.value = i; o.textContent = i; if (i === cy) o.selected = true; s.appendChild(o); } }

window.updateSelectedDate = function() {
    const dateInput = document.getElementById('outstanding-date');
    if (!dateInput || !dateInput.value) return;
    const days = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
    const currentDay = document.getElementById('current-day');
    if (currentDay) currentDay.textContent = days[new Date(dateInput.value).getDay()];
};

window.updateMonthField = function() {
    const month = document.getElementById('p-month'), year = document.getElementById('p-year'), pRef = document.getElementById('p-ref');
    if (!month || !year || !pRef) return;
    const mn = ["يناير/1","فبراير/2","مارس/3","أبريل/4","مايو/5","يونيو/6","يوليو/7","أغسطس/8","سبتمبر/9","أكتوبر/10","نوفمبر/11","ديسمبر/12"];
    pRef.value = `${mn[month.value - 1]} | ${year.value}`;
};

window.showStudentList = function(searchText, type) {
    const listId = type === 'outstanding' ? 'outstanding-list' : 'st-list';
    const listElement = document.getElementById(listId);
    if (!listElement) return;
    listElement.innerHTML = '';
    if (!searchText || searchText.trim() === '') { listElement.classList.remove('show'); return; }
    const search = searchText.toLowerCase();
    const filtered = students.filter(s => s.name.toLowerCase().includes(search));
    if (filtered.length > 0) {
        filtered.forEach(s => {
            const option = document.createElement('div');
            option.className = 'student-option';
            option.textContent = s.name;
            option.style.cssText = 'padding:12px; cursor:pointer; border-bottom:1px solid var(--border); transition:all 0.2s;';
            option.onmouseover = () => option.style.background = 'var(--bg)';
            option.onmouseout = () => option.style.background = '';
            option.onclick = () => selectStudent(s.name, type);
            listElement.appendChild(option);
        });
        listElement.classList.add('show');
    } else { listElement.classList.remove('show'); }
};

window.selectStudent = function(name, type) {
    // FIX: Autocomplete - disappear and clear innerHTML immediately after selection
    if (type === 'outstanding') {
        const outstandingName = document.getElementById('outstanding-name');
        const outstandingList = document.getElementById('outstanding-list');
        if (outstandingName) outstandingName.value = name;
        if (outstandingList) { outstandingList.classList.remove('show'); outstandingList.innerHTML = ''; }
    } else {
        const pName = document.getElementById('p-name');
        const stList = document.getElementById('st-list');
        if (pName) pName.value = name;
        if (stList) { stList.classList.remove('show'); stList.innerHTML = ''; }
    }
};

function clearSearch(inputId) {
    const input = document.getElementById(inputId);
    if (input) { input.value = ''; input.dispatchEvent(new Event('input')); }
    const clearBtn = document.getElementById(inputId + '-clear');
    if (clearBtn) clearBtn.classList.remove('show');
}

// ==================== 12. المدفوعات ====================
window.addPayment = async () => {
    const nameEl = document.getElementById('p-name'), amountEl = document.getElementById('p-amount'), refEl = document.getElementById('p-ref'), timeEl = document.getElementById('p-time');
    if (!nameEl || !amountEl || !refEl || !timeEl) return;
    const name = nameEl.value.trim(), amount = amountEl.value, ref = refEl.value, time = timeEl.value;
    if (!name) { showToast("يرجى إدخال اسم الطالب", true); return; }
    if (!amount || amount <= 0) { showToast("يرجى إدخال مبلغ صحيح", true); return; }
    if (!ref) { showToast("يرجى اختيار الشهر", true); return; }
    if (!time) { showToast("يرجى اختيار التاريخ", true); return; }
    try {
        if (payments.find(p => p.name === name && p.refMonth === ref)) { showToast(`الطالب ${name} دفع بالفعل للشهر ${ref}`, true); return; }
        if (!students.find(s => s.name === name)) { await db.students.add({ name, createdAt: new Date().toISOString().split('T')[0], absent: 0 }); }
        await db.payments.add({ name, amount: parseFloat(amount), refMonth: ref, fullDate: time });
        nameEl.value = ''; amountEl.value = 150;
        // FIX: Reset auto-update flag after saving
        timeEl.removeAttribute('data-user-modified');
        showToast("✅ تم حفظ العملية بنجاح"); await loadData();
    } catch (error) { console.error("خطأ:", error); showToast("❌ خطأ في حفظ العملية", true); }
};

// ==================== 13. البواقي ====================
window.addOutstanding = async () => {
    const nameEl = document.getElementById('outstanding-name'), amountEl = document.getElementById('outstanding-amount'), dateEl = document.getElementById('outstanding-date');
    if (!nameEl || !amountEl || !dateEl) return;
    const name = nameEl.value.trim(), amount = amountEl.value, customDate = dateEl.value;
    if (!name) { showToast("يرجى إدخال اسم الطالب", true); return; }
    if (!amount || amount <= 0) { showToast("يرجى إدخال مبلغ صحيح", true); return; }
    if (!customDate) { showToast("يرجى اختيار التاريخ", true); return; }
    try {
        const dateObj = new Date(customDate);
        const days = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
        const dayName = days[dateObj.getDay()];
        let st = students.find(s => s.name === name);
        let studentId = st ? st.id : null;
        if (!st) { studentId = await db.students.add({ name, createdAt: new Date().toISOString().split('T')[0], absent: 0 }); }
        await db.outstanding.add({ name, amount: parseFloat(amount), date: dateObj.toLocaleDateString('ar-EG'), dayName, createdDate: new Date().toISOString(), studentId });
        nameEl.value = ''; amountEl.value = '';
        showToast("✅ تم إضافة الباقي بنجاح"); await loadData();
    } catch (error) { console.error("خطأ:", error); showToast("❌ خطأ في إضافة الباقي", true); }
};

window.delOutstanding = async (id) => { if (confirm("هل أنت متأكد من حذف هذا الباقي؟")) { try { await db.outstanding.delete(id); showToast("✅ تم حذف الباقي"); await loadData(); } catch (e) { showToast("❌ خطأ في الحذف", true); } } };

window.showOutstandingHistory = async (name) => {
    const studentOutstanding = outstanding.filter(o => o.name === name);
    const ohTitle = document.getElementById('oh-title'), ohTotal = document.getElementById('oh-total'), ohBody = document.getElementById('oh-body'), modal = document.getElementById('outstanding-history-modal');
    if (ohTitle) ohTitle.textContent = `سجل البواقي: ${name}`;
    if (ohTotal) ohTotal.textContent = studentOutstanding.reduce((sum, o) => sum + o.amount, 0).toLocaleString('ar-EG');
    if (ohBody) { ohBody.innerHTML = studentOutstanding.map((o, i) => `<tr onclick="selectRow(this,60000)"><td style="padding:12px;font-weight:800;">${i+1}</td><td style="padding:12px;"><div style="display:flex;flex-direction:column;align-items:center;gap:4px;"><span style="font-weight:700;">${o.date}</span><span style="color:var(--primary);font-size:0.85rem;">${o.dayName||''}</span></div></td><td style="padding:12px;color:var(--accent);font-weight:900;">${o.amount.toLocaleString('ar-EG')} ج</td><td style="padding:12px;"><button class="btn-icon btn-del" onclick="event.stopPropagation();delOutstanding(${o.id})"><i class="fas fa-trash"></i></button></td></tr>`).join(''); }
    if (modal) modal.classList.add('show');
};

window.closeOutstandingModal = () => { const m = document.getElementById('outstanding-history-modal'); if (m) m.classList.remove('show'); };

// ==================== 14. الطلاب ====================
window.addStudentMan = async () => { const n = prompt("أدخل اسم الطالب:"); if (n && n.trim()) { const name = n.trim(); if (name.length < 2) { showToast("الاسم يجب أن يكون حرفين على الأقل", true); return; } if (students.find(s => s.name === name)) { showToast("الطالب موجود بالفعل!", true); return; } try { await db.students.add({ name, createdAt: new Date().toISOString().split('T')[0], absent: 0 }); showToast("✅ تمت إضافة الطالب بنجاح"); await loadData(); } catch (e) { showToast("❌ خطأ في الإضافة", true); } } };

window.delItem = async (table, id) => { if (confirm("هل أنت متأكد من الحذف؟")) { try { if (table === 'pay') await db.payments.delete(id); if (table === 'st') await db.students.delete(id); showToast("✅ تم الحذف بنجاح"); await loadData(); } catch (e) { showToast("❌ خطأ في الحذف", true); } } };

window.togAbs = async (id, cur) => { try { await db.students.update(id, { absent: cur ? 0 : 1 }); await loadData(); showToast(cur ? "✅ تم تغيير الحالة إلى حاضر" : "⚠️ تم تغيير الحالة إلى غائب", false, cur ? 'success' : 'warning'); } catch (e) { showToast("❌ خطأ في تغيير الحالة", true); } };

// ==================== 15. الفلتر ====================
window.toggleFilterDropdown = function() { const d = document.getElementById('filter-dropdown'); if (d) d.classList.toggle('show'); };

function setFilter(filterType) {
    currentFilterStatus = filterType;
    const filterText = document.getElementById('current-filter-text'), filterButton = document.getElementById('filter-main-button'), dropdown = document.getElementById('filter-dropdown');
    const labels = { 'all': 'جميع الطلاب', 'present': 'طلاب حاضرون', 'absent': 'طلاب غائبون', 'outstanding': 'طلاب ببواقي' };
    if (filterText) filterText.textContent = labels[filterType];
    if (filterButton) filterButton.classList.toggle('active', filterType !== 'all');
    if (dropdown) dropdown.classList.remove('show');
    document.querySelectorAll('.filter-option-btn').forEach(btn => { btn.classList.remove('active'); if (btn.getAttribute('data-filter') === filterType) btn.classList.add('active'); });
    renderStudents();
}

// ==================== 16. كشف الحساب ====================
window.showHist = (name) => {
    const list = payments.filter(p => p.name === name).sort((a,b) => { const gm = r => { const m = r.refMonth.match(/\/(\d+)/); return m ? parseInt(m[1]) : 0; }; return gm(a) - gm(b); });
    const total = list.reduce((s, p) => s + p.amount, 0);
    const hTitle = document.getElementById('h-title'), hTotal = document.getElementById('h-total'), hBody = document.getElementById('h-body'), modal = document.getElementById('history-modal');
    if (hTitle) hTitle.textContent = `كشف حساب: ${name}`;
    if (hTotal) hTotal.textContent = total.toLocaleString('ar-EG') + ' ج';
    if (hBody) { hBody.innerHTML = list.map(p => { const d = new Date(p.fullDate); const days = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"]; return `<div class="history-item" onclick="selectRow(this,60000)"><div class="history-row"><div class="history-label">الشهر المسدد:</div><div class="history-value"><span class="history-month-value">${p.refMonth}</span></div></div><div class="history-row"><div class="history-label">المبلغ:</div><div class="history-value history-amount-value">${p.amount.toLocaleString('ar-EG')} ج</div></div><div class="history-row"><div class="history-label">وقت الدفع:</div><div class="history-value"><div style="display:flex;flex-direction:column;align-items:flex-start;gap:4px;"><span style="font-weight:700;">${d.toLocaleDateString('ar-EG')}</span><span style="color:var(--primary);font-size:0.9rem;">${days[d.getDay()]}</span><span style="color:var(--text-light);font-size:0.85rem;">${d.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'})}</span></div></div></div></div>`; }).join(''); }
    if (modal) modal.classList.add('show');
};
window.closeModal = () => { const m = document.getElementById('history-modal'); if (m) m.classList.remove('show'); };

// ==================== 17. Rendering ====================
function formatMoney(n) { return n.toLocaleString('ar-EG') + ' ج'; }
function getDayNameFromDate(dateStr) { const days = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"]; return days[new Date(dateStr).getDay()]; }

function renderDashboard() {
    const total = payments.reduce((s,p) => s+p.amount, 0), totalOps = payments.length;
    const now = new Date(), today = now.toISOString().split('T')[0];
    const todayIncome = payments.reduce((s,p) => new Date(p.fullDate).toISOString().split('T')[0] === today ? s+p.amount : s, 0);
    const currentMonthIncome = payments.reduce((s,p) => { const d = new Date(p.fullDate); return (d.getFullYear()===now.getFullYear() && d.getMonth()===now.getMonth()) ? s+p.amount : s; }, 0);
    const el = (id,v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    el('dash-total', formatMoney(total)); el('dash-today', formatMoney(todayIncome)); el('dash-month', formatMoney(currentMonthIncome)); el('dash-ops', totalOps);
    el('students-total-count', students.length); el('students-present-count', students.filter(s=>!s.absent).length); el('students-absent-count', students.filter(s=>s.absent).length); el('students-outstanding-count', [...new Set(outstanding.map(o=>o.name))].length);
    // التقرير الشهري
    const map = {};
    payments.forEach(p => { if (p.refMonth) { const parts = p.refMonth.split('|'); if (parts.length === 2) { const mp = parts[0].trim(), yp = parts[1].trim(); const key = `${yp}-${mp.split('/')[1].padStart(2,'0')}`; if (!map[key]) map[key] = {c:0,t:0,display:p.refMonth}; map[key].c++; map[key].t += p.amount; } } });
    const sortedMonths = Object.keys(map).sort((a,b) => { const [ya,ma]=a.split('-'); const [yb,mb]=b.split('-'); return ya!==yb ? parseInt(ya)-parseInt(yb) : parseInt(ma)-parseInt(mb); });
    const reportList = document.getElementById('report-list');
    if (reportList) reportList.innerHTML = sortedMonths.map(k => `<div class="report-card"><div class="r-month">${map[k].display}</div><div class="r-info">${map[k].c} عملية</div><div class="r-amount">${map[k].t.toLocaleString('ar-EG')} ج</div></div>`).join('');
}

window.calcRange = () => {
    const d1 = document.getElementById('calc-from')?.value, d2 = document.getElementById('calc-to')?.value;
    if (!d1 || !d2) { showToast("حدد التاريخين", true); return; }
    const sum = payments.filter(p => { const pd = new Date(p.fullDate).toISOString().split('T')[0]; return pd >= d1 && pd <= d2; }).reduce((s,p) => s+p.amount, 0);
    const cr = document.getElementById('calc-res'), rt = document.getElementById('res-txt');
    if (cr) cr.style.display = 'flex'; if (rt) rt.textContent = sum.toLocaleString('ar-EG');
};

window.renderPayments = () => {
    const q = (document.getElementById('pay-search')?.value || '').toLowerCase();
    const sc = document.getElementById('pay-search-clear'); if (sc) sc.classList.toggle('show', q.length > 0);
    let filtered = payments.filter(p => p.name.toLowerCase().includes(q) || (p.refMonth && p.refMonth.toLowerCase().includes(q))).sort((a,b) => new Date(b.fullDate) - new Date(a.fullDate));
    const el = (id,v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    el('payments-count', filtered.length);
    const payTable = document.getElementById('pay-table');
    if (payTable) { payTable.innerHTML = filtered.map((p,i) => { const d = new Date(p.fullDate); const days = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"]; return `<tr onclick="selectRow(this,60000)"><td style="color:var(--primary);font-weight:900;">${i+1}</td><td style="font-weight:800;font-size:1.05rem;">${p.name}</td><td style="font-weight:700;"><span style="background:#e0e7ff;padding:6px 12px;border-radius:8px;color:var(--primary-dark);">${p.refMonth}</span></td><td style="color:var(--success);font-weight:900;font-size:1.1rem;">${p.amount.toLocaleString('ar-EG')} ج</td><td><div style="display:flex;flex-direction:column;align-items:center;gap:4px;"><span style="font-weight:700;">${d.toLocaleDateString('ar-EG')}</span><span style="color:var(--primary);font-size:0.85rem;">${days[d.getDay()]}</span><span style="color:var(--text-light);font-size:0.8rem;">${d.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'})}</span></div></td><td><button class="btn-icon btn-del" onclick="event.stopPropagation();delItem('pay',${p.id})"><i class="fas fa-trash"></i></button></td></tr>`; }).join(''); }
};

window.renderOutstanding = () => {
    const q = (document.getElementById('outstanding-search')?.value || '').toLowerCase();
    const sc = document.getElementById('outstanding-search-clear'); if (sc) sc.classList.toggle('show', q.length > 0);
    let filtered = outstanding.filter(o => o.name.toLowerCase().includes(q));
    const total = outstanding.reduce((s,o) => s+o.amount, 0);
    const el = (id,v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    el('outstanding-total', formatMoney(total)); el('outstanding-count', outstanding.length); el('outstanding-students', [...new Set(outstanding.map(o=>o.name))].length); el('outstanding-total-count', filtered.length);
    const ot = document.getElementById('outstanding-table');
    if (ot) { ot.innerHTML = filtered.map((o,i) => `<tr onclick="selectRow(this,60000)"><td style="color:var(--primary);font-weight:900;">${i+1}</td><td style="font-weight:800;font-size:1.05rem;">${o.name}</td><td style="color:var(--accent);font-weight:900;font-size:1.1rem;">${o.amount.toLocaleString('ar-EG')} ج</td><td><div style="display:flex;flex-direction:column;align-items:center;gap:4px;"><span style="font-weight:700;">${o.date}</span><span style="color:var(--primary);font-size:0.85rem;">${o.dayName||''}</span></div></td><td><button class="btn-icon btn-outstanding" onclick="event.stopPropagation();showOutstandingHistory('${o.name}')"><i class="fas fa-history"></i></button></td><td><button class="btn-icon btn-del" onclick="event.stopPropagation();delOutstanding(${o.id})"><i class="fas fa-trash"></i></button></td></tr>`).join(''); }
};

window.renderStudents = function() {
    const q = (document.getElementById('st-search')?.value || '').toLowerCase();
    const sc = document.getElementById('st-search-clear'); if (sc) sc.classList.toggle('show', q.length > 0);
    let filtered = students.filter(s => s.name.toLowerCase().includes(q));
    if (currentFilterStatus === 'present') filtered = filtered.filter(s => !s.absent);
    else if (currentFilterStatus === 'absent') filtered = filtered.filter(s => s.absent);
    else if (currentFilterStatus === 'outstanding') { const so = [...new Set(outstanding.map(o=>o.name))]; filtered = filtered.filter(s => so.includes(s.name)); }
    const stTable = document.getElementById('st-table');
    if (stTable) { stTable.innerHTML = filtered.map((s,i) => { const myP = payments.filter(p=>p.name===s.name); const myO = outstanding.filter(o=>o.name===s.name); const ot = myO.reduce((sum,o)=>sum+o.amount,0); const months = myP.map(p=>{const m=p.refMonth.match(/\/(\d+)/);return m?parseInt(m[1]):null;}).filter(m=>m!==null).sort((a,b)=>a-b); const ms = months.length>0?months.join(', '):'-'; const rd = getDayNameFromDate(s.createdAt); const rc = s.absent?'absent-row':''; return `<tr class="${rc}" onclick="selectRow(this,60000)"><td style="color:var(--primary);font-weight:900;">${i+1}</td><td style="font-weight:800;font-size:1.1rem;${s.absent?'color:var(--danger);':''}">${s.name}</td><td><div style="display:flex;flex-direction:column;align-items:center;gap:4px;"><span style="font-weight:700;">${s.createdAt}</span><span style="color:var(--primary);font-size:0.85rem;background:var(--bg);padding:3px 10px;border-radius:15px;">${rd}</span></div></td><td>${ms!=='-'?`<span style="background:linear-gradient(135deg,#dcfce7,#bbf7d0);color:#166534;padding:8px 15px;border-radius:10px;font-weight:900;">${ms}</span>`:'<span style="color:var(--text-light);">-</span>'}</td><td style="color:var(--accent);font-weight:900;font-size:1.1rem;">${ot>0?`${ot.toLocaleString('ar-EG')} ج`:'-'}</td><td><div class="absent-toggle ${s.absent?'is-absent':''}" onclick="event.stopPropagation();togAbs(${s.id},${s.absent})" title="${s.absent?'اضغط لجعل الطالب حاضراً':'اضغط لجعل الطالب غائباً'}">${s.absent?'<i class="fas fa-user-slash"></i>':'<i class="fas fa-user-check"></i>'}</div></td><td><button class="btn-icon btn-view" onclick="event.stopPropagation();showHist('${s.name}')"><i class="fas fa-eye"></i></button></td><td><button class="btn-icon btn-del" onclick="event.stopPropagation();delItem('st',${s.id})"><i class="fas fa-trash"></i></button></td></tr>`; }).join(''); }
    updateQuickStats();
};

function updateQuickStats() { const el = (id,v) => { const e = document.getElementById(id); if (e) e.textContent = v; }; el('quick-total', students.length); el('quick-present', students.filter(s=>!s.absent).length); el('quick-absent', students.filter(s=>s.absent).length); el('quick-outstanding', [...new Set(outstanding.map(o=>o.name))].length); }

// ==================== 18. صفحة الشهور ====================
function setMonthFilter(filter) { currentMonthFilter = filter; document.querySelectorAll('.month-filter-btn').forEach(btn => { btn.classList.remove('active'); if (btn.getAttribute('data-filter') === filter) btn.classList.add('active'); }); renderEnhancedMonthsTracker(); }

function renderEnhancedMonthsTracker() {
    const yearSelect = document.getElementById('track-year'), monthSelect = document.getElementById('track-month-specific');
    if (!yearSelect || !monthSelect) return;
    const year = parseInt(yearSelect.value), month = parseInt(monthSelect.value);
    if (!year || !month) return;
    const mn = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
    const targetMonth = `${mn[month-1]}/${month} | ${year}`;
    let totalStudents = 0, paidStudents = 0, unpaidStudents = 0, totalRevenue = 0;
    let filteredStudents = [...students];
    if (currentMonthFilter === 'paid') filteredStudents = students.filter(s => payments.some(p => p.name === s.name && p.refMonth === targetMonth));
    else if (currentMonthFilter === 'unpaid') filteredStudents = students.filter(s => !payments.some(p => p.name === s.name && p.refMonth === targetMonth));
    const cc = document.getElementById('students-cards-container'); if (!cc) return; cc.innerHTML = '';
    filteredStudents.forEach((student, index) => {
        const payment = payments.find(p => p.name === student.name && p.refMonth === targetMonth);
        const isPaid = !!payment, paymentAmount = payment ? payment.amount : 0;
        totalStudents++; if (isPaid) { paidStudents++; totalRevenue += paymentAmount; } else unpaidStudents++;
        const card = document.createElement('div'); card.className = 'student-card-month'; card.setAttribute('onclick', 'selectCard(this,60000)');
        card.innerHTML = `<div class="student-card-header"><div class="student-card-number">${index+1}</div><div class="student-card-name">${student.name}</div><div class="student-card-status ${isPaid?'paid':'unpaid'}"><i class="fas ${isPaid?'fa-check':'fa-times'}"></i></div></div><div class="student-card-details"><span class="student-card-month-info">${targetMonth}</span>${isPaid?`<span class="student-card-amount">${paymentAmount.toLocaleString('ar-EG')} ج</span>`:`<span style="color:#ef4444;font-weight:700;">غير مدفوع</span>`}</div>`;
        cc.appendChild(card);
    });
    const el = (id,v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    el('summary-total', totalStudents); el('summary-paid', paidStudents); el('summary-unpaid', unpaidStudents); el('summary-amount', totalRevenue.toLocaleString('ar-EG') + ' ج');
}

// ==================== 19. صفحة البيانات ====================
function updateDataPage() { const el = (id,v) => { const e = document.getElementById(id); if (e) e.textContent = v; }; el('data-students-count', students.length); el('data-payments-count', payments.length); el('data-outstanding-count', outstanding.length); el('data-absent-count', students.filter(s=>s.absent).length); updateBackupInfo(); }

function changePassword() {
    const current = document.getElementById('current-password')?.value, newPass = document.getElementById('new-password')?.value, confirmPass = document.getElementById('confirm-password')?.value;
    const resultDiv = document.getElementById('password-change-result'); if (!resultDiv) return;
    if (!current || !newPass || !confirmPass) { resultDiv.innerHTML = '<span style="color:#ef4444;">❌ جميع الحقول مطلوبة</span>'; return; }
    if (newPass !== confirmPass) { resultDiv.innerHTML = '<span style="color:#ef4444;">❌ الباسورد الجديد غير متطابق</span>'; return; }
    if (newPass.length !== 6 || !/^\d+$/.test(newPass)) { resultDiv.innerHTML = '<span style="color:#ef4444;">❌ الباسورد يجب أن يكون 6 أرقام</span>'; return; }
    if (btoa(current) !== localStorage.getItem(PASSWORD_KEY)) { resultDiv.innerHTML = '<span style="color:#ef4444;">❌ الباسورد الحالي غير صحيح</span>'; return; }
    localStorage.setItem(PASSWORD_KEY, btoa(newPass)); appPassword = btoa(newPass);
    resultDiv.innerHTML = '<span style="color:#10b981;">✅ تم تغيير الباسورد بنجاح</span>';
    document.getElementById('current-password').value = ''; document.getElementById('new-password').value = ''; document.getElementById('confirm-password').value = '';
    setTimeout(() => resultDiv.innerHTML = '', 3000);
}

function removePassword() {
    if (confirm("⚠️ هل أنت متأكد من إلغاء الباسورد؟")) {
        localStorage.removeItem(PASSWORD_KEY); appPassword = null;
        const rd = document.getElementById('password-change-result');
        if (rd) { rd.innerHTML = '<span style="color:#f59e0b;">⚠️ تم إلغاء الباسورد.</span>'; setTimeout(() => rd.innerHTML = '', 5000); }
    }
}

// ==================== 20-21. النسخ الاحتياطي و Telegram ====================
async function loadBackupSettings() { try { const s = await db.settings.toArray(); const le = s.find(s=>s.key==='autoBackupLocalEnabled')?.value||'false'; const te = s.find(s=>s.key==='autoBackupTelegramEnabled')?.value||'false'; const abl = document.getElementById('auto-backup-local'); const abt = document.getElementById('auto-backup-telegram'); if (abl) abl.checked = le==='true'; if (abt) abt.checked = te==='true'; const lbd = document.getElementById('local-backup-details'); const tbd = document.getElementById('telegram-backup-details'); if (lbd) lbd.style.display = le==='true'?'block':'none'; if (tbd) tbd.style.display = te==='true'?'block':'none'; updateBackupInfo(); } catch (e) { console.error("خطأ:", e); } }

async function saveBackupSetting(key, value) { try { await db.settings.put({ key, value }); } catch (e) {} }

window.toggleLocalAutoBackup = function() { const en = document.getElementById('auto-backup-local').checked; saveBackupSetting('autoBackupLocalEnabled', en.toString()); document.getElementById('local-backup-details').style.display = en ? 'block' : 'none'; startAutoBackupScheduler(); showToast(`النسخ التلقائي المحلي ${en?'مفعل':'معطل'}`, false, 'info'); };
window.toggleTelegramAutoBackup = function() { const en = document.getElementById('auto-backup-telegram').checked; saveBackupSetting('autoBackupTelegramEnabled', en.toString()); document.getElementById('telegram-backup-details').style.display = en ? 'block' : 'none'; startAutoBackupScheduler(); showToast(`النسخ التلقائي على Telegram ${en?'مفعل':'معطل'}`, false, 'info'); };
window.updateBackupSettings = function() { const f = document.getElementById('backup-frequency-local')?.value; const d = document.getElementById('backup-day-local')?.value; const t = document.getElementById('backup-time-local')?.value; if (f) saveBackupSetting('backupFrequency', f); if (d) saveBackupSetting('backupDay', d); if (t) saveBackupSetting('backupTime', t); startAutoBackupScheduler(); showToast("✅ تم حفظ إعدادات النسخ التلقائي", false, 'info'); };

function updateBackupInfo() {
    const lbl = localStorage.getItem('lastBackupLocal'), lbt = localStorage.getItem('lastBackupTelegram');
    const elL = document.getElementById('last-backup-local'), elT = document.getElementById('last-backup-telegram');
    if (elL) elL.textContent = lbl ? `المحلية: ${new Date(lbl).toLocaleString('ar-EG')}` : 'المحلية: لم يتم بعد';
    if (elT) elT.textContent = lbt ? `Telegram: ${new Date(lbt).toLocaleString('ar-EG')}` : 'Telegram: غير مفعل';
}

function startAutoBackupScheduler() { if (autoBackupInterval) clearInterval(autoBackupInterval); const le = document.getElementById('auto-backup-local')?.checked; const te = document.getElementById('auto-backup-telegram')?.checked; if (!le && !te) return; autoBackupInterval = setInterval(() => checkAutoBackup(), 60000); }

function checkAutoBackup() { const le = document.getElementById('auto-backup-local')?.checked; const te = document.getElementById('auto-backup-telegram')?.checked; const f = document.getElementById('backup-frequency-local')?.value; const d = parseInt(document.getElementById('backup-day-local')?.value||'0'); const t = document.getElementById('backup-time-local')?.value; if (!le && !te) return; if (!f || !t) return; const now = new Date(); const [th,tm] = t.split(':').map(Number); if (now.getHours() !== th || now.getMinutes() !== tm) return; let should = false; if (f === 'daily') should = true; else if (f === 'weekly' && now.getDay() === d) should = true; else if (f === 'monthly' && now.getDate() === 1) should = true; if (should) { const lb = localStorage.getItem('lastBackupLocal'); if (lb && (now - new Date(lb))/(1000*60*60) < 23) return; runAutoBackup(le, te); } }

async function runAutoBackup(le, te) { showLoading(true); try { const data = { students: await db.students.toArray(), payments: await db.payments.toArray(), outstanding: await db.outstanding.toArray(), backupDate: new Date().toISOString(), appName: "Ahmed Manager", appVersion: "2026" }; const json = JSON.stringify(data, null, 2); const now = new Date(); const fn = `Ahmed_Manager_Auto_Backup_${now.toISOString().slice(0,10)}_${now.toTimeString().slice(0,8).replace(/:/g,'-')}.json`; if (le) { await db.backups.add({ date: now.toISOString(), data: json, filename: fn, size: json.length }); localStorage.setItem('lastBackupLocal', now.toISOString()); } if (te && telegramConnected) { try { await backupToTelegramAuto(json, fn); localStorage.setItem('lastBackupTelegram', now.toISOString()); } catch(e) {} } showToast("✅ تم إجراء النسخ الاحتياطي التلقائي"); updateBackupInfo(); } catch (e) { showToast("❌ فشل النسخ الاحتياطي", true); } finally { showLoading(false); } }

async function loadTelegramSettings() { try { const config = await db.telegramConfig.toArray(); if (config.length > 0) { telegramBotToken = config[0].botToken||''; telegramChatId = config[0].chatId||''; telegramConnected = config[0].enabled||false; const bt = document.getElementById('telegram-bot-token'); const ci = document.getElementById('telegram-chat-id'); if (bt) bt.value = telegramBotToken; if (ci) ci.value = telegramChatId; updateTelegramStatus(); } } catch(e) {} }

async function saveTelegramSettings() { telegramBotToken = document.getElementById('telegram-bot-token')?.value.trim()||''; telegramChatId = document.getElementById('telegram-chat-id')?.value.trim()||''; try { await db.telegramConfig.clear(); await db.telegramConfig.add({ botToken: telegramBotToken, chatId: telegramChatId, enabled: telegramConnected, lastBackup: null }); showToast("✅ تم حفظ إعدادات Telegram", false, 'info'); } catch(e) { showToast("❌ خطأ في حفظ الإعدادات", true); } }

function updateTelegramStatus() { const si = document.getElementById('telegram-status-indicator'), st = document.getElementById('telegram-status-text'); if (!si || !st) return; if (telegramConnected && telegramBotToken && telegramChatId) { si.style.background = 'var(--success)'; st.textContent = 'متصل'; } else { si.style.background = 'var(--danger)'; st.textContent = 'غير متصل'; } }

window.configureTelegram = function() { const m = document.getElementById('telegram-config-modal'); if (m) m.style.display = 'flex'; };
window.closeTelegramConfigModal = function() { const m = document.getElementById('telegram-config-modal'); if (m) m.style.display = 'none'; };
window.testTelegramConnection = async function() { if (!telegramBotToken || !telegramChatId) { showToast("الرجاء إدخال Bot Token و Chat ID أولاً", true); return; } showLoading(true); try { const r = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({chat_id:telegramChatId,text:"🔗 *اختبار اتصال Ahmed Manager*\n\n✅ تم الاتصال بنجاح!",parse_mode:'Markdown'}) }); if (r.ok) { telegramConnected = true; await saveTelegramSettings(); updateTelegramStatus(); showToast("✅ تم الاتصال بـ Telegram بنجاح!"); } else throw new Error("فشل"); } catch(e) { showToast("❌ فشل الاتصال بـ Telegram", true); telegramConnected = false; updateTelegramStatus(); } finally { showLoading(false); } };

window.backupToTelegram = async function() { if (!telegramBotToken || !telegramChatId) { showToast("الرجاء إعداد Telegram أولاً", true); configureTelegram(); return; } if (!telegramConnected) { if (confirm("الاتصال غير مفعل. هل تريد اختبار الاتصال؟")) { await testTelegramConnection(); if (!telegramConnected) return; } else return; } showLoading(true); try { const bd = { students: await db.students.toArray(), payments: await db.payments.toArray(), outstanding: await db.outstanding.toArray(), backupDate: new Date().toISOString(), appVersion: 'Ahmed Manager 2026' }; const jd = JSON.stringify(bd,null,2); const now = new Date(); const fn = `Ahmed_Manager_Backup_${now.getFullYear()}-${(now.getMonth()+1).toString().padStart(2,'0')}-${now.getDate().toString().padStart(2,'0')}.json`; const blob = new Blob([jd],{type:'application/json'}); const fd = new FormData(); fd.append('chat_id',telegramChatId); fd.append('document',blob,fn); fd.append('caption',`📦 *نسخة احتياطية*\n📅 ${now.toLocaleString('ar-EG')}\n👨‍🎓 ${students.length} طالب\n💰 ${payments.length} عملية`); const r = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendDocument`,{method:'POST',body:fd}); if (r.ok) { const res = await r.json(); await db.backups.add({date:now.toISOString(),filename:fn,size:jd.length,telegramId:res.result.message_id}); localStorage.setItem('lastBackupTelegram',now.toISOString()); updateBackupInfo(); showToast("✅ تم رفع النسخة إلى Telegram!"); } else throw new Error("فشل"); } catch(e) { showToast("❌ فشل رفع النسخة", true); } finally { showLoading(false); } };

async function backupToTelegramAuto(jd, fn) { if (!telegramConnected || !telegramBotToken || !telegramChatId) return; const blob = new Blob([jd],{type:'application/json'}); const fd = new FormData(); fd.append('chat_id',telegramChatId); fd.append('document',blob,fn); fd.append('caption',`🔄 *نسخة تلقائية*\n📅 ${new Date().toLocaleString('ar-EG')}`); const r = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendDocument`,{method:'POST',body:fd}); if (!r.ok) throw new Error('Failed'); return await r.json(); }

window.restoreFromTelegram = async function() { showToast("جاري البحث عن النسخ...", false, 'info'); if (confirm("افتح Telegram وابحث عن ملف النسخة الاحتياطية ثم استخدم 'استعادة البيانات'.")) window.open('https://t.me/', '_blank'); };

// ==================== 22. النسخ الاحتياطي اليدوي ====================
window.backupDB = async () => { showLoading(true); try { const data = { students: await db.students.toArray(), payments: await db.payments.toArray(), outstanding: await db.outstanding.toArray(), backupDate: new Date().toISOString(), appName: "Ahmed Manager", appVersion: "2026" }; const json = JSON.stringify(data,null,2); const blob = new Blob([json],{type:'application/json'}); const url = URL.createObjectURL(blob); const now = new Date(); const fn = `Ahmed_Manager_Backup_${now.toISOString().slice(0,10)}_${now.toTimeString().slice(0,8).replace(/:/g,'-')}.json`; const a = document.createElement('a'); a.href = url; a.download = fn; document.body.appendChild(a); a.click(); document.body.removeChild(a); await db.backups.add({date:now.toISOString(),data:json,filename:fn,size:json.length}); localStorage.setItem('lastBackupLocal',now.toISOString()); setTimeout(()=>URL.revokeObjectURL(url),100); showToast(`✅ تم إنشاء النسخة: ${fn}`); updateBackupInfo(); } catch(e) { showToast("❌ خطأ في إنشاء النسخة", true); } finally { showLoading(false); } };

window.restoreDBWithMessages = (input) => { const file = input.files[0]; if (!file) return; if (!confirm(`⚠️ تحذير!\n\nسيتم استبدال جميع البيانات بالبيانات من:\n"${file.name}"\n\nهل أنت متأكد؟`)) { input.value = ''; return; } const reader = new FileReader(); reader.onload = async (e) => { showLoading(true); try { const data = JSON.parse(e.target.result); if (!data.students || !data.payments) throw new Error("ملف غير صالح"); await db.students.clear(); await db.payments.clear(); await db.outstanding.clear(); await db.students.bulkAdd(data.students); await db.payments.bulkAdd(data.payments); if (data.outstanding) await db.outstanding.bulkAdd(data.outstanding); await loadData(); showToast("✅ تمت استعادة البيانات بنجاح!"); } catch(e) { showToast(`❌ خطأ: ${e.message}`, true); } finally { showLoading(false); input.value = ''; } }; reader.onerror = () => { showToast("❌ خطأ في قراءة الملف", true); showLoading(false); input.value = ''; }; reader.readAsText(file); };

// ==================== 23. التصدير والاستيراد ====================
window.exportExcel = () => { try { const data = students.map(s => { const sp = payments.filter(p=>p.name===s.name); const so = outstanding.filter(o=>o.name===s.name); return {"الاسم":s.name,"تاريخ التسجيل":s.createdAt,"الغياب":s.absent?"غائب":"حاضر","عدد المدفوعات":sp.length,"إجمالي المدفوعات":sp.reduce((s,p)=>s+p.amount,0),"عدد البواقي":so.length,"إجمالي البواقي":so.reduce((s,o)=>s+o.amount,0)}; }); const ws = XLSX.utils.json_to_sheet(data); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "الطلاب"); XLSX.writeFile(wb, `طلاب_${new Date().toISOString().slice(0,10)}.xlsx`); showToast("✅ تم تصدير الملف"); } catch(e) { showToast("❌ خطأ في التصدير", true); } };

window.importData = (input) => { const file = input.files[0]; if (!file) return; const reader = new FileReader(); reader.onload = async (e) => { try { const wb = XLSX.read(e.target.result,{type:'binary'}); const ws = wb.Sheets[wb.SheetNames[0]]; const data = XLSX.utils.sheet_to_json(ws,{header:1}); let count = 0; const existingNames = new Set(students.map(s=>s.name)); const newStudents = []; for (let i=1;i<data.length;i++) { const name = data[i][0]?data[i][0].toString().trim():''; if (name && !existingNames.has(name)) { newStudents.push({name,createdAt:new Date().toISOString().slice(0,10),absent:0}); existingNames.add(name); count++; } } if (count>0) { await db.students.bulkAdd(newStudents); await loadData(); showToast(`✅ تم استيراد ${count} طالب`); } else showToast("⚠️ لم يتم استيراد أي طلاب", true); } catch(e) { showToast("❌ خطأ في الملف", true); } }; reader.onerror = () => showToast("❌ خطأ في قراءة الملف", true); reader.readAsBinaryString(file); input.value = ''; };

// ==================== 24. تحديث التطبيق ====================
window.refreshApplication = async function() {
    showLoading(true);
    try {
        await loadData();
        // FIX: line 3273 - safe gc call
        if (window.gc) window.gc();
        clearSelection();
        showToast("✅ تم تحديث التطبيق");
        setTimeout(() => alert("🔄 تم تحديث التطبيق بنجاح!"), 500);
    } catch (error) {
        console.error("خطأ في تحديث التطبيق:", error);
        showToast("❌ خطأ في التحديث", true);
    } finally { showLoading(false); }
};

// ==================== 25. إعادة ضبط مصنع ====================
window.factoryReset = async function() {
    // FIX: Complete factoryReset with try-catch-finally, table wipes, localStorage.clear(), reload
    const confirm1 = confirm("⚠️ تحذير!\n\nإعادة الضبط المصنع ستقوم بـ:\n1. حذف جميع الطلاب\n2. حذف جميع المدفوعات\n3. حذف جميع البواقي\n4. حذف جميع الإعدادات\n\nهل أنت متأكد؟");
    if (!confirm1) return;
    const confirm2 = confirm("⛔ التحذير النهائي!\nهذا الإجراء لا يمكن التراجع عنه!\n\nهل تريد المواصلة؟");
    if (!confirm2) return;
    const userInput = prompt("اكتب 'نعم' للمواصلة:");
    if (userInput !== 'نعم') { showToast("تم إلغاء إعادة الضبط", false, 'info'); return; }
    showLoading(true);
    try {
        await db.students.clear();
        await db.payments.clear();
        await db.outstanding.clear();
        await db.backups.clear();
        await db.settings.clear();
        await db.telegramConfig.clear();
        await db.notifications.clear();
        localStorage.clear();
        showToast("✅ تمت إعادة الضبط المصنع");
    } catch (error) {
        console.error("خطأ في إعادة الضبط:", error);
        showToast("❌ خطأ في إعادة الضبط", true);
    } finally {
        showLoading(false);
        window.location.reload();
    }
};

// ==================== 26. Toast ====================
function showToast(message, isError = false, type = 'success') {
    const toast = document.getElementById('toast'), msg = document.getElementById('t-msg');
    if (!toast || !msg) return;
    const icon = toast.querySelector('i');
    msg.textContent = message;
    const icons = { success: 'fa-check-circle', error: 'fa-times-circle', warning: 'fa-exclamation-triangle', info: 'fa-info-circle', primary: 'fa-check-circle' };
    if (icon) icon.className = 'fas ' + (icons[type] || icons.success);
    toast.className = isError ? 'show error' : 'show ' + type;
    setTimeout(() => { toast.classList.add('hide'); setTimeout(() => toast.classList.remove('show','hide','error','warning','info','primary'), 300); }, 3000);
}

// ==================== 27. تنظيف ====================
window.addEventListener('beforeunload', () => {
    if (autoRefreshInterval) clearInterval(autoRefreshInterval);
    if (liveClockInterval) clearInterval(liveClockInterval);
    if (autoBackupInterval) clearInterval(autoBackupInterval);
    if (rowSelectionTimeout) clearTimeout(rowSelectionTimeout);
    if (payDateAutoInterval) clearInterval(payDateAutoInterval);
});

// ==================== 28. Service Worker ====================
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(reg => console.log('✅ Service Worker registered', reg.scope))
            .catch(err => console.log('❌ SW failed', err));
    });
}

// ==================== 29. JS Bridge (Flutter/PWA Native) ====================
// Bridge for HTML ↔ PWA native code communication
window.AhmedManagerBridge = {
    sendToNative: function(action, data) {
        // For Flutter WebView: window.flutter_inappwebview.callHandler
        if (window.flutter_inappwebview) {
            window.flutter_inappwebview.callHandler('AhmedManager', JSON.stringify({ action, data }));
        }
        // For Android WebView: window.AhmedManagerChannel
        if (window.AhmedManagerChannel) {
            window.AhmedManagerChannel.postMessage(JSON.stringify({ action, data }));
        }
        // For generic postMessage
        if (window.parent !== window) {
            window.parent.postMessage(JSON.stringify({ action, data }), '*');
        }
    },
    receiveFromNative: function(callback) {
        window.addEventListener('message', (event) => {
            try { const data = JSON.parse(event.data); callback(data); } catch(e) {}
        });
    }
};
