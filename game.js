/**
 * Ular Tangga – JavaScript Vanilla (MVP)
 * -------------------------------------
 * Cara menjalankan: buka index.html di browser modern. Tanpa build.
 * Struktur fungsi utama:
 *  - initBoard(), renderBoard(), renderTokens()
 *  - rollDice(), movePlayer(steps), applySnakeOrLadder(pos), nextTurn(), checkWin()
 *  - showToast(msg), openTutorial(), runGuidedTour(), playDemo()
 *  - openSettings(), buildPlayersConfig(), saveSettings(), loadSettings()
 * State global:
 *  state = { players:[{name,color,pos,stats}], turnIndex, rolling, firstRun, sounds, theme }
 * Catatan aturan:
 *  - Tepat 100 untuk menang; jika langkah melewati, pion tidak bergerak.
 *  - Angka 6 memberi giliran tambahan.
 * Aksesibilitas:
 *  - aria-live untuk dadu & notifikasi; tombol fokusable; shortcut: N (game baru), T (tutorial).
 */

// ====== KONFIGURASI ULAR & TANGGA ======
const LINKS = { 4:14, 9:31, 17:7, 20:38, 28:84, 40:59, 51:67, 54:34, 62:19, 63:81, 64:60, 71:91, 87:24, 93:73, 95:75, 99:78 };

// Warna token default maksimal 4 pemain
const DEFAULT_COLORS = ["#22d3ee", "#f472b6", "#a3e635", "#f97316"]; // cyan, pink, lime, orange

const els = {
  board: document.getElementById('board'),
  linksLayer: document.getElementById('linksLayer'),
  tokensLayer: document.getElementById('tokensLayer'),
  btnRoll: document.getElementById('btnRoll'),
  btnNew: document.getElementById('btnNew'),
  btnTutorial: document.getElementById('btnTutorial'),
  btnSettings: document.getElementById('btnSettings'),
  dice: document.getElementById('dice'),
  diceLive: document.getElementById('diceLive'),
  toast: document.getElementById('toast'),
  turnBox: document.getElementById('turnBox'),
  stats: document.getElementById('stats'),
  // dialogs
  dlgTutorial: document.getElementById('dlgTutorial'),
  dlgSettings: document.getElementById('dlgSettings'),
  settingsForm: document.getElementById('settingsForm'),
  playerCount: document.getElementById('playerCount'),
  playersConfig: document.getElementById('playersConfig'),
  soundToggle: document.getElementById('soundToggle'),
  themeToggle: document.getElementById('themeToggle'),
  // guided tour
  tourMask: document.getElementById('tourMask'),
  tourTip: document.getElementById('tourTip'),
  btnGuided: document.getElementById('btnGuided'),
  btnDemo: document.getElementById('btnDemo'),
};

const state = {
  players: [], // { name, color, pos, stats:{rolls, snakes, ladders} }
  turnIndex: 0,
  rolling: false,
  firstRun: true,
  sounds: true,
  theme: 'dark',
};

// ====== UTIL ======
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function rand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function speakLive(el, text) { el.textContent = text; }

// Suara sederhana via WebAudio (beep)
let audioCtx;
function beep(freq = 600, dur = 100) {
  if (!state.sounds) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.05, audioCtx.currentTime);
    o.connect(g); g.connect(audioCtx.destination);
    o.start();
    setTimeout(() => { o.stop(); }, dur);
  } catch {}
}

// Hitung koordinat (x,y) 0..9 dari nomor petak 1..100 dalam pola zig-zag
function indexToXY(n) {
  const idx = n - 1; // 0..99
  const row = Math.floor(idx / 10); // 0..9 dari bawah? kita buat (0 bawah)
  const colInRow = idx % 10;
  const y = 9 - row; // y=9 atas, 0 bawah → untuk layout visual dari bawah ke atas
  const isZig = row % 2 === 0; // baris 0 (bawah) kiri→kanan; baris 1 kanan→kiri
  const x = isZig ? colInRow : (9 - colInRow);
  return { x, y };
}

// Posisi CSS absolut token berdasarkan nomor petak
function tileCenterPercent(n) {
  const { x, y } = indexToXY(n);
  const step = 100 / 10; // 10 kolom/baris
  const left = (x + 0.5) * step; // pusat sel
  const top = (y + 0.5) * step;
  return { left: left + '%', top: top + '%' };
}

// Offset kecil agar beberapa token tidak menimpa
function tokenOffset(i, total) {
  const r = 10; // px
  const angle = (i / Math.max(1, total)) * Math.PI * 2;
  return { dx: Math.cos(angle) * r, dy: Math.sin(angle) * r };
}

// ====== BOARD RENDER ======
function initBoard() {
  els.board.innerHTML = '';
  for (let i = 100; i >= 1; i--) {
    // Kita buat grid dari 100→1 agar visual angka mengikuti posisi
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.setAttribute('role', 'gridcell');
    const num = document.createElement('span');
    num.className = 'cell__num';
    num.textContent = i;
    cell.appendChild(num);
    els.board.appendChild(cell);
  }
  drawLinks();
}

function drawLinks() {
  const svg = els.linksLayer; svg.innerHTML = '';
  const mkLine = (from, to, color) => {
    const a = indexToXY(from); const b = indexToXY(to);
    const step = 1000 / 10; // viewBox 1000x1000
    const x1 = (a.x + 0.5) * step, y1 = (a.y + 0.5) * step;
    const x2 = (b.x + 0.5) * step, y2 = (b.y + 0.5) * step;
    const line = document.createElementNS('http://www.w3.org/2000/svg','line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    line.setAttribute('stroke', color);
    line.setAttribute('stroke-width', 10);
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('opacity', .75);
    svg.appendChild(line);
  };
  for (const [fromStr, to] of Object.entries(LINKS)) {
    const from = Number(fromStr);
    const color = to > from ? '#22c55e' : '#ef4444'; // hijau tangga, merah ular
    mkLine(from, to, color);
  }
}

function renderBoard() {
  // angka sudah dirender oleh initBoard(); tidak ada re-render penuh
}

function renderTokens() {
  els.tokensLayer.innerHTML = '';
  // Kelompokkan pemain per tile untuk offset
  const groups = new Map();
  state.players.forEach((p, idx) => {
    const key = p.pos;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ p, idx });
  });

  state.players.forEach((p, idx) => {
    const t = document.createElement('div');
    t.className = 'token';
    t.style.background = p.color;
    t.textContent = (idx+1);

    const center = tileCenterPercent(Math.max(1, p.pos));
    const group = groups.get(p.pos) || [];
    const iInGroup = group.findIndex(g => g.idx === idx);
    const ofs = tokenOffset(iInGroup, group.length);

    t.style.left = `calc(${center.left} - 3.5% + ${ofs.dx}px)`; // 3.5% = half width (7%)
    t.style.top  = `calc(${center.top} - 3.5% + ${ofs.dy}px)`;

    t.setAttribute('aria-label', `${p.name} di petak ${p.pos}`);
    els.tokensLayer.appendChild(t);
  });
}

// ====== GAME STATE ======
function defaultPlayers(n = 2) {
  return Array.from({ length: n }).map((_, i) => ({
    name: `Pemain ${i+1}`,
    color: DEFAULT_COLORS[i % DEFAULT_COLORS.length],
    pos: 1,
    stats: { rolls:0, snakes:0, ladders:0 }
  }));
}

function newGame(opts = {}) {
  const n = Math.min(4, Math.max(1, Number(opts.count ?? 2)));
  state.players = opts.players ?? defaultPlayers(n);
  state.turnIndex = 0;
  state.rolling = false;
  renderTokens();
  updateHUD();
  showToast('Game baru dimulai. Selamat bermain!');
}

function updateHUD() {
  const p = state.players[state.turnIndex];
  els.turnBox.innerHTML = '';
  const dot = document.createElement('span');
  dot.className = 'turn-dot';
  dot.style.background = p.color;
  const name = document.createElement('span');
  name.textContent = `${p.name}`;
  els.turnBox.append(dot, name);

  // stats sederhana
  els.stats.innerHTML = state.players.map(pl => (
    `<li><strong style="color:${pl.color}">${pl.name}</strong> – Pos: ${pl.pos} | Roll: ${pl.stats.rolls} | Ular: ${pl.stats.snakes} | Tangga: ${pl.stats.ladders}</li>`
  )).join('');
}

// ====== MEKANIK DADU & GERAK ======
async function rollDice() {
  if (state.rolling) return;
  state.rolling = true;
  els.dice.classList.add('spin');
  beep(700, 80);
  await sleep(600); // animasi
  els.dice.classList.remove('spin');
  const val = rand(1,6);
  els.dice.textContent = val;
  speakLive(els.diceLive, `Dadu: ${val}`);
  beep(400 + val*60, 100);

  const current = state.players[state.turnIndex];
  current.stats.rolls++;

  // Cek batas 100: jika melewati, tidak bergerak sama sekali
  if (current.pos + val > 100) {
    showToast(`${current.name} butuh tepat ${100-current.pos}. Langkah melewati 100 → tidak bergerak.`);
    state.rolling = false;
    // 6 → giliran lagi
    if (val !== 6) nextTurn(); else updateHUD();
    return;
  }

  await movePlayer(val);

  // Terapkan ular/tangga bila ada
  const after = applySnakeOrLadder(current.pos);
  if (after !== current.pos) {
    const isLadder = after > current.pos;
    if (isLadder) { current.stats.ladders++; beep(900, 120); }
    else { current.stats.snakes++; beep(280, 140); }
    showToast(isLadder ? `Naik tangga ${current.pos} → ${after}!` : `Turun ular ${current.pos} → ${after}!`);
    current.pos = after;
    renderTokens();
  }

  if (checkWin()) { state.rolling = false; return; }

  // Extra turn jika 6
  if (val === 6) {
    showToast(`${current.name} mendapat 6 dan bermain lagi!`);
    updateHUD();
    state.rolling = false;
    return;
  }

  state.rolling = false;
  nextTurn();
}

async function movePlayer(steps) {
  const p = state.players[state.turnIndex];
  for (let i = 0; i < steps; i++) {
    p.pos++;
    renderTokens();
    await sleep(220); // animasi tile-by-tile
  }
}

function applySnakeOrLadder(pos) {
  return LINKS[pos] ?? pos;
}

function nextTurn() {
  state.turnIndex = (state.turnIndex + 1) % state.players.length;
  updateHUD();
}

function checkWin() {
  const p = state.players[state.turnIndex];
  if (p.pos === 100) {
    showToast(`🎉 ${p.name} menang!`);
    beep(880, 120); setTimeout(()=>beep(980,120),140); setTimeout(()=>beep(1040,160),280);
    return true;
  }
  return false;
}

function showToast(msg) { els.toast.textContent = msg; }

// ====== TUTORIAL & DEMO ======
function openTutorial() {
  els.dlgTutorial.showModal();
}

function runGuidedTour() {
  const steps = [
    { el: els.board, tip: 'Ini papan 10×10. Token bergerak mengikuti pola zig-zag dari kiri bawah ke kanan atas.' },
    { el: els.dice, tip: 'Klik “Kocok Dadu” untuk me-roll angka 1–6. Angka 6 memberi giliran tambahan.' },
    { el: els.turnBox, tip: 'Panel ini menunjukkan giliran pemain (nama & warna token).' },
    { el: els.toast, tip: 'Notifikasi muncul di sini (tangga/ular, pesan aturan, pemenang).' },
    { el: els.btnSettings, tip: 'Buka pengaturan untuk mengubah jumlah pemain, nama, suara, dan tema.' },
  ];

  let i = 0;
  els.tourMask.hidden = false; els.tourTip.hidden = false;

  function placeTip(target) {
    const rect = target.getBoundingClientRect();
    els.tourTip.style.left = rect.left + window.scrollX + 'px';
    els.tourTip.style.top  = rect.bottom + window.scrollY + 8 + 'px';
  }

  function showStep(k) {
    // bersihkan highlight lama
    document.querySelectorAll('.highlight').forEach(e => e.classList.remove('highlight'));

    const s = steps[k];
    if (!s) { endTour(); return; }
    s.el.classList.add('highlight');
    els.tourTip.textContent = s.tip + ' (Klik untuk lanjut)';
    placeTip(s.el);
  }

  function endTour() {
    els.tourMask.hidden = true; els.tourTip.hidden = true;
    document.querySelectorAll('.highlight').forEach(e => e.classList.remove('highlight'));
  }

  els.tourMask.onclick = () => { i++; showStep(i); };
  els.tourTip.onclick = () => { i++; showStep(i); };
  showStep(i);
}

async function playDemo() {
  // Simulasi 2 langkah tanpa mengubah progres: snapshot posisi & turn
  const snap = JSON.parse(JSON.stringify(state));
  showToast('Menjalankan contoh simulasi…');

  // Buat token ghost
  const ghost = document.createElement('div');
  ghost.className = 'token'; ghost.style.background = '#ffffff'; ghost.style.opacity = .7; ghost.textContent = '★';
  els.tokensLayer.appendChild(ghost);

  // Demo: 4→14 (tangga), kemudian 17→7 (ular)
  let pos = 1; // mulai tile 1
  function placeGhost(n) {
    const c = tileCenterPercent(n);
    ghost.style.left = `calc(${c.left} - 3.5%)`;
    ghost.style.top  = `calc(${c.top} - 3.5%)`;
  }

  placeGhost(pos);
  await sleep(400);
  // langkah ke 4
  for (let i=0;i<3;i++){ pos++; placeGhost(pos); await sleep(180); }
  // tangga 4→14
  await sleep(260); placeGhost(14);
  await sleep(400);
  // teleport ke 16 lalu 17
  pos = 16; placeGhost(pos); await sleep(200);
  pos = 17; placeGhost(pos); await sleep(260);
  // ular 17→7
  placeGhost(7); await sleep(400);

  ghost.remove();
  showToast('Contoh selesai. Sekarang kamu coba!');
  // kembalikan state
  Object.assign(state, snap);
  updateHUD(); renderTokens();
}

// ====== PENGATURAN & PERSIST ======
function buildPlayersConfig() {
  const n = Number(els.playerCount.value || 2);
  els.playersConfig.innerHTML = '';
  for (let i=0;i<n;i++) {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    wrap.innerHTML = `
      <label>Player ${i+1}</label>
      <input name="p${i}-name" type="text" placeholder="Nama" value="${state.players[i]?.name ?? `Pemain ${i+1}`}">
      <input name="p${i}-color" type="color" value="${state.players[i]?.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length]}">
    `;
    els.playersConfig.appendChild(wrap);
  }
}

function openSettings() {
  els.playerCount.value = state.players.length || 2;
  buildPlayersConfig();
  els.soundToggle.checked = !!state.sounds;
  els.themeToggle.checked = document.documentElement.classList.contains('light');
  els.dlgSettings.showModal();
}

function saveSettings(ev) {
  const btnVal = ev?.submitter?.value;
  if (btnVal !== 'save') return; // jika tekan Batal
  const n = Math.min(4, Math.max(1, Number(els.playerCount.value || 2)));
  const newPlayers = [];
  for (let i=0;i<n;i++) {
    const name = els.settingsForm.querySelector(`[name="p${i}-name"]`)?.value?.trim() || `Pemain ${i+1}`;
    const color = els.settingsForm.querySelector(`[name="p${i}-color"]`)?.value || DEFAULT_COLORS[i%DEFAULT_COLORS.length];
    newPlayers.push({ name, color, pos: 1, stats: { rolls:0, snakes:0, ladders:0 } });
  }
  state.players = newPlayers;
  state.turnIndex = 0;
  state.sounds = !!els.soundToggle.checked;
  const light = !!els.themeToggle.checked;
  document.documentElement.classList.toggle('light', light);
  state.theme = light ? 'light' : 'dark';

  localStorage.setItem('ulartangga_players', JSON.stringify(state.players.map(p=>({name:p.name,color:p.color}))))
  localStorage.setItem('ulartangga_theme', state.theme);
  localStorage.setItem('ulartangga_sounds', state.sounds ? '1':'0');

  renderTokens(); updateHUD(); showToast('Pengaturan disimpan.');
}

function loadSettings() {
  try {
    const theme = localStorage.getItem('ulartangga_theme');
    if (theme === 'light') document.documentElement.classList.add('light');
    state.theme = theme || 'dark';
    const sounds = localStorage.getItem('ulartangga_sounds');
    state.sounds = sounds !== '0';
    const savedPlayers = JSON.parse(localStorage.getItem('ulartangga_players')||'null');
    if (Array.isArray(savedPlayers) && savedPlayers.length>=1) {
      state.players = savedPlayers.slice(0,4).map((sp,i)=>({ name: sp.name||`Pemain ${i+1}`, color: sp.color||DEFAULT_COLORS[i%4], pos:1, stats:{rolls:0,snakes:0,ladders:0} }));
    }
    const fr = localStorage.getItem('ulartangga_firstRun');
    state.firstRun = fr !== '0';
  } catch {}
}

function saveFirstRunDone() { localStorage.setItem('ulartangga_firstRun', '0'); }

// ====== EVENT BINDINGS ======
function bindEvents() {
  els.btnRoll.addEventListener('click', rollDice);
  els.btnNew.addEventListener('click', () => newGame({ count: state.players.length }));
  els.btnTutorial.addEventListener('click', openTutorial);
  els.btnSettings.addEventListener('click', openSettings);

  els.settingsForm.addEventListener('submit', (e) => { e.preventDefault(); saveSettings(e); els.dlgSettings.close(); });
  els.playerCount.addEventListener('input', buildPlayersConfig);
  els.btnGuided.addEventListener('click', (e)=>{ e.preventDefault(); els.dlgTutorial.close(); runGuidedTour(); saveFirstRunDone(); });
  els.btnDemo.addEventListener('click', (e)=>{ e.preventDefault(); els.dlgTutorial.close(); playDemo(); saveFirstRunDone(); });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); newGame({ count: state.players.length }); }
    if (e.key === 't' || e.key === 'T') { e.preventDefault(); openTutorial(); }
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement === els.btnRoll) {
      e.preventDefault(); rollDice();
    }
  });

  // Resize re-render (opsional di sini hanya untuk berjaga)
  window.addEventListener('resize', () => { renderTokens(); });
}

// ====== BOOT ======
function boot() {
  initBoard();
  loadSettings();
  if (state.players.length === 0) state.players = defaultPlayers(2);
  newGame({ count: state.players.length, players: state.players });
  bindEvents();

  // First run: buka tutorial otomatis
  if (state.firstRun) {
    setTimeout(()=>{ openTutorial(); }, 400);
  }
}

boot();
