import './style.css';
import {
  createSession,
  isAuthenticated,
  logout as clearSession,
  verifyCredentials,
} from './auth';
import { Game, WORLD_W } from './game';
import { FRUIT_NAMES } from './game-logic';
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
const loginError = document.getElementById('login-error')!;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const scoreEl = document.getElementById('score')!;
const bestEl = document.getElementById('best')!;
const nextCanvas = document.getElementById('next-canvas') as HTMLCanvasElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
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

const sound = new SoundEngine();
let game: Game | null = null;
let dragging = false;

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function buildChart(): void {
  chartRow.innerHTML = '';
  for (let i = 0; i < FRUIT_NAMES.length; i++) {
    const li = document.createElement('li');
    li.dataset.stage = String(i);
    if (i < FRUIT_NAMES.length - 1) li.classList.add('next');
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 40;
    c.title = FRUIT_NAMES[i];
    li.appendChild(c);
    chartRow.appendChild(li);
    // Draw after layout so clientWidth is known.
    requestAnimationFrame(() => renderFruitPreview(c, i));
  }
}

function highlightChart(maxStage: number): void {
  chartRow.querySelectorAll('li').forEach((li) => {
    const s = Number((li as HTMLElement).dataset.stage);
    li.classList.toggle('reached', s <= maxStage);
  });
}

function refreshNext(): void {
  if (game) renderFruitPreview(nextCanvas, game.nextStage);
}

function updateMuteLabel(): void {
  muteBtn.textContent = sound.muted ? '音 OFF' : '音 ON';
}

function startGame(): void {
  loginScreen.hidden = true;
  gameScreen.hidden = false;
  buildChart();
  bestEl.textContent = String(readBest());
  scoreEl.textContent = '0';
  if (game) game.stop();
  game = new Game(canvas, sound, {
    onScore: (s) => {
      scoreEl.textContent = String(s);
    },
    onMaxStage: (s) => {
      highlightChart(s);
    },
    onDrop: () => {
      sound.drop();
      refreshNext();
    },
    onGameOver: (r) => {
      const best = readBest();
      const isRecord = r.score > best;
      const finalBest = Math.max(best, r.score);
      try {
        localStorage.setItem(BEST_KEY, String(finalBest));
      } catch {
        /* ignore */
      }
      resultScore.textContent = String(r.score);
      resultBest.textContent = String(finalBest);
      resultCombo.textContent = String(r.maxCombo);
      resultFruitName.textContent = FRUIT_NAMES[r.maxStage];
      newRecord.hidden = !isRecord || r.score === 0;
      renderFruitPreview(resultFruit, r.maxStage);
      bestEl.textContent = String(finalBest);
      overlay.hidden = false;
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
  gameScreen.hidden = true;
  loginScreen.hidden = false;
  loginError.hidden = true;
  loginPw.value = '';
  loginId.focus();
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  sound.unlock();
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

logoutBtn.addEventListener('click', () => {
  sound.click();
  backToLogin();
});

muteBtn.addEventListener('click', () => {
  sound.unlock();
  sound.toggleMute();
  updateMuteLabel();
});

retryBtn.addEventListener('click', () => {
  sound.click();
  overlay.hidden = true;
  if (game) {
    game.reset();
    scoreEl.textContent = '0';
  }
  highlightChart(0);
  refreshNext();
});

// ---- Pointer input: move to aim, release or click to drop ----
canvas.addEventListener('pointermove', (e) => {
  if (!game) return;
  game.setPointerX(game.toWorldX(e.clientX));
});

canvas.addEventListener('pointerdown', (e) => {
  if (!game) return;
  sound.unlock();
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
window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

updateMuteLabel();
if (isAuthenticated()) {
  startGame();
} else {
  loginScreen.hidden = false;
  gameScreen.hidden = true;
  loginId.focus();
}

export { WORLD_W };
