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
const supabaseClient = window.supabase && window.PAI_FILHO_SUPABASE
  ? window.supabase.createClient(window.PAI_FILHO_SUPABASE.url, window.PAI_FILHO_SUPABASE.publishableKey)
  : null;

const modes = {
  jump: { label: "Saltos", prompt: "Desvie dos obstáculos com Pular ou Espaço." },
  road: { label: "Rodovia", prompt: "Use as setas para trocar de faixa e desviar." },
  mountain: { label: "Serra", prompt: "Acelere, pule os obstáculos e pegue moedas." },
};

const canvasWidth = 360;
const canvasHeight = 640;
gameCanvas.width = canvasWidth;
gameCanvas.height = canvasHeight;
gameContext.imageSmoothingEnabled = false;

const riderSprites = {
  Pai: new Image(),
  Filho: new Image(),
};
riderSprites.Pai.src = "1000149687_pai_motorista.png";
riderSprites.Filho.src = "1798407450530_filho_motorista.png";
Object.entries(riderSprites).forEach(([player, image]) => {
  image.onerror = () => {
    console.error(`Não foi possível carregar o sprite do piloto ${player}.`);
    if (state.view === "game") announce("Não foi possível carregar a imagem da moto.");
  };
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

const storedDifficulty = readPreference("pai-filho-difficulty", "NORMAL");
const storedRecord = Number(readPreference("pai-filho-record", "0"));

const state = {
  view: "home",
  mode: null,
  player: readPreference("pai-filho-player", "Filho") === "Pai" ? "Pai" : "Filho",
  nickname: readPreference("pai-filho-nickname", ""),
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
  obstacleTimer: 1.2,
  hitFlash: 0,
  holdTimer: 0,
  record: Number.isFinite(storedRecord) ? storedRecord : 0,
};

const stations = ["NEON FM", "ESTRADA 80", "SERRA SONORA"];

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

function closeModal() {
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
    localStorage.setItem("pai-filho-nickname", state.nickname);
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
    <label for="nickname">Apelido (opcional)</label>
    <input id="nickname" type="text" maxlength="16" placeholder="Ex.: Piloto da Serra" value="${escapeAttribute(state.nickname)}">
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

async function submitScore(distance) {
  try {
    const player = await getAnonymousPlayer();
    const { error } = await supabaseClient.from("scores").insert({
      player_id: player.id,
      player_name: state.nickname || state.player,
      mode: state.mode,
      distance,
      coins: state.coins,
      difficulty: state.difficulty,
    });
    if (error) throw error;
    announce("Resultado enviado ao ranking online.");
  } catch (error) {
    console.error("Não foi possível enviar o resultado ao Supabase.", error);
    announce("Resultado mantido neste navegador; não foi possível enviá-lo ao ranking online.");
  }
}

function startGame() {
  if (!state.mode || !modes[state.mode]) return;
  const nickname = modal.open ? modalContent.querySelector("#nickname") : null;
  if (nickname) state.nickname = nickname.value.trim().slice(0, 16);
  savePreferences();
  closeModal();
  state.view = "game";
  state.distance = 0;
  state.coins = 0;
  const speedProfile = speedProfiles[state.difficulty];
  state.speed = state.mode === "road" ? speedProfile.road : speedProfile.offroad;
  state.lane = 1;
  state.lanePosition = 1;
  state.jumpHeight = 0;
  state.jumpVelocity = 0;
  state.jumpCount = 0;
  state.scroll = 0;
  state.obstacles = [];
  state.obstacleTimer = 1.1;
  state.hitFlash = 0;
  screen.dataset.view = "game";
  screen.dataset.mode = state.mode;
  liveHud.hidden = false;
  liveBottomSpeed.hidden = state.mode === "road";
  routeBanner.hidden = false;
  routeBanner.textContent = state.mode === "road"
    ? "BR-101 • TROQUE DE FAIXA"
    : state.mode === "jump"
      ? "SALTOS • PULE OS OBSTÁCULOS"
      : "SERRA • PULE E COLETE MOEDAS";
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
  state.lanePosition += (state.lane - state.lanePosition) * Math.min(1, elapsed * 9);
  updateJump(elapsed);
  updateObstacles(elapsed);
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
  }
}

function updateObstacles(elapsed) {
  state.obstacleTimer -= elapsed;
  if (state.obstacleTimer <= 0) {
    const coin = Math.random() < 0.38;
    state.obstacles.push({
      type: coin ? "coin" : "hazard",
      lane: state.mode === "road" ? Math.floor(Math.random() * 3) : 1,
      progress: 0,
      resolved: false,
    });
    state.obstacleTimer = Math.max(0.9, 1.8 - state.speed / 190) + Math.random() * 0.45;
  }

  state.obstacles.forEach((obstacle) => {
    obstacle.progress += elapsed * (0.28 + state.speed / 260);
    if (obstacle.resolved || obstacle.progress < 0.88) return;
    obstacle.resolved = true;
    if (obstacle.lane !== (state.mode === "road" ? state.lane : 1)) return;
    if (obstacle.type === "coin") {
      state.coins += 1;
    } else if (state.jumpHeight < 38) {
      state.speed = Math.max(12, state.speed - 20);
      state.hitFlash = 0.38;
      announce("Obstáculo! Acelere para recuperar velocidade.");
    }
  });
  state.obstacles = state.obstacles.filter((obstacle) => obstacle.progress < 1.08);
}

function roadCenterAt(progress) {
  const curve = state.mode === "mountain"
    ? Math.sin(state.scroll / 175 + progress * 2.5) * 24 * progress
    : state.mode === "jump"
      ? Math.sin(state.scroll / 220) * 7 * progress
      : 0;
  return canvasWidth / 2 + curve;
}

function drawGame() {
  const ctx = gameContext;
  const palette = {
    jump: {
      skyTop: "#54b8e4", skyBottom: "#d8f0bd", far: "#79ad74", near: "#41764e",
      road: "#8a6041", shoulder: "#bd9460", line: "#f8e5a5",
    },
    road: {
      skyTop: "#263f62", skyBottom: "#e58a58", far: "#596777", near: "#354b4a",
      road: "#3d4149", shoulder: "#77736a", line: "#f7e6a3",
    },
    mountain: {
      skyTop: "#65b8d5", skyBottom: "#e6e1ad", far: "#718d7b", near: "#385e48",
      road: "#55545a", shoulder: "#a18b68", line: "#f7e6a3",
    },
  }[state.mode];

  drawSky(ctx, palette);
  drawScenery(ctx, palette);
  drawRoad(ctx, palette);
  state.obstacles.forEach((obstacle) => drawObstacle(ctx, obstacle));
  drawRider(ctx);
  if (state.hitFlash > 0) {
    ctx.fillStyle = `rgba(210, 45, 37, ${state.hitFlash * 0.42})`;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }
}

function drawSky(ctx, palette) {
  const sky = ctx.createLinearGradient(0, 0, 0, 230);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvasWidth, 230);
  ctx.fillStyle = state.mode === "road" ? "#ffcd76" : "#fff0a8";
  ctx.fillRect(278, 51, 30, 30);
  ctx.fillStyle = "#fff6cf";
  const cloudShift = Math.floor(state.scroll * 0.08) % 440;
  [42, 166, 297].forEach((baseX, index) => {
    const x = (baseX - cloudShift + 440) % 440 - 40;
    const y = 54 + index * 27;
    ctx.fillRect(x, y, 35, 7);
    ctx.fillRect(x + 8, y - 6, 18, 8);
  });
}

function drawScenery(ctx, palette) {
  ctx.fillStyle = palette.far;
  ctx.beginPath();
  ctx.moveTo(0, 205);
  for (let x = 0; x <= canvasWidth + 40; x += 40) {
    const peak = 148 + ((x * 17) % 38);
    ctx.lineTo(x, peak);
    ctx.lineTo(x + 20, 205);
  }
  ctx.lineTo(canvasWidth, 245);
  ctx.lineTo(0, 245);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = palette.near;
  ctx.fillRect(0, 205, canvasWidth, canvasHeight - 205);
  if (state.mode === "road") {
    const shift = Math.floor(state.scroll * 0.22) % 52;
    for (let index = 0; index < 9; index += 1) {
      const x = index * 52 - shift;
      const height = 22 + (index * 19) % 44;
      ctx.fillStyle = index % 2 ? "#354559" : "#465668";
      ctx.fillRect(x, 205 - height, 38, height);
      ctx.fillStyle = "#f4c877";
      for (let windowY = 0; windowY < height - 8; windowY += 12) {
        ctx.fillRect(x + 7, 210 - height + windowY, 5, 5);
        ctx.fillRect(x + 23, 210 - height + windowY, 5, 5);
      }
    }
    return;
  }

  const shift = Math.floor(state.scroll * 0.45) % 74;
  for (let y = 228; y < 650; y += 74) {
    const progress = (y - 210) / 430;
    const treeSize = 9 + progress * 17;
    const sideOffset = 18 + progress * 58;
    const center = roadCenterAt(progress);
    drawTree(ctx, center - sideOffset - treeSize, y - shift % 74, treeSize, "#28553f");
    drawTree(ctx, center + sideOffset + treeSize, y - shift % 74, treeSize, "#28553f");
  }
}

function drawTree(ctx, x, y, size, color) {
  ctx.fillStyle = "#694a35";
  ctx.fillRect(Math.round(x - size / 7), y - size * 0.4, size / 3, size);
  ctx.fillStyle = color;
  ctx.fillRect(x - size / 2, y - size, size, size * 0.63);
  ctx.fillRect(x - size * 0.35, y - size * 1.2, size * 0.7, size * 0.45);
}

function drawRoad(ctx, palette) {
  const top = 210;
  const bottom = canvasHeight;
  const topCenter = roadCenterAt(0);
  const bottomCenter = roadCenterAt(1);
  const topHalf = 16;
  const bottomHalf = 156;

  ctx.fillStyle = palette.shoulder;
  ctx.beginPath();
  ctx.moveTo(topCenter - topHalf - 7, top);
  ctx.lineTo(bottomCenter - bottomHalf - 18, bottom);
  ctx.lineTo(bottomCenter + bottomHalf + 18, bottom);
  ctx.lineTo(topCenter + topHalf + 7, top);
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
    ctx.moveTo(topCenter + direction * (topHalf - 3), top);
    ctx.lineTo(bottomCenter + direction * (bottomHalf - 5), bottom);
    ctx.stroke();
  });

  for (let index = -1; index <= 1; index += 2) {
    for (let dash = 0; dash < 13; dash += 1) {
      const progress = (dash / 13 + (state.scroll / 120) % 1) % 1;
      const y = top + progress * (bottom - top);
      const center = roadCenterAt(progress);
      const laneGap = 9 + progress * 84;
      const dashHeight = 3 + progress * 14;
      const dashWidth = 2 + progress * 2;
      ctx.fillStyle = palette.line;
      ctx.fillRect(center + index * laneGap / 2 - dashWidth / 2, y, dashWidth, dashHeight);
    }
  }
}

function drawObstacle(ctx, obstacle) {
  const progress = Math.min(obstacle.progress, 1);
  const y = 210 + progress * 385;
  const laneGap = 18 + progress * 75;
  const lane = state.mode === "road" ? obstacle.lane : 1;
  const x = roadCenterAt(progress) + (lane - 1) * laneGap;
  const scale = 0.45 + progress * 1.1;
  if (obstacle.type === "coin") {
    ctx.fillStyle = "#8b5a16";
    ctx.fillRect(x - 9 * scale, y - 12 * scale, 18 * scale, 24 * scale);
    ctx.fillStyle = "#ffd343";
    ctx.fillRect(x - 6 * scale, y - 10 * scale, 12 * scale, 20 * scale);
    ctx.fillStyle = "#fff2ad";
    ctx.fillRect(x - 2 * scale, y - 7 * scale, 3 * scale, 13 * scale);
    return;
  }

  if (state.mode === "road") {
    const width = 24 * scale;
    const height = 31 * scale;
    ctx.fillStyle = "#172739";
    ctx.fillRect(x - width / 2, y - height, width, height);
    ctx.fillStyle = "#d34a37";
    ctx.fillRect(x - width / 2 + 3 * scale, y - height + 4 * scale, width - 6 * scale, height - 8 * scale);
    ctx.fillStyle = "#a9e3ed";
    ctx.fillRect(x - width / 2 + 5 * scale, y - height + 6 * scale, width - 10 * scale, 8 * scale);
    ctx.fillStyle = "#171b24";
    ctx.fillRect(x - width / 2 - 2 * scale, y - 8 * scale, 5 * scale, 8 * scale);
    ctx.fillRect(x + width / 2 - 3 * scale, y - 8 * scale, 5 * scale, 8 * scale);
  } else {
    const size = 17 * scale;
    ctx.fillStyle = "#673f29";
    ctx.fillRect(x - size, y - size * 0.55, size * 2, size * 0.55);
    ctx.fillStyle = "#b76c3e";
    ctx.fillRect(x - size * 0.7, y - size, size * 1.4, size * 0.45);
    ctx.fillStyle = "#e7a35a";
    ctx.fillRect(x - size * 0.3, y - size * 0.85, size * 0.5, size * 0.25);
  }
}

function drawRider(ctx) {
  const laneGap = 18 + 0.9 * 75;
  const center = roadCenterAt(0.9) + (state.lanePosition - 1) * laneGap;
  const bob = Math.sin(state.scroll * 0.08) * 2;
  const width = 112;
  const height = 205;
  const x = center - width / 2;
  const y = 332 - state.jumpHeight + bob;
  ctx.fillStyle = "rgba(12, 24, 34, 0.38)";
  ctx.fillRect(center - 27, 530, 54, 7);

  const image = riderSprites[state.player];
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

function updateHud() {
  const distance = Math.floor(state.distance);
  distanceDisplay.textContent = `${distance} m`;
  recordDisplay.textContent = `REC. ${Math.max(state.record, distance)} m`;
  coinsDisplay.textContent = `Moedas ${state.coins}`;
  speedDisplay.textContent = `${Math.round(state.speed)} km/h`;
  liveBottomSpeed.textContent = `${Math.round(state.speed)} KM/H`;
}

function finishGame(showSummary = true) {
  if (state.view !== "game" && state.view !== "paused") return;
  stopHolding();
  state.view = "home";
  cancelAnimationFrame(state.animationFrame);
  const score = Math.floor(state.distance);
  const isRecord = score > state.record;
  if (isRecord) {
    state.record = score;
    safeRecordSave();
  }
  if (score > 0) void submitScore(score);
  screen.dataset.view = "home";
  screen.removeAttribute("data-mode");
  screenArt.src = "1000149677.jpg";
  screenArt.alt = "Pai e filho em uma moto vermelha em uma estrada pixel-art";
  liveHud.hidden = true;
  liveBottomSpeed.hidden = true;
  routeBanner.hidden = true;
  if (!showSummary) {
    closeModal();
    announce("Você voltou ao menu principal.");
    return;
  }
  openModal(isRecord ? "NOVO RECORDE!" : "VIAGEM ENCERRADA", `
    <p>${escapeHtml(state.nickname || "Piloto")}, vocês percorreram <strong>${score} m</strong> e encontraram <strong>${state.coins} moedas</strong>.</p>
    <div class="modal__actions">
      <button class="pixel-button pixel-button--gold" data-action="restart">JOGAR DE NOVO</button>
      <button class="pixel-button" data-action="close-modal">VOLTAR AO MENU</button>
    </div>`);
  announce(`Viagem encerrada. ${score} metros e ${state.coins} moedas.`);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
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
    <p>Escolha quem pilota no botão <strong>Dupla</strong>. Depois toque em <strong>Saltos</strong>, <strong>Rodovia</strong> ou <strong>Serra</strong> para começar direto com esse piloto.</p>
    <p>Em Saltos e Serra, toque em <strong>Pular</strong> ou aperte <strong>Espaço</strong> para saltar os obstáculos; mantenha <strong>Acelerar</strong> pressionado para ganhar velocidade.</p>
    <p>Na Rodovia, use <strong>←</strong> e <strong>→</strong> ou os botões na tela para trocar de faixa. O jogo também funciona por toque no celular.</p>
    <p>Faça a maior distância possível. O recorde local fica neste navegador; resultados concluídos também podem aparecer no ranking online.</p>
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

  supabaseClient
    .from("scores")
    .select("player_name, mode, distance, difficulty")
    .order("distance", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(10)
    .then(({ data, error }) => {
      if (!leaderboardRows.isConnected) return;
      if (error) {
        console.error("Não foi possível carregar o ranking do Supabase.", error);
        leaderboardRows.innerHTML = `<p>Ranking online indisponível. Confirme se supabase\\setup.sql foi executado. Recorde local: ${state.record} m.</p>`;
        return;
      }

      if (!data || !data.length) {
        leaderboardRows.innerHTML = `<p>Ainda não há resultados online.</p>`;
        return;
      }

      leaderboardRows.innerHTML = data.map((entry, index) => {
        const modeName = modes[entry.mode] ? modes[entry.mode].label : "Modo";
        return `<div class="score-row"><strong>${index + 1}. ${escapeHtml(entry.player_name)}</strong><span>${entry.distance} m • ${modeName}</span></div>`;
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
    <p>Use os botões do menu para alternar dificuldade e som.</p>
    <div class="modal__actions">
      <button class="pixel-button pixel-button--gold" data-action="difficulty">MUDAR DIFICULDADE</button>
      <button class="pixel-button" data-action="sound">ALTERNAR SOM</button>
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
    const nickname = modalContent.querySelector("#nickname");
    if (nickname) state.nickname = nickname.value.trim().slice(0, 16);
    savePreferences();
    closeModal();
    announce(`${state.player} selecionado como piloto.`);
    return;
  }
  if (action === "pause") return pauseGame();
  if (action === "resume") return resumeGame();
  if (action === "menu") return finishGame(false);
  if (action === "restart") {
    closeModal();
    return startGame();
  }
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

document.addEventListener("click", (event) => {
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    act(actionButton.dataset.action, actionButton.dataset.mode);
    return;
  }

  const playerChoice = event.target.closest("[data-player]");
  if (playerChoice) {
    state.player = playerChoice.dataset.player;
    savePreferences();
    modalContent.querySelectorAll("[data-player]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.player === state.player);
      button.setAttribute("aria-pressed", String(button.dataset.player === state.player));
    });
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
  if (state.view === "paused") resumeGame();
});
