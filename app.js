/* ============================================================
   FitExp — application logic
   Vanilla JS · zero deps · localStorage persistence
   ============================================================ */
(() => {
  'use strict';

  /* ----------------------------------------------------------
     Utilities
     ---------------------------------------------------------- */
  const $  = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  const todayKey = (d = new Date()) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const fmtDateLong = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' });
  };
  const fmtDateShort = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  };
  const dayDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
  const haptic = (ms = 8) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };

  /* ----------------------------------------------------------
     State + persistence
     ---------------------------------------------------------- */
  const KEY = 'fitexp.v1';
  const defaultState = () => ({
    workouts: [
      {
        id: uid(),
        name: 'День A — Грудь и трицепс',
        exercises: [
          { id: uid(), name: 'Жим штанги лёжа', sets: 4, reps: 8,  weight: 60 },
          { id: uid(), name: 'Жим гантелей на наклонной', sets: 3, reps: 10, weight: 24 },
          { id: uid(), name: 'Отжимания на брусьях',     sets: 3, reps: 12, weight: 0  },
          { id: uid(), name: 'Французский жим',          sets: 3, reps: 12, weight: 20 }
        ]
      }
    ],
    sessions: {},     // { 'YYYY-MM-DD': { workoutId, completed: { exId: [bool,...] } } }
    calories: {},     // { 'YYYY-MM-DD': number }
    activeWorkoutId: null,
    statsRange: 7
  });

  let state = load();
  if (!state.activeWorkoutId && state.workouts[0]) state.activeWorkoutId = state.workouts[0].id;

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed);
    } catch (_) { return defaultState(); }
  }
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
    }, 120);
  }

  /* ----------------------------------------------------------
     Toast
     ---------------------------------------------------------- */
  const toastEl = $('#toast');
  let toastTimer = null;
  function toast(msg, kind = '') {
    toastEl.textContent = msg;
    toastEl.className = 'toast' + (kind ? ' ' + kind : '');
    toastEl.hidden = false;
    requestAnimationFrame(() => toastEl.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
      setTimeout(() => { toastEl.hidden = true; }, 280);
    }, 1800);
  }

  /* ----------------------------------------------------------
     Sheet (modal bottom sheet)
     ---------------------------------------------------------- */
  const sheet      = $('#sheet');
  const sheetBack  = $('#sheetBackdrop');
  const sheetTitle = $('#sheetTitle');
  const sheetBody  = $('#sheetBody');
  const sheetClose = $('#sheetClose');

  function openSheet(title, html) {
    sheetTitle.textContent = title;
    sheetBody.innerHTML = html;
    sheetBack.hidden = false;
    sheet.hidden = false;
    requestAnimationFrame(() => {
      sheetBack.classList.add('show');
      sheet.classList.add('show');
    });
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    sheetBack.classList.remove('show');
    sheet.classList.remove('show');
    setTimeout(() => {
      sheetBack.hidden = true;
      sheet.hidden = true;
      sheetBody.innerHTML = '';
      document.body.style.overflow = '';
    }, 320);
  }
  sheetClose.addEventListener('click', closeSheet);
  sheetBack.addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

  // basic swipe-to-dismiss on the sheet handle
  let touchStartY = null, touchDelta = 0;
  sheet.addEventListener('touchstart', (e) => {
    if (sheet.scrollTop > 0) return;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (touchStartY == null) return;
    touchDelta = e.touches[0].clientY - touchStartY;
    if (touchDelta > 0) sheet.style.transform = `translateY(${touchDelta}px)`;
  }, { passive: true });
  sheet.addEventListener('touchend', () => {
    if (touchStartY == null) return;
    sheet.style.transform = '';
    if (touchDelta > 110) closeSheet();
    touchStartY = null; touchDelta = 0;
  });

  /* ----------------------------------------------------------
     Router (4 tabs)
     ---------------------------------------------------------- */
  const views = {
    today:    $('.view-today'),
    workouts: $('.view-workouts'),
    calories: $('.view-calories'),
    stats:    $('.view-stats')
  };
  const tabBtns = $$('.tab');
  const fab = $('#fab');
  const topSub = $('#topSub');
  const subTitles = { today: 'Сегодня', workouts: 'Программа', calories: 'Калории', stats: 'Статистика' };

  let currentView = 'today';
  function go(view) {
    if (!views[view]) view = 'today';
    if (view === currentView) return;
    Object.entries(views).forEach(([k, el]) => el.classList.toggle('active', k === view));
    tabBtns.forEach(b => {
      const on = b.dataset.view === view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    topSub.textContent = subTitles[view];
    currentView = view;
    fab.classList.toggle('hidden', view !== 'workouts');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (view === 'today')    renderToday();
    if (view === 'workouts') renderWorkouts();
    if (view === 'calories') renderCalories();
    if (view === 'stats')    renderStats();
  }

  tabBtns.forEach(b => b.addEventListener('click', () => { haptic(6); go(b.dataset.view); }));
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-goto]');
    if (t) { haptic(6); go(t.dataset.goto); }
  });

  /* ----------------------------------------------------------
     Inject SVG gradient defs (used by progress ring)
     ---------------------------------------------------------- */
  (function injectDefs() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', 0); svg.setAttribute('height', 0);
    svg.style.position = 'absolute';
    svg.innerHTML = `
      <defs>
        <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#a78bfa"/>
          <stop offset="50%" stop-color="#818cf8"/>
          <stop offset="100%" stop-color="#6366f1"/>
        </linearGradient>
      </defs>`;
    document.body.appendChild(svg);
  })();

  /* ============================================================
     TODAY view
     ============================================================ */
  function getTodaySession() {
    const k = todayKey();
    if (!state.sessions[k]) {
      const wId = state.activeWorkoutId || (state.workouts[0] && state.workouts[0].id);
      if (!wId) return null;
      state.sessions[k] = { workoutId: wId, completed: {} };
      save();
    }
    // ensure workout still exists; else fall back
    const sess = state.sessions[k];
    if (!state.workouts.find(w => w.id === sess.workoutId)) {
      sess.workoutId = state.workouts[0] ? state.workouts[0].id : null;
    }
    return sess;
  }

  function renderToday() {
    const k = todayKey();
    $('#todayDate').textContent = fmtDateLong(k);

    const sel = $('#todayWorkoutSelect');
    const empty = $('#execEmpty');
    const list = $('#execList');

    if (state.workouts.length === 0) {
      empty.hidden = false;
      list.innerHTML = '';
      sel.innerHTML = '';
      sel.style.display = 'none';
      updateRing(0); updateHeroStats(0, 0, 0);
      return;
    }
    empty.hidden = true;
    sel.style.display = '';

    const sess = getTodaySession();
    sel.innerHTML = state.workouts.map(w =>
      `<option value="${w.id}" ${w.id === sess.workoutId ? 'selected' : ''}>${escapeHtml(w.name)}</option>`
    ).join('');
    sel.onchange = () => {
      sess.workoutId = sel.value;
      sess.completed = {};
      save();
      renderToday();
    };

    const w = state.workouts.find(x => x.id === sess.workoutId);
    if (!w || w.exercises.length === 0) {
      list.innerHTML = `<li class="empty" style="margin-top:0">
        <div class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <path d="M14 2v6h6"/>
            <path d="M12 18v-6"/>
            <path d="M9 15h6"/>
          </svg>
        </div>
        <h3>В тренировке нет упражнений</h3>
        <p>Добавьте упражнения во вкладке «Программа».</p>
        <button class="btn primary" data-goto="workouts">Перейти к программе</button>
      </li>`;
      updateRing(0); updateHeroStats(0, 0, 0);
      return;
    }

    let totalSets = 0, doneSets = 0, volume = 0;
    list.innerHTML = w.exercises.map(ex => {
      const arr = (sess.completed[ex.id] ||= new Array(ex.sets).fill(false));
      // resize array if sets changed
      if (arr.length !== ex.sets) {
        const next = new Array(ex.sets).fill(false);
        for (let i = 0; i < Math.min(arr.length, ex.sets); i++) next[i] = arr[i];
        sess.completed[ex.id] = next;
      }
      const cur = sess.completed[ex.id];
      const done = cur.filter(Boolean).length;
      totalSets += ex.sets;
      doneSets += done;
      volume += done * ex.reps * ex.weight;
      const isDone = done === ex.sets;
      return `
        <li class="exec-card ${isDone ? 'complete' : ''}" data-ex="${ex.id}">
          <div class="exec-head">
            <div>
              <div class="exec-name">${escapeHtml(ex.name)}</div>
              <div class="exec-meta">${ex.sets}×${ex.reps}${ex.weight ? ` · ${ex.weight} кг` : ''}</div>
            </div>
            <div class="exec-progress">${done}/${ex.sets}</div>
          </div>
          ${cur.map((on, i) => `
            <div class="set-row">
              <div class="set-num">Подход ${i + 1}</div>
              <div class="set-info">${ex.reps} повт.${ex.weight ? ` · ${ex.weight} кг` : ''}</div>
              <button class="check ${on ? 'on' : ''}" data-ex="${ex.id}" data-set="${i}" aria-pressed="${on}" aria-label="Отметить подход ${i + 1}">
                <svg viewBox="0 0 24 24" fill="none"><path d="M5 12l4 4L19 7" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
            </div>`).join('')}
        </li>`;
    }).join('');

    // bind set checks
    list.querySelectorAll('.check').forEach(btn => {
      btn.addEventListener('click', () => {
        const exId = btn.dataset.ex;
        const idx = +btn.dataset.set;
        const arr = sess.completed[exId];
        arr[idx] = !arr[idx];
        save();
        haptic(arr[idx] ? 14 : 6);
        renderToday();
      });
    });

    const pct = totalSets ? Math.round(doneSets / totalSets * 100) : 0;
    updateRing(pct);
    updateHeroStats(doneSets, totalSets, volume);
  }

  function updateHeroStats(done, total, volume) {
    $('#todayDoneSets').textContent = done;
    $('#todayTotalSets').textContent = total;
    $('#todayVolume').textContent = formatNumber(volume);
  }
  function updateRing(pct) {
    const ring = $('#todayRing');
    const C = 2 * Math.PI * 27;
    ring.style.strokeDasharray = C;
    ring.style.strokeDashoffset = C * (1 - pct / 100);
    $('#todayPercent').textContent = pct + '%';
  }
  function formatNumber(n) {
    return Number(n).toLocaleString('ru-RU');
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  /* ============================================================
     WORKOUTS view (constructor)
     ============================================================ */
  function renderWorkouts() {
    const tabsEl = $('#workoutTabs');
    const listEl = $('#exerList');
    const empty = $('#workoutsEmpty');

    if (state.workouts.length === 0) {
      tabsEl.innerHTML = '';
      listEl.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    if (!state.workouts.find(w => w.id === state.activeWorkoutId)) {
      state.activeWorkoutId = state.workouts[0].id;
      save();
    }

    tabsEl.innerHTML = state.workouts.map(w => `
      <button class="workout-tab ${w.id === state.activeWorkoutId ? 'active' : ''}" data-w="${w.id}">
        <span class="dot"></span>
        <span>${escapeHtml(w.name)}</span>
        <span class="more" data-edit-w="${w.id}" aria-label="Изменить">
          <svg viewBox="0 0 24 24" width="14" height="14"><path d="M4 20h4l10-10-4-4L4 16v4z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/></svg>
        </span>
      </button>
    `).join('') + `
      <button class="workout-tab add" id="addWorkoutBtn">
        <svg viewBox="0 0 24 24" width="14" height="14"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
        Новая
      </button>`;

    tabsEl.querySelectorAll('.workout-tab[data-w]').forEach(t => {
      t.addEventListener('click', (e) => {
        if (e.target.closest('[data-edit-w]')) return;
        haptic(6);
        state.activeWorkoutId = t.dataset.w;
        save();
        renderWorkouts();
      });
    });
    tabsEl.querySelectorAll('[data-edit-w]').forEach(b => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        openWorkoutSheet(b.dataset.editW);
      });
    });
    $('#addWorkoutBtn').addEventListener('click', () => openWorkoutSheet());

    const w = state.workouts.find(x => x.id === state.activeWorkoutId);
    if (!w.exercises.length) {
      listEl.innerHTML = `<li class="empty" style="margin-top:8px">
        <div class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <path d="M14 2v6h6"/>
            <path d="M12 18v-6"/>
            <path d="M9 15h6"/>
          </svg>
        </div>
        <h3>Нет упражнений</h3>
        <p>Нажмите «+», чтобы добавить первое упражнение.</p>
        <button class="btn primary" id="addFirstEx">Добавить упражнение</button>
      </li>`;
      $('#addFirstEx').addEventListener('click', () => openExerciseSheet());
      return;
    }

    listEl.innerHTML = w.exercises.map(ex => `
      <li class="exer-item" data-ex="${ex.id}">
        <div>
          <div class="ex-name">${escapeHtml(ex.name)}</div>
          <div class="ex-meta">
            <span><b>${ex.sets}</b> подх.</span>
            <span><b>${ex.reps}</b> повт.</span>
            ${ex.weight ? `<span><b>${ex.weight}</b> кг</span>` : '<span>с собств. весом</span>'}
          </div>
        </div>
        <div class="row-actions">
          <button class="edit" data-edit="${ex.id}" aria-label="Редактировать">
            <svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 20h4l10-10-4-4L4 16v4z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/></svg>
          </button>
          <button class="del" data-del="${ex.id}" aria-label="Удалить">
            <svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 7h14M10 7V5h4v2m-7 0v12a2 2 0 002 2h6a2 2 0 002-2V7" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>
          </button>
        </div>
      </li>
    `).join('');

    listEl.querySelectorAll('[data-edit]').forEach(b =>
      b.addEventListener('click', () => openExerciseSheet(b.dataset.edit)));
    listEl.querySelectorAll('[data-del]').forEach(b =>
      b.addEventListener('click', () => deleteExercise(b.dataset.del)));
  }

  /* ---------- Workout (program) sheet ---------- */
  function openWorkoutSheet(id = null) {
    const w = id ? state.workouts.find(x => x.id === id) : null;
    const title = w ? 'Редактировать тренировку' : 'Новая тренировка';
    openSheet(title, `
      <form id="workoutForm" autocomplete="off">
        <div class="field">
          <label for="wName">Название</label>
          <input id="wName" type="text" required maxlength="48" placeholder="Например: День ног"
                 value="${w ? escapeHtml(w.name) : ''}" />
        </div>
        <div class="sheet-actions">
          ${w ? `<button type="button" class="btn danger" id="wDelete">Удалить</button>` : ''}
          <button type="submit" class="btn primary ${w ? '' : 'full'}">${w ? 'Сохранить' : 'Создать'}</button>
        </div>
      </form>
    `);
    const input = $('#wName'); setTimeout(() => input.focus(), 320);
    $('#workoutForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return toast('Введите название', 'error');
      if (w) { w.name = name; toast('Тренировка обновлена', 'success'); }
      else {
        const nw = { id: uid(), name, exercises: [] };
        state.workouts.push(nw);
        state.activeWorkoutId = nw.id;
        toast('Тренировка создана', 'success');
      }
      save(); closeSheet(); renderWorkouts();
    });
    if (w) {
      $('#wDelete').addEventListener('click', () => {
        if (!confirm(`Удалить тренировку «${w.name}» со всеми упражнениями?`)) return;
        state.workouts = state.workouts.filter(x => x.id !== w.id);
        if (state.activeWorkoutId === w.id) state.activeWorkoutId = state.workouts[0]?.id || null;
        // clean sessions referencing it
        Object.keys(state.sessions).forEach(k => {
          if (state.sessions[k].workoutId === w.id) delete state.sessions[k];
        });
        save(); closeSheet(); renderWorkouts(); toast('Удалено');
      });
    }
  }

  /* ---------- Exercise sheet ---------- */
  function openExerciseSheet(id = null) {
    const w = state.workouts.find(x => x.id === state.activeWorkoutId);
    if (!w) return;
    const ex = id ? w.exercises.find(e => e.id === id) : null;
    const title = ex ? 'Редактировать упражнение' : 'Новое упражнение';
    openSheet(title, `
      <form id="exForm" autocomplete="off">
        <div class="field">
          <label for="exName">Название</label>
          <input id="exName" type="text" required maxlength="48"
                 placeholder="Например: Жим лёжа"
                 value="${ex ? escapeHtml(ex.name) : ''}" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="exSets">Подходы</label>
            <input id="exSets" type="number" inputmode="numeric" min="1" max="20" required value="${ex ? ex.sets : 3}" />
          </div>
          <div class="field">
            <label for="exReps">Повторы</label>
            <input id="exReps" type="number" inputmode="numeric" min="1" max="100" required value="${ex ? ex.reps : 10}" />
          </div>
          <div class="field">
            <label for="exWeight">Вес, кг</label>
            <input id="exWeight" type="number" inputmode="decimal" step="0.5" min="0" max="500" value="${ex ? ex.weight : 0}" />
          </div>
        </div>
        <div class="sheet-actions">
          ${ex ? `<button type="button" class="btn danger" id="exDelete">Удалить</button>` : ''}
          <button type="submit" class="btn primary ${ex ? '' : 'full'}">${ex ? 'Сохранить' : 'Добавить'}</button>
        </div>
      </form>
    `);
    setTimeout(() => $('#exName').focus(), 320);
    $('#exForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#exName').value.trim();
      const sets = clamp(parseInt($('#exSets').value, 10) || 1, 1, 20);
      const reps = clamp(parseInt($('#exReps').value, 10) || 1, 1, 100);
      const weight = clamp(parseFloat($('#exWeight').value) || 0, 0, 500);
      if (!name) return toast('Введите название', 'error');
      if (ex) {
        Object.assign(ex, { name, sets, reps, weight });
        toast('Упражнение обновлено', 'success');
      } else {
        w.exercises.push({ id: uid(), name, sets, reps, weight });
        toast('Упражнение добавлено', 'success');
      }
      save(); closeSheet(); renderWorkouts();
    });
    if (ex) $('#exDelete').addEventListener('click', () => { closeSheet(); deleteExercise(ex.id); });
  }

  function deleteExercise(id) {
    const w = state.workouts.find(x => x.id === state.activeWorkoutId);
    const ex = w && w.exercises.find(e => e.id === id);
    if (!ex) return;
    if (!confirm(`Удалить упражнение «${ex.name}»?`)) return;
    w.exercises = w.exercises.filter(e => e.id !== id);
    // clean session entries
    Object.values(state.sessions).forEach(s => { if (s.completed) delete s.completed[id]; });
    save(); renderWorkouts(); toast('Удалено');
  }

  $('#emptyAddWorkout').addEventListener('click', () => openWorkoutSheet());
  fab.addEventListener('click', () => {
    if (currentView !== 'workouts') return;
    haptic(8);
    if (state.workouts.length === 0) openWorkoutSheet();
    else openExerciseSheet();
  });

  /* ============================================================
     CALORIES view
     ============================================================ */
  function renderCalories() {
    const k = todayKey();
    $('#calDate').textContent = fmtDateLong(k);
    const input = $('#calInput');
    const cur = state.calories[k] || 0;
    input.value = cur || '';

    // bind input (debounced save)
    input.oninput = () => {
      const v = clamp(parseInt(input.value, 10) || 0, 0, 20000);
      if (v > 0) state.calories[k] = v;
      else delete state.calories[k];
      save();
      updateCalSummary();
    };

    // quick chips
    $$('.cal-quick .chip').forEach(c => {
      c.onclick = () => {
        haptic(6);
        const op = c.dataset.add;
        if (op === 'reset') { input.value = ''; delete state.calories[k]; }
        else {
          const cur2 = state.calories[k] || 0;
          const nv = clamp(cur2 + parseInt(op, 10), 0, 20000);
          input.value = nv || '';
          if (nv > 0) state.calories[k] = nv; else delete state.calories[k];
        }
        save();
        updateCalSummary();
      };
    });

    updateCalSummary();
    renderCalHistory();
  }
  function updateCalSummary() {
    const today = new Date();
    let sum = 0, n = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(today); d.setDate(d.getDate() - i);
      const v = state.calories[todayKey(d)];
      if (v) { sum += v; n++; }
    }
    $('#calWeekAvg').textContent = n ? Math.round(sum / n) : 0;
    $('#cal30').textContent = Object.keys(state.calories).length;
  }
  function renderCalHistory() {
    const list = $('#calHistory');
    const entries = Object.entries(state.calories)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 30);
    if (!entries.length) {
      list.innerHTML = `<li class="empty" style="margin-top:0">
        <div class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>
          </svg>
        </div>
        <h3>Истории пока нет</h3>
        <p>Начните вводить калории — здесь появятся записи.</p>
      </li>`;
      return;
    }
    const avg = entries.reduce((a, [, v]) => a + v, 0) / entries.length;
    list.innerHTML = entries.map(([date, v]) => {
      const cls = v > avg * 1.1 ? 'high' : (v < avg * 0.9 ? 'low' : '');
      return `<li>
        <span class="d">${fmtDateShort(date)}</span>
        <span class="v ${cls}">${formatNumber(v)} ккал</span>
      </li>`;
    }).join('');
  }

  /* ============================================================
     STATS view
     ============================================================ */
  function totalsForRange(days) {
    const today = new Date();
    const out = []; // [{ date, key, volume, kcal, sessions }]
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today); d.setDate(d.getDate() - i);
      const key = todayKey(d);
      const sess = state.sessions[key];
      let volume = 0, hasSession = 0;
      if (sess) {
        const w = state.workouts.find(x => x.id === sess.workoutId);
        if (w) {
          let anyDone = false;
          for (const ex of w.exercises) {
            const arr = sess.completed[ex.id] || [];
            const done = arr.filter(Boolean).length;
            if (done > 0) anyDone = true;
            volume += done * ex.reps * ex.weight;
          }
          if (anyDone) hasSession = 1;
        }
      }
      out.push({ key, date: d, volume, kcal: state.calories[key] || 0, sessions: hasSession });
    }
    return out;
  }

  function computeStreak() {
    let streak = 0;
    const today = new Date();
    for (let i = 0; i < 365; i++) {
      const d = new Date(today); d.setDate(d.getDate() - i);
      const sess = state.sessions[todayKey(d)];
      let any = false;
      if (sess) {
        const w = state.workouts.find(x => x.id === sess.workoutId);
        if (w) for (const ex of w.exercises) {
          if ((sess.completed[ex.id] || []).some(Boolean)) { any = true; break; }
        }
      }
      if (any) streak++;
      else if (i === 0) continue; // today not done yet — don't break the streak
      else break;
    }
    return streak;
  }

  function renderStats() {
    const range = state.statsRange || 7;
    $$('.range').forEach(r => r.classList.toggle('active', +r.dataset.range === range));
    $$('.range').forEach(r => r.onclick = () => {
      state.statsRange = +r.dataset.range;
      save(); renderStats();
    });

    const data = totalsForRange(range);
    const totalSessions = data.reduce((a, x) => a + x.sessions, 0);
    const totalVolume = data.reduce((a, x) => a + x.volume, 0);
    const kcalSeries = totalsForRange(14).map(x => x.kcal);
    const kcalNonZero = kcalSeries.filter(v => v > 0);
    const kcalAvg = kcalNonZero.length ? Math.round(kcalNonZero.reduce((a, b) => a + b, 0) / kcalNonZero.length) : 0;

    animateNumber($('#statSessions'), totalSessions);
    animateNumber($('#statStreak'), computeStreak());
    animateNumber($('#statVolume'), totalVolume);
    animateNumber($('#statKcalAvg'), kcalAvg);
    $('#streakNum').textContent = computeStreak();

    drawSpark($('#sparkSessions'), totalsForRange(14).map(x => x.sessions));
    drawBars($('#volumeChart'), data.map(x => x.volume), data.map(x => fmtDateShort(x.key)));
    drawBars($('#kcalChart'), kcalSeries, totalsForRange(14).map(x => fmtDateShort(x.key)), { warm: true });
    renderTopExercises();
  }

  function renderTopExercises() {
    const list = $('#topExercises');
    // aggregate volume per exercise name across all sessions
    const map = new Map();
    Object.values(state.sessions).forEach(sess => {
      const w = state.workouts.find(x => x.id === sess.workoutId);
      if (!w) return;
      w.exercises.forEach(ex => {
        const done = (sess.completed[ex.id] || []).filter(Boolean).length;
        const vol = done * ex.reps * ex.weight;
        if (vol > 0) map.set(ex.name, (map.get(ex.name) || 0) + vol);
      });
    });
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!entries.length) {
      list.innerHTML = `<div class="muted" style="text-align:center;padding:8px">Нет данных. Выполните хотя бы один подход.</div>`;
      return;
    }
    const max = entries[0][1];
    list.innerHTML = entries.map(([name, v]) => `
      <li class="bar-row">
        <span class="n">${escapeHtml(name)}</span>
        <span class="v">${formatNumber(v)} кг·повт</span>
        <div class="bar-track"><div class="bar-fill" style="width:${(v / max * 100).toFixed(1)}%"></div></div>
      </li>
    `).join('');
  }

  /* ----------------------------------------------------------
     Number animation
     ---------------------------------------------------------- */
  function animateNumber(el, target) {
    const start = parseInt((el.textContent + '').replace(/\D/g, ''), 10) || 0;
    const dur = 600; const t0 = performance.now();
    const step = (now) => {
      const t = clamp((now - t0) / dur, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = Math.round(start + (target - start) * eased);
      el.textContent = formatNumber(v);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ----------------------------------------------------------
     Canvas charts (hi-DPI)
     ---------------------------------------------------------- */
  function setupCanvas(canvas, h = 180) {
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5));
    const w = canvas.clientWidth || canvas.parentElement.clientWidth || 320;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function drawBars(canvas, values, labels, opts = {}) {
    const { ctx, w, h } = setupCanvas(canvas, 180);
    ctx.clearRect(0, 0, w, h);
    const padL = 8, padR = 8, padT = 18, padB = 22;
    const max = Math.max(1, ...values);
    const cw = w - padL - padR;
    const ch = h - padT - padB;
    const n = values.length;
    const gap = Math.max(2, Math.min(8, cw / n * 0.18));
    const bw = (cw - gap * (n - 1)) / n;

    // gradient fill
    const grad = ctx.createLinearGradient(0, padT, 0, padT + ch);
    if (opts.warm) {
      grad.addColorStop(0, 'rgba(251,191,36,0.95)');
      grad.addColorStop(1, 'rgba(249,115,22,0.55)');
    } else {
      grad.addColorStop(0, 'rgba(167,139,250,0.95)');
      grad.addColorStop(1, 'rgba(99,102,241,0.55)');
    }

    // y baseline grid (3 lines, subtle)
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = padT + (ch / 3) * i;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
    }

    // animate via internal timeline
    const t0 = performance.now();
    const dur = 700;
    const drawFrame = (now) => {
      const t = clamp((now - t0) / dur, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      ctx.clearRect(0, 0, w, h);
      // grid again
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      for (let i = 1; i <= 3; i++) {
        const y = padT + (ch / 3) * i;
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      }
      values.forEach((v, i) => {
        const fullH = (v / max) * ch;
        const barH = fullH * eased;
        const x = padL + i * (bw + gap);
        const y = padT + ch - barH;
        const r = Math.min(6, bw / 2);
        roundRect(ctx, x, y, bw, barH, r);
        ctx.fillStyle = v ? grad : 'rgba(255,255,255,0.04)';
        ctx.fill();
      });
      // x labels (sparse)
      ctx.fillStyle = 'rgba(180,180,200,0.55)';
      ctx.font = '10px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      const stride = Math.ceil(n / 6);
      labels.forEach((lab, i) => {
        if (i % stride !== 0 && i !== n - 1) return;
        const x = padL + i * (bw + gap) + bw / 2;
        ctx.fillText(lab, x, h - 6);
      });
      if (t < 1) requestAnimationFrame(drawFrame);
    };
    requestAnimationFrame(drawFrame);
  }

  function roundRect(ctx, x, y, w, h, r) {
    if (h <= 0) { ctx.beginPath(); return; }
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawSpark(host, values) {
    host.innerHTML = '';
    const canvas = document.createElement('canvas');
    host.appendChild(canvas);
    const { ctx, w, h } = setupCanvas(canvas, 28);
    const max = Math.max(1, ...values);
    const n = values.length;
    if (!n) return;
    const dx = w / (n - 1 || 1);
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#a78bfa'); grad.addColorStop(1, '#6366f1');
    ctx.strokeStyle = grad;
    ctx.beginPath();
    values.forEach((v, i) => {
      const x = i * dx;
      const y = h - 2 - (v / max) * (h - 4);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
    // fill
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    const fg = ctx.createLinearGradient(0, 0, 0, h);
    fg.addColorStop(0, 'rgba(167,139,250,0.25)'); fg.addColorStop(1, 'rgba(167,139,250,0)');
    ctx.fillStyle = fg; ctx.fill();
  }

  /* ----------------------------------------------------------
     Resize: redraw stats canvases
     ---------------------------------------------------------- */
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (currentView === 'stats') renderStats();
    }, 150);
  });

  /* ----------------------------------------------------------
     Service worker (best-effort, offline cache)
     ---------------------------------------------------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  /* ----------------------------------------------------------
     Initial render
     ---------------------------------------------------------- */
  fab.classList.add('hidden');
  renderToday();
  // pre-warm streak display
  $('#streakNum').textContent = computeStreak();
})();
