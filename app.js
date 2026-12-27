const screen = document.querySelector("#gameScreen");
const screenArt = document.querySelector("#screenArt");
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
  jump: { label: "Saltos", art: "1000149678.jpg", prompt: "Toque em Pular ou aperte Espaço." },
  road: { label: "Rodovia", art: "1000149679.jpg", prompt: "Use as setas para trocar de faixa e acelerar." },
  mountain: { label: "Serra", art: "1000149678.jpg", prompt: "Acelere e pule para coletar moedas na serra." },
};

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
  lastFrame: 0,
  animationFrame: 0,
  jumpUntil: 0,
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
  const nickname = modalContent.querySelector("#nickname");
  if (nickname) state.nickname = nickname.value.trim().slice(0, 16);
  savePreferences();
  closeModal();
  state.view = "game";
  state.distance = 0;
  state.coins = 0;
  const speedProfile = speedProfiles[state.difficulty];
  state.speed = state.mode === "road" ? speedProfile.road : speedProfile.offroad;
  state.lane = 1;
  state.jumpUntil = 0;
  screen.dataset.view = "game";
  screen.dataset.mode = state.mode;
  screenArt.src = modes[state.mode].art;
  screenArt.alt = `Tela de jogo ${modes[state.mode].label.toLowerCase()} pixel-art`;
  liveHud.hidden = false;
  liveBottomSpeed.hidden = state.mode === "road";
  routeBanner.hidden = false;
  routeBanner.textContent = state.mode === "road"
    ? "BR-101 • MANTENHA A ROTA"
    : `${modes[state.mode].label.toUpperCase()} • PEGUE AS MOEDAS`;
  updateHud();
  announce(`${modes[state.mode].label}. ${modes[state.mode].prompt}`);
  state.lastFrame = performance.now();
  state.animationFrame = requestAnimationFrame(tick);
}

function tick(now) {
  if (state.view !== "game") return;
  const elapsed = Math.min((now - state.lastFrame) / 1000, 0.1);
  state.lastFrame = now;
  state.distance += state.speed * elapsed / 3.6;
  updateHud();
  state.animationFrame = requestAnimationFrame(tick);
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
    <p>Escolha um modo e um piloto. Em Saltos e Serra, toque em <strong>Pular</strong> ou aperte <strong>Espaço</strong> para saltar; mantenha <strong>Acelerar</strong> pressionado para ganhar velocidade.</p>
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
  if (action === "select-mode") return startPicker(mode);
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
    state.coins += 1;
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
    const now = performance.now();
    if (state.jumpUntil > 0 && now - state.jumpUntil < 700) {
      state.coins += 3;
      announce("Salto duplo! Três moedas.");
    } else {
      state.coins += 1;
      announce("Salto! Uma moeda.");
    }
    state.jumpUntil = now;
    state.speed = Math.min(state.speed + 3, speedProfiles[state.difficulty].cap);
    updateHud();
    return;
  }
  if (action === "left" || action === "right") {
    if (state.view !== "game") return;
    state.lane = Math.max(0, Math.min(2, state.lane + (action === "left" ? -1 : 1)));
    state.coins += 1;
    routeBanner.textContent = `BR-101 • FAIXA ${state.lane + 1} • MANTENHA A ROTA`;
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
