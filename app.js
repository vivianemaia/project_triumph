const screen = document.querySelector("#gameScreen");
const screenArt = document.querySelector("#screenArt");
const gameCanvas = document.querySelector("#gameCanvas");
const gameContext = gameCanvas.getContext("2d", { alpha: false });
const modal = document.querySelector("#modal");
const modalContent = document.querySelector("#modalContent");
const liveStatus = document.querySelector("#liveStatus");
const liveHud = document.querySelector("#liveHud");
const liveBottomSpeed = document.querySelector("#liveBottomSpeed");
const routeBanner = document.querySelector("#routeBanner");
const distanceDisplay = document.querySelector("#distance");
const recordDisplay = document.querySelector("#record");
const coinsDisplay = document.querySelector("#coins");
const speedDisplay = document.querySelector("#speed");
const playerLabel = document.querySelector("#playerLabel");
const supabaseClient = window.supabase && window.PAI_FILHO_SUPABASE
  ? window.supabase.createClient(window.PAI_FILHO_SUPABASE.url, window.PAI_FILHO_SUPABASE.publishableKey)
  : null;

const modes = {
  jump: { label: "Saltos", prompt: "Use Pular ou Espaço para saltar as pedras e pegar estrelas nas rampas." },
  road: { label: "Rodovia", prompt: "Use as setas para trocar de faixa, desviar e coletar moedas." },
  mountain: { label: "Serra", prompt: "Acelere para subir as colinas e pegue moedas." },
};

const canvasWidth = 360;
const canvasHeight = 640;
gameCanvas.width = canvasWidth;
gameCanvas.height = canvasHeight;
gameContext.imageSmoothingEnabled = false;

const riderSpriteSources = {
  Pai: {
    side: "1000149696_pai_motorista.png",
    rear: "1000149687_pai_motorista.png",
  },
  Filho: {
    side: "1798407362217_filho_motorista.png",
    rear: "1798407450530_filho_motorista.png",
  },
};
const riderSprites = {
  Pai: { side: new Image(), rear: new Image() },
  Filho: { side: new Image(), rear: new Image() },
};
Object.entries(riderSpriteSources).forEach(([player, views]) => {
  Object.entries(views).forEach(([view, source]) => {
    const image = riderSprites[player][view];
    image.onerror = () => {
      console.error(`Não foi possível carregar o sprite ${view} do piloto ${player}.`);
      if (state.view === "game") announce("Não foi possível carregar a imagem da moto.");
    };
    image.src = source;
  });
});

const difficultyOrder = ["FÁCIL", "NORMAL", "DIFÍCIL"];
const speedProfiles = {
  "FÁCIL": { road: 48, offroad: 28, cap: 110 },
  "NORMAL": { road: 62, offroad: 34, cap: 140 },
  "DIFÍCIL": { road: 78, offroad: 42, cap: 160 },
};

function readPreference(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch (error) {
    console.error(`Não foi possível ler a preferência ${key}.`, error);
    return fallback;
  }
}

function normalizeNickname(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 16);
}

const storedDifficulty = readPreference("pai-filho-difficulty", "NORMAL");
const storedRecord = Number(readPreference("pai-filho-record", "0"));

const state = {
  view: "home",
  mode: null,
  player: readPreference("pai-filho-player", "Filho") === "Pai" ? "Pai" : "Filho",
  nickname: normalizeNickname(readPreference("pai-filho-nickname", "")),
  difficulty: speedProfiles[storedDifficulty] ? storedDifficulty : "NORMAL",
  soundOn: true,
  radio: 0,
  distance: 0,
  coins: 0,
  speed: 0,
  lane: 1,
  lanePosition: 1,
  lastFrame: 0,
  animationFrame: 0,
  jumpHeight: 0,
  jumpVelocity: 0,
  jumpCount: 0,
  scroll: 0,
  obstacles: [],
  popups: [],
  dust: [],
  dustTimer: 0,
  obstacleTimer: 1.2,
  hitFlash: 0,
  holdTimer: 0,
  pendingScore: null,
  record: Number.isFinite(storedRecord) ? storedRecord : 0,
};

const stations = ["NEON FM", "ESTRADA 80", "SERRA SONORA"];
const roadCarColors = ["#d34a37", "#2d7ab8", "#359676", "#e08c2e"];

function getPlayerDisplayName() {
  return normalizeNickname(state.nickname) || state.player;
}

function syncPlayerLabel() {
  if (!playerLabel) return;
  const cleanName = normalizeNickname(state.nickname);
  playerLabel.textContent = cleanName || "";
}

function announce(message) {
  liveStatus.textContent = "";
  window.setTimeout(() => {
    liveStatus.textContent = message;
  }, 20);
}

function openModal(title, body, className = "") {
  modalContent.className = `modal__content ${className}`.trim();
  modalContent.innerHTML = `${title ? `<h1>${title}</h1>` : ""}${body}`;
  if (!modal.open) modal.showModal();
}

function syncNicknameFromModal(selector = "#nickname") {
  if (!modal.open) return false;
  const input = modalContent.querySelector(selector);
  if (!input) return false;
  state.nickname = normalizeNickname(input.value);
  savePreferences();
  syncPlayerLabel();
  return true;
}

function closeModal() {
  syncNicknameFromModal("#nickname");
  if (state.view === "home") flushPendingScore();
  if (modal.open) modal.close();
}

function safeRecordSave() {
  try {
    localStorage.setItem("pai-filho-record", String(state.record));
  } catch (error) {
    console.error("Não foi possível salvar o recorde neste navegador.", error);
    announce("Não foi possível salvar o recorde neste navegador.");
  }
}

function savePreferences() {
  try {
    localStorage.setItem("pai-filho-player", state.player);
    localStorage.setItem("pai-filho-nickname", normalizeNickname(state.nickname));
    localStorage.setItem("pai-filho-difficulty", state.difficulty);
  } catch (error) {
    console.error("Não foi possível salvar as preferências neste navegador.", error);
    announce("Não foi possível salvar as preferências neste navegador.");
  }
}

function startPicker(mode = null) {
  if (mode) state.mode = mode;
  const launchMode = mode || null;
  const body = `
    <div class="player-picker">
      <img src="1798406490245_filho_motorista.jpg" alt="Ilustração estática da tela de escolha do filho ou do pai como piloto">
    </div>
    <p>Quem vai pilotar? O outro segue na garupa.</p>
    <div class="player-options" role="group" aria-label="Quem vai pilotar?">
      <button class="pixel-button player-option ${state.player === "Filho" ? "is-selected" : ""}" data-player="Filho" aria-pressed="${state.player === "Filho"}">FILHO PILOTA</button>
      <button class="pixel-button player-option ${state.player === "Pai" ? "is-selected" : ""}" data-player="Pai" aria-pressed="${state.player === "Pai"}">PAI PILOTA</button>
    </div>
    <label for="nickname">Apelido para o ranking</label>
    <input id="nickname" type="text" maxlength="16" autocomplete="nickname" placeholder="Ex.: Piloto da Serra" value="${escapeAttribute(state.nickname)}">
    <p class="modal__hint">Salvo automaticamente neste navegador. Se deixar em branco, entra no ranking como ${escapeHtml(state.player)}.</p>
    <div class="modal__actions">
      <button class="pixel-button pixel-button--gold" data-action="${launchMode ? "start-game" : "select-player"}">${launchMode ? `COMEÇAR • ${modes[launchMode].label.toUpperCase()}` : "SALVAR PILOTO"}</button>
    </div>`;
  openModal("", body);
}

function escapeAttribute(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function escapeHtml(value) {
  return escapeAttribute(value);
}

function setScoreStatus(message, kind = "") {
  const statusEl = modalContent.querySelector("#scoreSubmitStatus");
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.className = `score-status ${kind}`.trim();
}

async function getAnonymousPlayer() {
  if (!supabaseClient) {
    throw new Error("A biblioteca ou a configuração do Supabase não carregou.");
  }

  const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
  if (sessionError) throw sessionError;
  if (sessionData.session) return sessionData.session.user;

  const { data, error } = await supabaseClient.auth.signInAnonymously();
  if (error) throw error;
  if (!data.user) throw new Error("O Supabase não retornou um jogador anônimo.");
  return data.user;
}

async function submitScore(entry) {
  if (!entry || entry.sent || entry.sending || entry.distance <= 0) return;
  entry.sending = true;
  const playerName = normalizeNickname(entry.playerName) || state.player;
  entry.playerName = playerName;

  if (!supabaseClient) {
    entry.sending = false;
    setScoreStatus("Ranking online indisponível. Recorde mantido neste navegador.", "is-error");
    announce("Ranking online indisponível; resultado mantido neste navegador.");
    return;
  }

  try {
    setScoreStatus(`Enviando ao ranking como ${playerName}...`);
    const player = await getAnonymousPlayer();
    const { error } = await supabaseClient.from("scores").insert({
      player_id: player.id,
      player_name: playerName,
      mode: entry.mode,
      distance: entry.distance,
      coins: entry.coins,
      difficulty: entry.difficulty,
    });
    if (error) throw error;
    entry.sent = true;
    setScoreStatus(`Salvo no ranking como ${playerName}!`, "is-ok");
    const submitBtn = modalContent.querySelector('[data-action="submit-pending-score"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "SALVO NO RANKING";
    }
    announce(`Resultado enviado ao ranking online como ${playerName}.`);
  } catch (error) {
    console.error("Não foi possível enviar o resultado ao Supabase.", error);
    const reason = error && error.message ? ` (${error.message})` : "";
setScoreStatus(`Não foi possível enviar ao ranking online${reason}. Recorde mantido localmente.`, "is-error");
    announce("Resultado mantido neste navegador; não foi possível enviá-lo ao ranking online.");
  } finally {
    entry.sending = false;
  }
}

function flushPendingScore() {
  if (!state.pendingScore || state.pendingScore.sent || state.pendingScore.sending) return;
  const finishInput = modal.open ? modalContent.querySelector("#finishNickname") : null;
  if (finishInput) {
    const typed = normalizeNickname(finishInput.value);
    if (typed) {
      state.nickname = typed;
      savePreferences();
      syncPlayerLabel();
    }
  }
  state.pendingScore.playerName = getPlayerDisplayName();
  void submitScore(state.pendingScore);
}
async function syncExistingScoresName(name) {
  const cleanName = normalizeNickname(name);
  if (!supabaseClient || !cleanName) return;
  try {
    const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
    if (sessionError || !sessionData?.session?.user) return;
    const { error } = await supabaseClient
      .from("scores")
      .update({ player_name: cleanName })
      .eq("player_id", sessionData.session.user.id);
    if (error) {
      console.error("Não foi possível atualizar o nome nas pontuações anteriores.", error);
    }
  } catch (error) {
    console.error("Erro ao atualizar o nome nas pontuações anteriores.", error);
  }
}
function startGame() {
  if (!state.mode || !modes[state.mode]) return;
  cancelAnimationFrame(state.animationFrame);
  syncNicknameFromModal("#nickname");
  flushPendingScore();
  savePreferences();
  syncPlayerLabel();
  if (modal.open) modal.close();

  state.view = "game";
  state.distance = 0;
  state.coins = 0;
  state.pendingScore = null;
  const speedProfile = speedProfiles[state.difficulty];
  state.speed = state.mode === "road" ? speedProfile.road : speedProfile.offroad;
  state.lane = 1;
  state.lanePosition = 1;
  state.jumpHeight = 0;
  state.jumpVelocity = 0;
  state.jumpCount = 0;
  state.scroll = 0;
  state.obstacles = [];
  state.popups = [];
  state.dust = [];
  state.dustTimer = 0;
  state.obstacleTimer = 1.0;
  state.hitFlash = 0;
  screen.dataset.view = "game";
  screen.dataset.mode = state.mode;
  liveHud.hidden = false;
  liveBottomSpeed.hidden = state.mode === "road";
  routeBanner.hidden = false;
  routeBanner.textContent = state.mode === "road"
    ? "BR-101 • TROQUE DE FAIXA"
    : state.mode === "jump"
      ? "SALTOS • RAMPAS E ESTRELAS"
      : "SERRA • SUBA E PEGUE MOEDAS";
  updateHud();
  drawGame();
  announce(`${modes[state.mode].label}. ${modes[state.mode].prompt}`);
  state.lastFrame = performance.now();
  state.animationFrame = requestAnimationFrame(tick);
}

function tick(now) {
  if (state.view !== "game") return;
  const elapsed = Math.min(Math.max((now - state.lastFrame) / 1000, 0), 0.05);
  state.lastFrame = now;
  state.distance += state.speed * elapsed / 3.6;
  state.scroll += state.speed * elapsed * 1.8;
  state.hitFlash = Math.max(0, state.hitFlash - elapsed);
  state.lanePosition += (state.lane - state.lanePosition) * Math.min(1, elapsed * 10);
  updateJump(elapsed);
  updateObstacles(elapsed);
  updateEffects(elapsed);
  drawGame();
  updateHud();
  state.animationFrame = requestAnimationFrame(tick);
}

function updateJump(elapsed) {
  if (state.jumpHeight <= 0 && state.jumpVelocity <= 0) return;
  state.jumpHeight += state.jumpVelocity * elapsed;
  state.jumpVelocity -= 1050 * elapsed;
  if (state.jumpHeight <= 0) {
    state.jumpHeight = 0;
    state.jumpVelocity = 0;
    state.jumpCount = 0;
    if (state.mode !== "road") {
      const ground = sideGroundAt(114);
      spawnDust(105, ground - 2, 5);
    }
  }
}

function spawnPopup(x, y, text, color = "#FFE545") {
  state.popups.push({
    x,
    y,
    text,
    color,
    life: 0.72,
    maxLife: 0.72,
  });
}

function spawnDust(x, y, count = 2) {
  for (let i = 0; i < count; i += 1) {
    state.dust.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 4,
      vx: -state.speed * (0.9 + Math.random() * 0.6),
      vy: -14 - Math.random() * 24,
      size: 3 + Math.random() * 3,
      life: 0.35 + Math.random() * 0.2,
      maxLife: 0.55,
    });
  }
}

function updateEffects(elapsed) {
  state.dustTimer -= elapsed;
  if (state.mode !== "road" && state.jumpHeight <= 2 && state.speed > 16 && state.dustTimer <= 0) {
    spawnDust(54, sideGroundAt(54) - 2, 1);
    state.dustTimer = Math.max(0.08, 0.24 - state.speed / 600);
  }

  state.popups.forEach((popup) => {
    popup.y -= 34 * elapsed;
    popup.life -= elapsed;
  });
  state.popups = state.popups.filter((popup) => popup.life > 0);

  state.dust.forEach((puff) => {
    puff.x += puff.vx * elapsed;
    puff.y += puff.vy * elapsed;
    puff.life -= elapsed;
  });
  state.dust = state.dust.filter((puff) => puff.life > 0);
}

function roadCenterAt(progress) {
  const curve = state.mode === "mountain"
    ? Math.sin(state.scroll / 175 + progress * 2.5) * 24 * progress
    : state.mode === "jump"
      ? Math.sin(state.scroll / 220) * 7 * progress
      : 0;
  return canvasWidth / 2 + curve;
}

function roadLaneGapAt(progress) {
  const halfWidth = 16 + progress * 140;
  return halfWidth * 0.64;
}

function sideGroundAt(x) {
  if (state.mode !== "mountain") return 428;
  const worldX = x + state.scroll * 1.25;
  return 432 - Math.sin(worldX / 138) * 31 - Math.sin(worldX / 54) * 8;
}

function spawnNextObstacle() {
  if (state.mode === "road") {
    const type = Math.random() < 0.48 ? "coin" : "hazard";
    state.obstacles.push({
      type,
      lane: Math.floor(Math.random() * 3),
      progress: 0,
      color: roadCarColors[Math.floor(Math.random() * roadCarColors.length)],
      resolved: false,
      collected: false,
    });
    state.obstacleTimer = Math.max(0.85, 1.75 - state.speed / 190) + Math.random() * 0.4;
    return;
  }

  if (state.mode === "jump") {
    const roll = Math.random();
    if (roll < 0.24) {
      const rampX = canvasWidth + 32;
      state.obstacles.push({
        type: "ramp",
        x: rampX,
        w: 62,
        h: 30,
        resolved: false,
        collected: false,
      });
      const arc = [42, 76, 42];
      arc.forEach((altitude, idx) => {
        state.obstacles.push({
          type: "coin",
          x: rampX + 95 + idx * 46,
          altitude,
          resolved: false,
          collected: false,
        });
      });
      state.obstacleTimer = Math.max(1.85, 2.5 - state.speed / 220);
      return;
    }

    const type = roll < 0.64 ? "coin" : "hazard";
    state.obstacles.push({
      type,
      x: canvasWidth + 36,
      altitude: Math.random() * 24,
      resolved: false,
      collected: false,
    });
    state.obstacleTimer = Math.max(0.95, 1.75 - state.speed / 190) + Math.random() * 0.4;
    return;
  }

  const type = Math.random() < 0.58 ? "coin" : "hazard";
  state.obstacles.push({
    type,
    x: canvasWidth + 36,
    altitude: Math.random() * 36,
    resolved: false,
    collected: false,
  });
  state.obstacleTimer = Math.max(0.9, 1.7 - state.speed / 190) + Math.random() * 0.4;
}

function updateObstacles(elapsed) {
  state.obstacleTimer -= elapsed;
  if (state.obstacleTimer <= 0) spawnNextObstacle();

  const riderLeft = 40;
  const riderRight = 166;
  const groundAtRider = sideGroundAt(114);
  const riderBottom = groundAtRider - 10 - state.jumpHeight;
  const riderTop = riderBottom - 98;
  let collectedAny = false;

  state.obstacles.forEach((obstacle) => {
    if (state.mode === "road") {
      obstacle.progress += elapsed * (0.28 + state.speed / 260);
      if (obstacle.collected || obstacle.resolved) return;

      if (obstacle.type === "coin") {
        if (obstacle.progress >= 0.66 && obstacle.progress <= 0.96 && Math.abs(obstacle.lane - state.lanePosition) < 0.62) {
          obstacle.collected = true;
          obstacle.resolved = true;
          state.coins += 1;
          collectedAny = true;
          const x = roadCenterAt(obstacle.progress) + (obstacle.lane - 1) * roadLaneGapAt(obstacle.progress);
          const y = 210 + obstacle.progress * 385 - 24;
          spawnPopup(x, y, "+1", "#FFE545");
        } else if (obstacle.progress > 0.97) {
          obstacle.resolved = true;
        }
        return;
      }

      if (obstacle.progress >= 0.78 && obstacle.progress <= 0.93 && Math.abs(obstacle.lane - state.lanePosition) < 0.45) {
        obstacle.resolved = true;
        if (state.jumpHeight < 38) {
          state.speed = Math.max(12, state.speed - 20);
          state.hitFlash = 0.38;
          announce("Obstáculo! Acelere para recuperar velocidade.");
        }
      } else if (obstacle.progress > 0.95) {
        obstacle.resolved = true;
      }
      return;
    }

    obstacle.x -= state.speed * 2.7 * elapsed;
    if (obstacle.collected) return;

    if (obstacle.type === "ramp") {
      if (!obstacle.resolved && obstacle.x <= 152 && obstacle.x + obstacle.w >= 48 && state.jumpHeight < 22) {
        obstacle.resolved = true;
        state.jumpVelocity = Math.max(state.jumpVelocity, 440);
        state.jumpCount = 1;
        spawnDust(obstacle.x + obstacle.w - 6, sideGroundAt(obstacle.x) - 4, 6);
        spawnPopup(118, riderTop - 8, "SALTO!", "#FFE545");
      }
      return;
    }

    if (obstacle.type === "coin") {
      const coinY = sideGroundAt(obstacle.x) - 54 - obstacle.altitude;
      const coinRadius = 14;
      const hitX = obstacle.x + coinRadius >= riderLeft && obstacle.x - coinRadius <= riderRight;
      const hitY = coinY + coinRadius >= riderTop - 12 && coinY - coinRadius <= riderBottom + 10;
      if (hitX && hitY) {
        obstacle.collected = true;
        obstacle.resolved = true;
        state.coins += 1;
        collectedAny = true;
        spawnPopup(obstacle.x, coinY - 12, state.mode === "jump" ? "★ +1" : "+1", "#FFE545");
      }
      return;
    }

    if (!obstacle.resolved && obstacle.x + 16 >= 52 && obstacle.x - 16 <= 150) {
      obstacle.resolved = true;
      if (state.jumpHeight < 34) {
        state.speed = Math.max(12, state.speed - 20);
        state.hitFlash = 0.38;
        spawnDust(120, groundAtRider - 4, 6);
        announce("Obstáculo! Acelere para recuperar velocidade.");
      }
    }
  });

  if (collectedAny) updateHud();

  state.obstacles = state.mode === "road"
    ? state.obstacles.filter((obstacle) => !obstacle.collected && obstacle.progress < 1.08)
    : state.obstacles.filter((obstacle) => !obstacle.collected && obstacle.x > -80);
}

function drawGame() {
  const ctx = gameContext;
  const palette = {
    jump: {
      skyTop: "#3B78B8", skyBottom: "#8CC5EA", far: "#2B6A94", near: "#1D4E3A",
      road: "#2F2F3B", shoulder: "#4D8C40", line: "#E8C134",
    },
    road: {
      skyTop: "#263f62", skyBottom: "#e58a58", far: "#2B4C6D", near: "#1F3B3A",
      road: "#2F2F3B", shoulder: "#5c6066", line: "#E8C134",
    },
    mountain: {
      skyTop: "#2A5A80", skyBottom: "#9AC6D4", far: "#1F4763", near: "#1D4E3A",
      road: "#484852", shoulder: "#73a64b", line: "#E8C134",
    },
  }[state.mode];

  drawSky(ctx, palette);
  drawScenery(ctx, palette);
  drawRoad(ctx, palette);
  state.obstacles.forEach((obstacle) => drawObstacle(ctx, obstacle));
  drawDust(ctx);
  drawRider(ctx);
  drawPopups(ctx);

  if (state.hitFlash > 0) {
    ctx.fillStyle = `rgba(210, 45, 37, ${state.hitFlash * 0.42})`;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }
}

function drawSky(ctx, palette) {
  const skyHeight = state.mode === "road" ? 235 : 365;
  const sky = ctx.createLinearGradient(0, 0, 0, skyHeight);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvasWidth, skyHeight);

  const sunX = 272;
  const sunY = state.mode === "road" ? 62 : 76;
  ctx.fillStyle = state.mode === "road" ? "rgba(255, 205, 118, 0.25)" : "rgba(255, 225, 105, 0.24)";
  ctx.fillRect(sunX - 10, sunY - 10, 56, 56);
  ctx.fillStyle = state.mode === "road" ? "#FFCD76" : "#FFE169";
  ctx.fillRect(sunX, sunY, 36, 36);
  ctx.fillStyle = "#FFF6B8";
  ctx.fillRect(sunX + 6, sunY + 6, 12, 12);

  const cloudShift = Math.floor(state.scroll * 0.08) % 440;
  [36, 162, 294].forEach((baseX, index) => {
    const x = (baseX - cloudShift + 440) % 440 - 44;
    const y = 52 + index * 28;
    ctx.fillStyle = "rgba(255, 246, 207, 0.9)";
    ctx.fillRect(x, y, 40, 8);
    ctx.fillRect(x + 8, y - 6, 22, 6);
    ctx.fillStyle = "rgba(180, 210, 232, 0.45)";
    ctx.fillRect(x + 2, y + 6, 36, 3);
  });
}

function drawScenery(ctx, palette) {
  if (state.mode !== "road") {
    drawSideScenery(ctx, palette);
    return;
  }

  const mountainShift = Math.floor(state.scroll * 0.08) % canvasWidth;
  ctx.fillStyle = palette.far;
  for (let pass = 0; pass < 2; pass += 1) {
    const ox = pass * canvasWidth - mountainShift;
    ctx.beginPath();
    ctx.moveTo(ox, 215);
    ctx.lineTo(ox + 75, 148);
    ctx.lineTo(ox + 150, 210);
    ctx.lineTo(ox + 235, 134);
    ctx.lineTo(ox + 315, 205);
    ctx.lineTo(ox + 360, 170);
    ctx.lineTo(ox + 360, 250);
    ctx.lineTo(ox, 250);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = palette.near;
  ctx.fillRect(0, 205, canvasWidth, canvasHeight - 205);

  const shift = Math.floor(state.scroll * 0.22) % 52;
  for (let index = 0; index < 9; index += 1) {
    const x = index * 52 - shift;
    const height = 24 + (index * 19) % 44;
    ctx.fillStyle = index % 2 ? "#283748" : "#38485c";
    ctx.fillRect(x, 205 - height, 38, height);
    ctx.fillStyle = "#FFD343";
    for (let windowY = 0; windowY < height - 8; windowY += 12) {
      ctx.fillRect(x + 7, 210 - height + windowY, 5, 5);
      ctx.fillRect(x + 23, 210 - height + windowY, 5, 5);
    }
  }
}

function drawSideScenery(ctx, palette) {
  const farShift = state.scroll * 0.08;
  drawRidge(ctx, palette.far, 272, 54, farShift);
  drawRidge(ctx, state.mode === "mountain" ? "#265772" : "#347DA6", 296, 38, farShift * 1.4 + 40);
  drawRidge(ctx, "#235C44", 336, 32, state.scroll * 0.2);

  ctx.fillStyle = "#1D4E3A";
  ctx.fillRect(0, 322, canvasWidth, 120);

  for (let layer = 0; layer < 2; layer += 1) {
    const step = layer === 0 ? 78 : 54;
    const shift = (state.scroll * (layer === 0 ? 0.18 : 0.34)) % step;
    for (let index = -1; index < 9; index += 1) {
      const x = index * step - shift;
      const base = layer === 0 ? 388 : 408;
      const size = layer === 0 ? 54 : 38;
      const color = layer === 0 ? "#246047" : "#0E2E1E";
      drawSidePine(ctx, x, base, size, color);
    }
  }

  if (state.mode === "jump") drawFence(ctx, 400);
}

function drawRidge(ctx, color, baseY, height, offset) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 440);
  for (let x = 0; x <= canvasWidth; x += 8) {
    const wave = Math.sin((x + offset) / 39) + Math.sin((x + offset) / 21) * 0.35;
    ctx.lineTo(x, baseY - wave * height * 0.45);
  }
  ctx.lineTo(canvasWidth, 440);
  ctx.closePath();
  ctx.fill();
}

function drawSidePine(ctx, x, baseY, size, color) {
  ctx.fillStyle = "#5A321B";
  ctx.fillRect(Math.round(x - size * 0.08), baseY - size * 0.28, Math.max(4, size * 0.16), size * 0.32);
  ctx.fillStyle = color;
  for (let tier = 0; tier < 3; tier += 1) {
    const tierWidth = size * (1 - tier * 0.22);
    const top = baseY - size + tier * size * 0.24;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x - tierWidth / 2, top + size * 0.38);
    ctx.lineTo(x + tierWidth / 2, top + size * 0.38);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFence(ctx, y) {
  const spacing = 64;
  const shift = (state.scroll * 0.78) % spacing;
  ctx.fillStyle = "#8B5A2B";
  ctx.fillRect(0, y, canvasWidth, 6);
  ctx.fillRect(0, y + 14, canvasWidth, 6);
  for (let index = -1; index < 8; index += 1) {
    const x = index * spacing - shift;
    ctx.fillStyle = "#5A321B";
    ctx.fillRect(x, y - 8, 7, 34);
    ctx.fillStyle = "#B7834A";
    ctx.fillRect(x + 2, y - 6, 2, 26);
  }
}

function drawRoad(ctx, palette) {
  if (state.mode === "jump") {
    drawSaltosRoad(ctx, palette);
    return;
  }
  if (state.mode === "mountain") {
    drawMountainTrail(ctx);
    return;
  }

  const top = 210;
  const bottom = canvasHeight;
  const topCenter = roadCenterAt(0);
  const bottomCenter = roadCenterAt(1);
  const topHalf = 16;
  const bottomHalf = 156;

  ctx.fillStyle = "#4D8C40";
  ctx.fillRect(0, top, canvasWidth, bottom - top);

  ctx.fillStyle = palette.shoulder;
  ctx.beginPath();
  ctx.moveTo(topCenter - topHalf - 8, top);
  ctx.lineTo(bottomCenter - bottomHalf - 20, bottom);
  ctx.lineTo(bottomCenter + bottomHalf + 20, bottom);
  ctx.lineTo(topCenter + topHalf + 8, top);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = palette.road;
  ctx.beginPath();
  ctx.moveTo(topCenter - topHalf, top);
  ctx.lineTo(bottomCenter - bottomHalf, bottom);
  ctx.lineTo(bottomCenter + bottomHalf, bottom);
  ctx.lineTo(topCenter + topHalf, top);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 2;
  [-1, 1].forEach((direction) => {
    ctx.beginPath();
    ctx.moveTo(topCenter + direction * (topHalf - 2), top);
    ctx.lineTo(bottomCenter + direction * (bottomHalf - 5), bottom);
    ctx.stroke();
  });

  for (let side = -1; side <= 1; side += 2) {
    for (let dash = 0; dash < 13; dash += 1) {
      const progress = (dash / 13 + (state.scroll / 120) % 1) % 1;
      const y = top + progress * (bottom - top);
      const center = roadCenterAt(progress);
      const dividerOffset = roadLaneGapAt(progress) * 0.5;
      const dashHeight = 3 + progress * 14;
      const dashWidth = 2 + progress * 2;
      ctx.fillStyle = palette.line;
      ctx.fillRect(center + side * dividerOffset - dashWidth / 2, y, dashWidth, dashHeight);
    }
  }
}

function drawSaltosRoad(ctx, palette) {
  ctx.fillStyle = "#4D8C40";
  ctx.fillRect(0, 412, canvasWidth, 18);
  ctx.fillStyle = palette.line;
  ctx.fillRect(0, 425, canvasWidth, 3);
  ctx.fillStyle = palette.road;
  ctx.fillRect(0, 428, canvasWidth, 82);
  ctx.fillStyle = "#1E1E28";
  ctx.fillRect(0, 507, canvasWidth, 6);
  ctx.fillStyle = palette.line;
  ctx.fillRect(0, 504, canvasWidth, 3);

  const dashSpacing = 96;
  const dashShift = (state.scroll * 1.8) % dashSpacing;
  ctx.fillStyle = palette.line;
  for (let index = -1; index < 6; index += 1) {
    ctx.fillRect(index * dashSpacing - dashShift, 466, 46, 5);
  }

  ctx.fillStyle = "#4D8C40";
  ctx.fillRect(0, 513, canvasWidth, 22);
  ctx.fillStyle = "#5A321B";
  ctx.fillRect(0, 535, canvasWidth, canvasHeight - 535);
  ctx.fillStyle = "#744A38";
  ctx.fillRect(0, 535, canvasWidth, 6);

  const flowerShift = (state.scroll * 1.25) % 73;
  for (let index = -1; index < 7; index += 1) {
    const x = index * 73 - flowerShift;
    const y = 520 + (index % 2) * 5;
    ctx.fillStyle = index % 2 ? "#FFE169" : "#df7c59";
    ctx.fillRect(x, y, 4, 4);
    ctx.fillStyle = "#b7d078";
    ctx.fillRect(x + 1, y + 4, 2, 5);
  }
}

function drawMountainTrail(ctx) {
  ctx.fillStyle = "#5A321B";
  ctx.beginPath();
  ctx.moveTo(0, sideGroundAt(0));
  for (let x = 0; x <= canvasWidth; x += 6) {
    ctx.lineTo(x, sideGroundAt(x));
  }
  ctx.lineTo(canvasWidth, canvasHeight);
  ctx.lineTo(0, canvasHeight);
  ctx.closePath();
  ctx.fill();

  [36, 76, 122].forEach((depth, index) => {
    ctx.strokeStyle = index % 2 ? "#985b3e" : "#442616";
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let x = 0; x <= canvasWidth; x += 8) {
      const y = Math.min(canvasHeight, sideGroundAt(x) + depth + Math.sin((x + state.scroll) / 34) * 5);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });

  ctx.strokeStyle = "#1D5A2E";
  ctx.lineWidth = 22;
  ctx.beginPath();
  for (let x = 0; x <= canvasWidth; x += 6) {
    const y = sideGroundAt(x);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.strokeStyle = "#73a64b";
  ctx.lineWidth = 8;
  ctx.beginPath();
  for (let x = 0; x <= canvasWidth; x += 6) {
    const y = sideGroundAt(x) - 4;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawCoin(ctx, x, y, radius) {
  const pulse = 1 + Math.sin(state.scroll * 0.08 + x * 0.1) * 0.08;
  const r = Math.max(4, radius * pulse);
  ctx.fillStyle = "#8B5A16";
  ctx.beginPath();
  ctx.arc(x, y + 2, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#FFD700";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#FFF5B8";
  ctx.fillRect(x - r * 0.25, y - r * 0.55, Math.max(2, r * 0.35), Math.max(4, r * 1.1));
}

function drawStar(ctx, cx, cy, outerRadius) {
  const innerRadius = outerRadius * 0.48;
  const spin = Math.sin(state.scroll * 0.06 + cx * 0.05) * 0.16;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(spin);
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? outerRadius : innerRadius;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = "#FFE545";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#A65A13";
  ctx.stroke();
  ctx.fillStyle = "#FFF9C4";
  ctx.fillRect(-2, -4, 4, 4);
  ctx.restore();
}

function drawRamp(ctx, obstacle) {
  const ground = sideGroundAt(obstacle.x + obstacle.w * 0.5);
  ctx.fillStyle = "#FFC800";
  ctx.beginPath();
  ctx.moveTo(obstacle.x, ground);
  ctx.lineTo(obstacle.x + obstacle.w, ground - obstacle.h);
  ctx.lineTo(obstacle.x + obstacle.w, ground);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#8B5A16";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#1E1E28";
  ctx.fillRect(obstacle.x + obstacle.w - 10, ground - obstacle.h + 4, 6, obstacle.h - 4);
  ctx.fillRect(obstacle.x + obstacle.w - 24, ground - obstacle.h + 12, 6, obstacle.h - 12);
}

function drawObstacle(ctx, obstacle) {
  if (obstacle.collected) return;

  if (state.mode !== "road") {
    drawSideObstacle(ctx, obstacle);
    return;
  }

  const progress = Math.min(obstacle.progress, 1);
  const y = 210 + progress * 385;
  const x = roadCenterAt(progress) + (obstacle.lane - 1) * roadLaneGapAt(progress);
  const scale = 0.45 + progress * 1.1;

  if (obstacle.type === "coin") {
    drawCoin(ctx, x, y - 14 * scale, 10 * scale);
    return;
  }

  const width = 26 * scale;
  const height = 31 * scale;
  ctx.fillStyle = "rgba(12, 24, 34, 0.35)";
  ctx.fillRect(x - width / 2, y - 2 * scale, width, 4 * scale);
  ctx.fillStyle = "#172739";
  ctx.fillRect(x - width / 2, y - height, width, height);
  ctx.fillStyle = obstacle.color || "#d34a37";
  ctx.fillRect(x - width / 2 + 3 * scale, y - height + 4 * scale, width - 6 * scale, height - 8 * scale);
  ctx.fillStyle = "#a9e3ed";
  ctx.fillRect(x - width / 2 + 5 * scale, y - height + 6 * scale, width - 10 * scale, 8 * scale);
  ctx.fillStyle = "#FFE169";
  ctx.fillRect(x - width / 2 + 3 * scale, y - 12 * scale, 5 * scale, 4 * scale);
  ctx.fillRect(x + width / 2 - 8 * scale, y - 12 * scale, 5 * scale, 4 * scale);
  ctx.fillStyle = "#171b24";
  ctx.fillRect(x - width / 2 - 2 * scale, y - 8 * scale, 5 * scale, 8 * scale);
  ctx.fillRect(x + width / 2 - 3 * scale, y - 8 * scale, 5 * scale, 8 * scale);
}

function drawSideObstacle(ctx, obstacle) {
  if (obstacle.type === "ramp") {
    drawRamp(ctx, obstacle);
    return;
  }

  const ground = sideGroundAt(obstacle.x);
  if (obstacle.type === "coin") {
    const centerY = ground - 54 - obstacle.altitude;
    if (state.mode === "jump") {
      drawStar(ctx, obstacle.x, centerY, 12);
    } else {
      drawCoin(ctx, obstacle.x, centerY, 10);
    }
    return;
  }

  const size = 22;
  ctx.fillStyle = "rgba(12, 24, 34, 0.35)";
  ctx.fillRect(obstacle.x - size * 0.9, ground - 1, size * 1.8, 5);
  ctx.fillStyle = "#443c38";
  ctx.beginPath();
  ctx.moveTo(obstacle.x - size, ground);
  ctx.lineTo(obstacle.x - size * 0.72, ground - size * 0.78);
  ctx.lineTo(obstacle.x - size * 0.2, ground - size);
  ctx.lineTo(obstacle.x + size * 0.68, ground - size * 0.72);
  ctx.lineTo(obstacle.x + size, ground);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#8c7661";
  ctx.fillRect(obstacle.x - 7, ground - 17, 8, 4);
}

function drawRider(ctx) {
  if (state.mode !== "road") {
    drawSideRider(ctx);
    return;
  }

  const center = roadCenterAt(0.9) + (state.lanePosition - 1) * roadLaneGapAt(0.9);
  const vibration = Math.sin(state.scroll * 0.35) * (state.speed > 12 ? 1.5 : 0.6);
  const width = 112;
  const height = 205;
  const x = center - width / 2;
  const y = 332 - state.jumpHeight + vibration;

  const shadowScale = Math.max(0.55, 1 - state.jumpHeight / 170);
  ctx.fillStyle = "rgba(12, 24, 34, 0.38)";
  ctx.fillRect(center - 27 * shadowScale, 530, 54 * shadowScale, 7);

  const image = riderSprites[state.player].rear;
  if (image.complete && image.naturalWidth) {
    ctx.drawImage(image, 700, 32, 900, 1650, x, y, width, height);
    return;
  }

  ctx.fillStyle = "#172739";
  ctx.fillRect(center - 27, y + 100, 54, 78);
  ctx.fillStyle = "#d52f36";
  ctx.fillRect(center - 37, y + 148, 74, 37);
  ctx.fillStyle = "#101820";
  ctx.fillRect(center - 25, y + 176, 50, 25);
}

function drawSideRider(ctx) {
  const playerX = 22;
  const width = 160;
  const height = 120;
  const ground = sideGroundAt(playerX + width * 0.58);
  const vibration = state.jumpHeight <= 0 ? Math.sin(state.scroll * 0.45) * (state.speed > 12 ? 1.4 : 0.5) : 0;
  const image = riderSprites[state.player].side;
  const baseSlope = state.mode === "mountain"
    ? Math.atan2(sideGroundAt(playerX + width) - sideGroundAt(playerX), width)
    : 0;
  const airTilt = state.jumpHeight > 0
    ? Math.max(-0.26, Math.min(0.24, -state.jumpVelocity / 1650))
    : 0;

  const shadowScale = Math.max(0.45, 1 - state.jumpHeight / 180);
  ctx.fillStyle = "rgba(12, 24, 34, 0.32)";
  ctx.fillRect(playerX + 35 + (1 - shadowScale) * 47, ground + 3, 94 * shadowScale, 5);

  ctx.save();
  ctx.translate(playerX + width / 2, ground - height * 0.08 - state.jumpHeight + vibration);
  ctx.rotate(baseSlope + airTilt);
  if (image.complete && image.naturalWidth) {
    ctx.drawImage(image, 124, 136, 2028, 1524, -width / 2, -height * 0.92, width, height);
  } else {
    ctx.fillStyle = "#182536";
    ctx.fillRect(-width / 2 + 20, -height * 0.62, width * 0.72, height * 0.42);
    ctx.fillStyle = "#d83332";
    ctx.fillRect(-width / 2 + 48, -height * 0.46, width * 0.48, height * 0.18);
    ctx.fillStyle = "#101820";
    ctx.beginPath();
    ctx.arc(-width / 2 + 42, -height * 0.1, 15, 0, Math.PI * 2);
    ctx.arc(width / 2 - 25, -height * 0.1, 15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDust(ctx) {
  state.dust.forEach((puff) => {
    const alpha = Math.max(0, puff.life / puff.maxLife) * 0.55;
    ctx.fillStyle = `rgba(240, 224, 184, ${alpha})`;
    ctx.fillRect(puff.x, puff.y, puff.size, puff.size);
  });
}

function drawPopups(ctx) {
  ctx.save();
  ctx.font = "bold 14px Courier New, monospace";
  ctx.textAlign = "center";
  state.popups.forEach((popup) => {
    const alpha = Math.max(0, popup.life / popup.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#07152a";
    ctx.fillText(popup.text, popup.x + 1, popup.y + 1);
    ctx.fillStyle = popup.color;
    ctx.fillText(popup.text, popup.x, popup.y);
  });
  ctx.restore();
}

function updateHud() {
  const distance = Math.floor(state.distance);
  distanceDisplay.textContent = `${distance} m`;
  recordDisplay.textContent = `REC. ${Math.max(state.record, distance)} m`;
  coinsDisplay.textContent = `${state.mode === "jump" ? "Estrelas" : "Moedas"} ${state.coins}`;
  speedDisplay.textContent = `${Math.round(state.speed)} km/h`;
  liveBottomSpeed.textContent = `${Math.round(state.speed)} KM/H`;
}

function finishGame(showSummary = true) {
  if (state.view !== "game" && state.view !== "paused") return;
  stopHolding();
  state.view = "home";
  cancelAnimationFrame(state.animationFrame);

  const score = Math.floor(state.distance);
  const finishedMode = state.mode;
  const finishedCoins = state.coins;
  const isRecord = score > state.record;
  if (isRecord) {
    state.record = score;
    safeRecordSave();
  }

  const savedNickname = normalizeNickname(state.nickname);
  const entry = score > 0
    ? {
        playerName: savedNickname || state.player,
        mode: finishedMode,
        distance: score,
        coins: finishedCoins,
        difficulty: state.difficulty,
        sent: false,
        sending: false,
      }
    : null;
  state.pendingScore = entry;

  screen.dataset.view = "home";
  screen.removeAttribute("data-mode");
  screenArt.src = "1000149677.jpg";
  screenArt.alt = "Pai e filho em uma moto vermelha em uma estrada pixel-art";
  liveHud.hidden = true;
  liveBottomSpeed.hidden = true;
  routeBanner.hidden = true;

  if (!showSummary) {
    if (entry) void submitScore(entry);
    closeModal();
    announce("Você voltou ao menu principal.");
    return;
  }

  const collectibleName = finishedMode === "jump" ? "estrelas" : "moedas";
  const nicknameSection = entry && !savedNickname
    ? `
      <div class="inline-score-form">
        <label for="finishNickname">Coloque seu apelido para enviar ao ranking:</label>
        <input id="finishNickname" type="text" maxlength="16" placeholder="Ex.: Piloto da Serra" value="">
        <button class="pixel-button pixel-button--gold" data-action="submit-pending-score">ENVIAR AO RANKING</button>
      </div>
      <p id="scoreSubmitStatus" class="score-status">Sem apelido, será salvo como ${escapeHtml(state.player)} ao sair.</p>`
    : entry
      ? `<p id="scoreSubmitStatus" class="score-status">Enviando ao ranking como ${escapeHtml(savedNickname)}...</p>`
      : "";

  openModal(isRecord ? "NOVO RECORDE!" : "VIAGEM ENCERRADA", `
    <p>${escapeHtml(savedNickname || "Piloto")}, vocês percorreram <strong>${score} m</strong> e encontraram <strong>${finishedCoins} ${collectibleName}</strong>.</p>
    ${nicknameSection}
    <div class="modal__actions">
      <button class="pixel-button pixel-button--gold" data-action="restart">JOGAR DE NOVO</button>
      <button class="pixel-button" data-action="close-modal">VOLTAR AO MENU</button>
    </div>`);

  if (entry && savedNickname) void submitScore(entry);
  announce(`Viagem encerrada. ${score} metros e ${finishedCoins} ${collectibleName}.`);
}

function pauseGame() {
  if (state.view !== "game") return;
  stopHolding();
  state.view = "paused";
  cancelAnimationFrame(state.animationFrame);
  openModal("PAUSA NA ESTRADA", `
    <p>${modes[state.mode].label} • ${Math.floor(state.distance)} m</p>
    <div class="modal__actions">
      <button class="pixel-button pixel-button--gold" data-action="resume">CONTINUAR</button>
      <button class="pixel-button" data-action="restart">RECOMEÇAR</button>
      <button class="pixel-button" data-action="menu">SAIR AO MENU</button>
    </div>`);
}

function resumeGame() {
  closeModal();
  state.view = "game";
  state.lastFrame = performance.now();
  state.animationFrame = requestAnimationFrame(tick);
  announce("Jogo retomado.");
}

function showHelp() {
  openModal("COMO JOGAR", `
    <p>Escolha quem pilota e defina seu <strong>apelido</strong> clicando no nome do jogador ou no botão <strong>Dupla</strong>. Depois toque em <strong>Saltos</strong>, <strong>Rodovia</strong> ou <strong>Serra</strong>.</p>
    <p>Em Saltos, toque em <strong>Pular</strong> ou aperte <strong>Espaço</strong> para saltar as pedras (com salto duplo no ar) e use as rampas amarelas para pegar estrelas. Na Serra, acelere para subir as colinas e use o freio para controlar a moto.</p>
    <p>Na Rodovia, use <strong>←</strong> e <strong>→</strong> ou os botões na tela para trocar de faixa e coletar moedas.</p>
    <p>Faça a maior distância possível. O recorde local e o seu apelido ficam salvos neste navegador e são usados no ranking online.</p>
    <div class="modal__actions"><button class="pixel-button pixel-button--gold" data-action="close-modal">ENTENDI</button></div>`);
}

function showScores() {
  openModal("TOP 10 • RANKING ONLINE", `
    <div id="leaderboardRows"><p>Carregando resultados...</p></div>
    <div class="modal__actions"><button class="pixel-button" data-action="close-modal">VOLTAR</button></div>`);

  const leaderboardRows = modalContent.querySelector("#leaderboardRows");
  if (!supabaseClient) {
    leaderboardRows.innerHTML = `<p>A conexão online não carregou. Seu recorde local: ${state.record} m.</p>`;
    return;
  }

  const currentNick = normalizeNickname(state.nickname).toLowerCase();

  supabaseClient
    .from("scores")
    .select("player_name, mode, distance, coins, difficulty")
    .order("distance", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(10)
    .then(({ data, error }) => {
      if (!leaderboardRows.isConnected) return;
      if (error) {
        console.error("Não foi possível carregar o ranking do Supabase.", error);
        leaderboardRows.innerHTML = `<p>Ranking online indisponível. Confirme se supabase/setup.sql foi executado. Recorde local: ${state.record} m.</p>`;
        return;
      }

      if (!data || !data.length) {
        leaderboardRows.innerHTML = `<p>Ainda não há resultados online.</p>`;
        return;
      }

      leaderboardRows.innerHTML = data.map((entry, index) => {
        const modeName = modes[entry.mode] ? modes[entry.mode].label : "Modo";
        const itemLabel = entry.mode === "jump" ? "★" : "moedas";
        const isSelf = currentNick && normalizeNickname(entry.player_name).toLowerCase() === currentNick;
        return `<div class="score-row${isSelf ? " score-row--self" : ""}"><strong>${index + 1}. ${escapeHtml(entry.player_name)}</strong><span>${entry.distance} m • ${entry.coins ?? 0} ${itemLabel} • ${modeName}</span></div>`;
      }).join("");
    })
    .catch((error) => {
      if (!leaderboardRows.isConnected) return;
      console.error("Falha inesperada ao carregar o ranking do Supabase.", error);
      leaderboardRows.innerHTML = `<p>Ranking online indisponível. Recorde local: ${state.record} m.</p>`;
    });
}

function showSettings() {
  openModal("AJUSTES DA VIAGEM", `
    <div class="setting-row"><span>Dificuldade</span><strong>${state.difficulty}</strong></div>
    <div class="setting-row"><span>Som</span><strong>${state.soundOn ? "ATIVADO" : "MUTADO"}</strong></div>
    <div class="setting-row"><span>Apelido</span><strong>${escapeHtml(normalizeNickname(state.nickname) || "Não definido")}</strong></div>
    <p>Use os botões do menu para alternar dificuldade, som e piloto.</p>
    <div class="modal__actions">
      <button class="pixel-button pixel-button--gold" data-action="difficulty">MUDAR DIFICULDADE</button>
      <button class="pixel-button" data-action="sound">ALTERNAR SOM</button>
      <button class="pixel-button" data-action="player">EDITAR APELIDO</button>
    </div>`);
}

function showGarage() {
  openModal("OFICINA DA TRIUMPH", `
    <p>A moto da dupla é uma clássica vermelha, pronta para pegar estrada. Cada viagem marca uma nova lembrança de pai e filho.</p>
    <div class="status-pill">TRIUMPH • VERMELHA</div>
    <div class="modal__actions"><button class="pixel-button pixel-button--gold" data-action="close-modal">FECHOU!</button></div>`);
}

function showTrips() {
  openModal("DIÁRIO DE VIAGENS", `
    <div class="score-row"><span>Saltos</span><strong>${state.record} m</strong></div>
    <div class="score-row"><span>Rodovia</span><strong>BR-101</strong></div>
    <div class="score-row"><span>Serra</span><strong>Serra da Graciosa</strong></div>
    <p>Escolha uma rota na tela inicial para começar a próxima viagem.</p>`);
}

function toggleSound() {
  state.soundOn = !state.soundOn;
  document.querySelectorAll('[data-action="sound"]').forEach((button) => {
    button.setAttribute("aria-pressed", String(!state.soundOn));
    button.setAttribute("aria-label", state.soundOn ? "Desligar som" : "Ligar som");
  });
  announce(state.soundOn ? "Som ativado." : "Som desligado.");
}

function changeDifficulty() {
  const index = difficultyOrder.indexOf(state.difficulty);
  state.difficulty = difficultyOrder[(index + 1) % difficultyOrder.length];
  savePreferences();
  announce(`Dificuldade ${state.difficulty.toLowerCase()}.`);
  if (modal.open && modalContent.querySelector(".setting-row")) showSettings();
}

function act(action, mode) {
  if (action === "close-modal") {
    closeModal();
    return;
  }
  if (action === "scores") return showScores();
  if (action === "settings") return showSettings();
  if (action === "garage") return showGarage();
  if (action === "help") return showHelp();
  if (action === "crew") return startPicker();
  if (action === "trips") return showTrips();
  if (action === "player") return startPicker();
  if (action === "select-mode") {
    state.mode = mode;
    return startGame();
  }
  if (action === "language") {
    announce("O protótipo está em português.");
    return openModal("IDIOMA", `<p>Esta versão está em português do Brasil.</p><div class="modal__actions"><button class="pixel-button pixel-button--gold" data-action="close-modal">OK</button></div>`);
  }
  if (action === "radio") {
    state.radio = (state.radio + 1) % stations.length;
    announce(`Estação ${stations[state.radio]}.`);
    return openModal("RÁDIO DA ESTRADA", `<p>Estação selecionada: <strong>${stations[state.radio]}</strong>.</p><div class="modal__actions"><button class="pixel-button pixel-button--gold" data-action="radio">TROCAR ESTAÇÃO</button><button class="pixel-button" data-action="close-modal">FECHAR</button></div>`);
  }
  if (action === "sound") return toggleSound();
  if (action === "difficulty") return changeDifficulty();
  if (action === "start-game") return startGame();
  if (action === "select-player") {
    syncNicknameFromModal("#nickname");
    savePreferences();
    syncPlayerLabel();
    void syncExistingScoresName(state.nickname);
    if (modal.open) modal.close();
    announce(`${getPlayerDisplayName()} salvo como piloto.`);
    return;
  }
  if (action === "submit-pending-score") {
    syncNicknameFromModal("#finishNickname");
    if (state.pendingScore) {
      state.pendingScore.playerName = getPlayerDisplayName();
      void submitScore(state.pendingScore);
    }
    void syncExistingScoresName(state.nickname);
    return;
  }
  if (action === "menu") return finishGame(true);
  if (action === "restart") {
    if (state.view === "paused" && Math.floor(state.distance) > 0) {
      const runScore = Math.floor(state.distance);
      if (runScore > state.record) {
        state.record = runScore;
        safeRecordSave();
      }
      state.pendingScore = {
        playerName: getPlayerDisplayName(),
        mode: state.mode,
        distance: runScore,
        coins: state.coins,
        difficulty: state.difficulty,
        sent: false,
        sending: false,
      };
    }
    flushPendingScore();
    if (modal.open) modal.close();
    return startGame();
  }
  if (action === "pause") return pauseGame();
  if (action === "resume") return resumeGame();
    if (action === "accelerate") {
    if (state.view !== "game") return;
    state.speed = Math.min(state.speed + 8, speedProfiles[state.difficulty].cap);
    updateHud();
    announce(`Acelerando. ${Math.round(state.speed)} quilômetros por hora.`);
    return;
  }
  if (action === "brake") {
    if (state.view !== "game") return;
    state.speed = Math.max(12, state.speed - 12);
    updateHud();
    announce(`Freando. ${Math.round(state.speed)} quilômetros por hora.`);
    return;
  }
  if (action === "jump") {
    if (state.view !== "game") return;
    if (state.jumpHeight <= 0 && state.jumpVelocity <= 0) {
      state.jumpVelocity = 420;
      state.jumpCount = 1;
    } else if (state.jumpHeight > 25 && state.jumpCount < 2) {
      state.jumpVelocity = 300;
      state.jumpCount += 1;
    }
    announce(state.jumpCount === 2 ? "Salto duplo!" : "Saltando para evitar obstáculos.");
    return;
  }
  if (action === "left" || action === "right") {
    if (state.view !== "game") return;
    state.lane = Math.max(0, Math.min(2, state.lane + (action === "left" ? -1 : 1)));
    routeBanner.textContent = `BR-101 • FAIXA ${state.lane + 1}`;
    updateHud();
    announce(`Faixa ${state.lane + 1}.`);
  }
}

document.addEventListener("input", (event) => {
  if (event.target.id === "nickname" || event.target.id === "finishNickname") {
    state.nickname = normalizeNickname(event.target.value);
    savePreferences();
    syncPlayerLabel();
  }
});

document.addEventListener("click", (event) => {
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    act(actionButton.dataset.action, actionButton.dataset.mode);
    return;
  }

  const playerChoice = event.target.closest("[data-player]");
  if (playerChoice) {
    syncNicknameFromModal("#nickname");
    state.player = playerChoice.dataset.player;
    savePreferences();
    syncPlayerLabel();
    modalContent.querySelectorAll("[data-player]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.player === state.player);
      button.setAttribute("aria-pressed", String(button.dataset.player === state.player));
    });
    const hint = modalContent.querySelector(".modal__hint");
    if (hint) {
      hint.textContent = `Salvo automaticamente neste navegador. Se deixar em branco, entra no ranking como ${state.player}.`;
    }
    announce(`${state.player} vai pilotar.`);
  }
});

document.addEventListener("pointerdown", (event) => {
  const control = event.target.closest('[data-action="accelerate"], [data-action="brake"]');
  if (!control || state.view !== "game") return;
  window.clearInterval(state.holdTimer);
  state.holdTimer = window.setInterval(() => act(control.dataset.action), 220);
});

function stopHolding() {
  window.clearInterval(state.holdTimer);
  state.holdTimer = 0;
}

document.addEventListener("pointerup", stopHolding);
document.addEventListener("pointercancel", stopHolding);
window.addEventListener("blur", stopHolding);

document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target.id === "nickname") {
    event.preventDefault();
    const launchBtn = modalContent.querySelector('[data-action="start-game"], [data-action="select-player"]');
    if (launchBtn) launchBtn.click();
    return;
  }
  if (event.key === "Enter" && event.target.id === "finishNickname") {
    event.preventDefault();
    act("submit-pending-score");
    return;
  }
  if (event.key === "Escape" && state.view === "paused") {
    resumeGame();
    return;
  }
  if (state.view !== "game") return;
  if (event.code === "Space" && event.target.closest("button")) return;
  if (event.code === "Space" || event.key === "ArrowUp") {
    event.preventDefault();
    act(state.mode === "road" ? "accelerate" : "jump");
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    act(state.mode === "road" ? "left" : "brake");
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    act(state.mode === "road" ? "right" : "accelerate");
  }
});

modal.addEventListener("click", (event) => {
  if (event.target === modal) closeModal();
});

modal.addEventListener("close", () => {
  syncNicknameFromModal("#nickname");
  if (state.view === "paused") {
    resumeGame();
    return;
  }
  if (state.view === "home") flushPendingScore();
});

syncPlayerLabel();
