import './style.css';
import {
  createSession,
  isAuthenticated,
  logout as clearSession,
  verifyCredentials,
} from './auth';
import { Game, WORLD_W } from './game';
import { BgmManager, resolveBgmState } from './bgm';
import { FRUIT_NAMES, isNewRecord, nextInputType, rankFor } from './game-logic';
import { renderFruitPreview } from './fruits';
import { SoundEngine } from './sound';

const BEST_KEY = 'suika.best';

const loginScreen = document.getElementById('login-screen')!;
const gameScreen = document.getElementById('game-screen')!;
const loginForm = document.getElementById('login-form') as HTMLFormElement;
const loginId = document.getElementById('login-id') as HTMLInputElement;
const loginPw = document.getElementById(
  'login-password',
) as HTMLInputElement;
const pwToggle = document.getElementById('pw-toggle') as HTMLButtonElement;
const loginError = document.getElementById('login-error')!;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const scoreEl = document.getElementById('score')!;
const bestEl = document.getElementById('best')!;
const bestCard = document.getElementById('best-card')!;
const nextCanvas = document.getElementById('next-canvas') as HTMLCanvasElement;
const nextName = document.getElementById('next-name')!;
const bgmBtn = document.getElementById('bgm-btn') as HTMLButtonElement;
const seBtn = document.getElementById('se-btn') as HTMLButtonElement;
const restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;
const logoutBtn = document.getElementById('logout-btn') as HTMLButtonElement;
const chartRow = document.getElementById('chart-row')!;
const overlay = document.getElementById('result-overlay')!;
const resultScore = document.getElementById('result-score')!;
const resultBest = document.getElementById('result-best')!;
const resultCombo = document.getElementById('result-combo')!;
const resultFruitName = document.getElementById('result-fruit-name')!;
const resultFruit = document.getElementById('result-fruit') as HTMLCanvasElement;
const newRecord = document.getElementById('new-record')!;
const retryBtn = document.getElementById('retry-btn') as HTMLButtonElement;
const resultRank = document.getElementById('result-rank')!;
const resultStars = document.getElementById('result-stars')!;
const banner = document.getElementById('celebration-banner')!;
const installBtn = document.getElementById('install-btn') as HTMLButtonElement;

const mScoreEl = document.getElementById('m-score')!;
const mBestEl = document.getElementById('m-best')!;
const mNextCanvas = document.getElementById(
  'm-next-canvas',
) as HTMLCanvasElement;
const mBgmBtn = document.getElementById('m-bgm-btn') as HTMLButtonElement;
const mSeBtn = document.getElementById('m-se-btn') as HTMLButtonElement;
const mRestartBtn = document.getElementById(
  'm-restart-btn',
) as HTMLButtonElement;
const mLogoutBtn = document.getElementById(
  'm-logout-btn',
) as HTMLButtonElement;
const mChartRow = document.getElementById('m-chart-row')!;

const feverFill = document.getElementById('fever-fill')!;
const feverPct = document.getElementById('fever-pct')!;
const feverGauge = document.getElementById('fever-gauge')!;
const feverCard = document.getElementById('fever-card')!;
const mFeverFill = document.getElementById('m-fever-fill')!;
const mFeverGauge = document.getElementById('m-fever-gauge')!;
const feverBanner = document.getElementById('fever-banner')!;
const feverFinishBanner = document.getElementById('fever-finish-banner')!;

const sound = new SoundEngine();
const bgm = new BgmManager();
void bgm.loadConfig();
let game: Game | null = null;
let dragging = false;
let sessionBest = 0;
let feverBannerTimer = 0;
let feverFinishTimer = 0;

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function writeBest(v: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(v));
  } catch {
    /* storage unavailable */
  }
}

function setBestDisplay(v: number): void {
  bestEl.textContent = String(v);
  mBestEl.textContent = String(v);
}

function buildChartInto(row: HTMLElement, withName: boolean): void {
  row.innerHTML = '';
  for (let i = 0; i < FRUIT_NAMES.length; i++) {
    const li = document.createElement('li');
    li.dataset.stage = String(i);
    if (!withName && i < FRUIT_NAMES.length - 1) li.classList.add('next');
    const c = document.createElement('canvas');
    c.width = 38;
    c.height = 38;
    c.title = FRUIT_NAMES[i];
    li.appendChild(c);
    if (withName) {
      const name = document.createElement('span');
      name.className = 'chart-name';
      name.textContent = FRUIT_NAMES[i];
      li.appendChild(name);
    }
    row.appendChild(li);
    requestAnimationFrame(() => renderFruitPreview(c, i));
  }
}

function highlightChart(maxStage: number): void {
  for (const row of [chartRow, mChartRow]) {
    row.querySelectorAll('li').forEach((li) => {
      const s = Number((li as HTMLElement).dataset.stage);
      li.classList.toggle('reached', s <= maxStage);
    });
  }
}

function refreshNext(): void {
  if (!game) return;
  renderFruitPreview(nextCanvas, game.nextStage);
  renderFruitPreview(mNextCanvas, game.nextStage);
  nextName.textContent = FRUIT_NAMES[game.nextStage];
}

function updateMuteLabel(): void {
  const bgmLabel = bgm.isMuted ? 'BGM OFF' : 'BGM ON';
  const seLabel = sound.seMuted ? 'SE OFF' : 'SE ON';
  bgmBtn.textContent = bgmLabel;
  mBgmBtn.textContent = bgmLabel;
  seBtn.textContent = seLabel;
  mSeBtn.textContent = seLabel;
  for (const b of [bgmBtn, mBgmBtn]) b.classList.toggle('off', bgm.isMuted);
  for (const b of [seBtn, mSeBtn]) b.classList.toggle('off', sound.seMuted);
}

function hideFeverBanners(): void {
  feverBanner.hidden = true;
  feverFinishBanner.hidden = true;
  window.clearTimeout(feverBannerTimer);
  window.clearTimeout(feverFinishTimer);
}

function showFeverStart(): void {
  feverFinishBanner.hidden = true;
  feverBanner.hidden = false;
  feverBanner.classList.remove('pop');
  void feverBanner.offsetWidth;
  feverBanner.classList.add('pop');
  document.body.classList.add('fever-active');
  window.clearTimeout(feverBannerTimer);
  feverBannerTimer = window.setTimeout(() => {
    feverBanner.hidden = true;
  }, 2600);
}

function showFeverFinish(total: number): void {
  feverBanner.hidden = true;
  feverFinishBanner.textContent = `FEVER FINISH! +${total}`;
  feverFinishBanner.hidden = false;
  document.body.classList.remove('fever-active');
  window.clearTimeout(feverFinishTimer);
  feverFinishTimer = window.setTimeout(() => {
    feverFinishBanner.hidden = true;
  }, 2400);
}

function applyScore(s: number): void {
  scoreEl.textContent = String(s);
  mScoreEl.textContent = String(s);
  // Live best: beat the stored best the moment the score passes it.
  if (isNewRecord(s, sessionBest)) {
    sessionBest = s;
    writeBest(s);
    setBestDisplay(s);
    bestCard.classList.add('new-record');
  }
}

function restartRun(): void {
  if (!game) return;
  overlay.hidden = true;
  game.reset();
  hideFeverBanners();
  document.body.classList.remove('fever-active');
  sessionBest = readBest();
  bestCard.classList.remove('new-record');
  scoreEl.textContent = '0';
  mScoreEl.textContent = '0';
  setBestDisplay(sessionBest);
  highlightChart(0);
  refreshNext();
}

function startGame(): void {
  loginScreen.hidden = true;
  gameScreen.hidden = false;
  bgm.unlock();
  hideFeverBanners();
  document.body.classList.remove('fever-active');
  buildChartInto(chartRow, true);
  buildChartInto(mChartRow, false);
  // Watermelon emblem for the left panel.
  renderFruitPreview(
    document.getElementById('emblem-canvas') as HTMLCanvasElement,
    10,
  );
  sessionBest = readBest();
  setBestDisplay(sessionBest);
  bestCard.classList.remove('new-record');
  scoreEl.textContent = '0';
  mScoreEl.textContent = '0';
  if (game) game.stop();
  game = new Game(canvas, sound, {
    onScore: applyScore,
    onMaxStage: highlightChart,
    onDrop: () => {
      sound.drop();
      refreshNext();
    },
    onCelebration: (text) => {
      showBanner(text);
    },
    onFeverStart: showFeverStart,
    onFeverEnd: showFeverFinish,
    onGameOver: (r) => {
      const best = sessionBest;
      const isRecord = isNewRecord(r.score, best);
      const finalBest = Math.max(best, r.score);
      sessionBest = finalBest;
      writeBest(finalBest);
      resultScore.textContent = String(r.score);
      resultBest.textContent = String(finalBest);
      resultCombo.textContent = String(r.maxCombo);
      resultFruitName.textContent = FRUIT_NAMES[r.maxStage];
      const rank = rankFor(r.maxStage);
      resultRank.textContent = rank.title;
      resultStars.textContent = '★'.repeat(rank.stars) + '☆'.repeat(5 - rank.stars);
      newRecord.hidden = !isRecord;
      setBestDisplay(finalBest);
      bestCard.classList.toggle('new-record', isRecord);
      // Render after the overlay is visible so the preview canvas has
      // a real clientWidth and stays crisp at high DPI.
      overlay.hidden = false;
      requestAnimationFrame(() => renderFruitPreview(resultFruit, r.maxStage));
    },
  });
  game.start();
  refreshNext();
}

function backToLogin(): void {
  if (game) {
    game.stop();
    game = null;
  }
  clearSession();
  hideFeverBanners();
  document.body.classList.remove('fever-active');
  bgm.setState('stopped');
  gameScreen.hidden = true;
  loginScreen.hidden = false;
  loginError.hidden = true;
  loginPw.value = '';
  loginPw.type = 'password';
  pwToggle.textContent = '表示';
  loginId.focus();
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  sound.unlock();
  bgm.unlock();
  const ok = await verifyCredentials(loginId.value, loginPw.value);
  if (ok) {
    loginError.hidden = true;
    createSession();
    startGame();
  } else {
    loginError.textContent =
      'IDとパスワードの組み合わせが正しくありません。';
    loginError.hidden = false;
    const card = document.querySelector('.login-card') as HTMLElement;
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
  }
});

pwToggle.addEventListener('click', () => {
  sound.unlock();
  loginPw.type = nextInputType(loginPw.type);
  pwToggle.textContent = loginPw.type === 'password' ? '表示' : '非表示';
  loginPw.focus();
});

logoutBtn.addEventListener('click', () => {
  sound.click();
  backToLogin();
});
mLogoutBtn.addEventListener('click', () => {
  sound.click();
  backToLogin();
});

bgmBtn.addEventListener('click', () => {
  bgm.unlock();
  bgm.toggleMute();
  updateMuteLabel();
});
mBgmBtn.addEventListener('click', () => {
  bgm.unlock();
  bgm.toggleMute();
  updateMuteLabel();
});
seBtn.addEventListener('click', () => {
  sound.unlock();
  sound.toggleSeMute();
  updateMuteLabel();
});
mSeBtn.addEventListener('click', () => {
  sound.unlock();
  sound.toggleSeMute();
  updateMuteLabel();
});

restartBtn.addEventListener('click', () => {
  sound.click();
  restartRun();
});
mRestartBtn.addEventListener('click', () => {
  sound.click();
  restartRun();
});

retryBtn.addEventListener('click', () => {
  sound.click();
  restartRun();
});

// ---- Pointer input: move to aim, release or click to drop ----
canvas.addEventListener('pointermove', (e) => {
  if (!game) return;
  game.setPointerX(game.toWorldX(e.clientX));
});

canvas.addEventListener('pointerdown', (e) => {
  if (!game) return;
  sound.unlock();
  bgm.unlock();
  dragging = true;
  game.setPointerX(game.toWorldX(e.clientX));
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointerup', (e) => {
  if (!game) return;
  const wasDragging = dragging;
  dragging = false;
  game.setPointerX(game.toWorldX(e.clientX));
  if (wasDragging) game.drop(performance.now());
});

canvas.addEventListener('pointercancel', () => {
  dragging = false;
});

// ---- Keyboard: arrows / A,D to aim, Space/Enter/Down to drop ----
window.addEventListener('keydown', (e) => {
  if (!game || gameScreen.hidden) return;
  const step = 22;
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
    e.preventDefault();
    game.setPointerX(game.dropX - step);
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    e.preventDefault();
    game.setPointerX(game.dropX + step);
  } else if (
    e.key === ' ' ||
    e.key === 'Enter' ||
    e.key === 'ArrowDown' ||
    e.key === 's' ||
    e.key === 'S'
  ) {
    e.preventDefault();
    game.drop(performance.now());
  }
});

window.addEventListener('resize', () => {
  game?.resize();
});

// First-gesture unlock for AudioContext.
window.addEventListener('pointerdown', () => {
  sound.unlock();
  bgm.unlock();
}, { once: true });

// Background auto-pause + foreground resume.
document.addEventListener('visibilitychange', () => {
  bgm.setVisible(!document.hidden);
});
window.addEventListener('pagehide', () => bgm.setVisible(false));

// Continuous sync: fever gauge DOM + BGM track selection.
function setGaugeDom(
  fill: HTMLElement,
  gauge: HTMLElement,
  pct: number,
): void {
  fill.style.width = `${pct}%`;
  gauge.setAttribute('aria-valuenow', String(pct));
}

function tickUi(): void {
  if (game && !gameScreen.hidden) {
    const now = performance.now();
    const pct = Math.round(game.feverGaugePct(now));
    setGaugeDom(feverFill, feverGauge, pct);
    setGaugeDom(mFeverFill, mFeverGauge, pct);
    feverPct.textContent = `${pct}%`;
    const live = game.isFeverTimeActive(now);
    feverCard.classList.toggle('live', live);
    feverCard.classList.toggle('blinking', game.isFeverBlinkingNow(now));
    bgm.setState(resolveBgmState({
      authenticated: true,
      gameOver: game.gameOver,
      feverActive: live,
      pinchActive: game.isPinchActive(),
    }));
  } else if (gameScreen.hidden) {
    bgm.setState('stopped');
  }
  requestAnimationFrame(tickUi);
}
requestAnimationFrame(tickUi);

// Login decorations: floating fruits + card emblems.
(function decorateLogin(): void {
  const layers = document.querySelectorAll('.float-fruit');
  const stages = [0, 2, 5, 7, 9, 10];
  layers.forEach((c, i) => renderFruitPreview(c as HTMLCanvasElement, stages[i % stages.length]));
  const emblems = document.querySelectorAll('#login-emblem canvas');
  [0, 7, 10].forEach((s, i) =>
    renderFruitPreview(emblems[i] as HTMLCanvasElement, s),
  );
})();

// Non-blocking celebration banner for big births (watermelon / melon / pineapple).
let bannerTimer = 0;
function showBanner(text: string): void {
  banner.textContent = text;
  banner.hidden = false;
  banner.classList.remove('pop');
  void banner.offsetWidth;
  banner.classList.add('pop');
  window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => {
    banner.hidden = true;
  }, 2200);
}

// Install prompt: show the button only when the browser offers it.
let deferredPrompt: { prompt: () => void } | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e as unknown as { prompt: () => void };
  installBtn.hidden = false;
});
installBtn.addEventListener('click', () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  deferredPrompt = null;
  installBtn.hidden = true;
});

// Service worker (offline + auto-update). Relative URL so the
// GitHub Pages subpath (/suika-game/) works unchanged.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl = new URL('sw.js', document.baseURI).href;
    navigator.serviceWorker.register(swUrl).catch(() => {
      /* offline support is best-effort */
    });
  });
}

// Test hooks for automated browser verification (no UI).
(window as unknown as {
  __suika: () => { game: Game | null; bgm: BgmManager };
}).__suika = () => ({ game, bgm });

updateMuteLabel();
if (isAuthenticated()) {
  startGame();
} else {
  loginScreen.hidden = false;
  gameScreen.hidden = true;
  loginId.focus();
}

export { WORLD_W };
