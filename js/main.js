import { DEFENSES, MISSIONS, RULES, STAGES, THREAT_KEYS } from './config.js';
import {
  approveJob, createGame, on, placeDefense, rejectJob, repairJob, resetGame,
  resolveDebt, revokeExposure, sellDefense, startGame, update, upgradeDefense,
} from './state.js';
import { defenseById, installedDefense, nextThreat, stageById, unresolvedDebts, unresolvedExposures } from './rules.js';
import { createEffects } from './effects.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { loadProgress, saveProgress, recordCards, recordResult } from './progress.js';
import { t, loc, getLang, setLang } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const outcomeKeys = { victory: 'outcomeVictory', health: 'outcomeHealth', target: 'outcomeTarget', unresolved: 'outcomeUnresolved' };
const STEP = 1 / 60;

let storage = null;
try { storage = window.localStorage; }
catch (error) { console.warn('Local storage unavailable:', error.message); }
const loaded = loadProgress(storage);
const progress = loaded.data;
setLang(progress.lang);

const seedText = new URLSearchParams(location.search).get('seed');
const seed = seedText === null ? crypto.getRandomValues(new Uint32Array(1))[0] : Number(seedText);
if ((seedText !== null && !/^\d+$/.test(seedText)) || !Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
  throw new RangeError('seed must be an unsigned 32-bit integer');
}

const game = createGame({ seed });
const ui = {
  paused: false,
  menuOpen: false,
  dialog: null,
  lastResult: null,
  muted: progress.muted,
  reduced: progress.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches,
  speed: 1,
  menuMission: game.missionId,
  selectedDefense: DEFENSES[0].id,
  selectedStage: DEFENSES[0].stage,
};
const canvas = $('board');
const fx = createEffects(game, ui);
const renderer = createRenderer(canvas, game, fx, ui);
const audio = createAudio({ muted: ui.muted });
let installedKey = '', responseKey = '';

function persist() {
  Object.assign(progress, { lang: getLang(), muted: ui.muted, reduced: ui.reduced });
  if (storage) hud.warning(saveProgress(storage, progress));
}

function formatTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function activityText(entry) {
  const vars = { ...entry.vars };
  if (vars.mission) vars.mission = t(MISSIONS.find((item) => item.id === vars.mission).title);
  if (vars.defense) vars.defense = t(defenseById(vars.defense).title);
  if (vars.threat) vars.threat = t(THREAT_KEYS[vars.threat]);
  if (vars.reason) vars.reason = t(outcomeKeys[vars.reason] || vars.reason);
  return t(entry.key, vars);
}

function timelineItem(entry) {
  return `<li><time>${esc(formatTime(entry.time))}</time> ${esc(activityText(entry))}</li>`;
}

function menuContent() {
  const options = MISSIONS.map((mission) =>
    `<option value="${esc(mission.id)}"${mission.id === ui.menuMission ? ' selected' : ''}>${esc(t(mission.title))}</option>`).join('');
  const mission = MISSIONS.find((item) => item.id === ui.menuMission);
  return `<div class="mission-choice">
    <label for="mission-select">${esc(t('chooseMission'))}</label>
    <select id="mission-select">${options}</select>
    <p id="mission-detail">${esc(t(mission.detail))}</p>
    <p>${esc(t('missionHint'))}</p>
  </div><button class="dialog-language" type="button" data-action="toggleLang" aria-label="${esc(t('langSwitch'))}">${esc(t('lang'))}</button>`;
}

function resultContent(result) {
  return `<p class="result-outcome">${esc(t(outcomeKeys[result.reason]))}</p>
    <dl class="result-stats">
      <div><dt>${esc(t('resultShipped'))}</dt><dd>${result.shipped} / ${result.goal}</dd></div>
      <div><dt>${esc(t('resultBlocked'))}</dt><dd>${result.blocked}</dd></div>
      <div><dt>${esc(t('resultProblems'))}</dt><dd>${result.problems}</dd></div>
    </dl>
    <p>${esc(t('resultRemaining', { secrets: result.unresolvedSecrets, debts: result.unresolvedDebts }))}</p>
    <h3>${esc(t('timeline'))}</h3>
    <ol class="timeline">${result.timeline.map(timelineItem).join('')}</ol>
    <button class="dialog-language" type="button" data-action="toggleLang" aria-label="${esc(t('langSwitch'))}">${esc(t('lang'))}</button>`;
}

function updateDefenseDescription() {
  const defense = defenseById(ui.selectedDefense);
  $('defense-description').textContent = t(defense.detail);
  $('defense-location').textContent = t('allowedStage', { stage: t(stageById(defense.stage).label), cost: defense.cost });
}

function populateSelects() {
  $('defense-select').innerHTML = DEFENSES.map((defense) =>
    `<option value="${esc(defense.id)}">${esc(t(defense.title))}</option>`).join('');
  $('stage-select').innerHTML = STAGES.map((stage) =>
    `<option value="${esc(stage.id)}">${esc(t(stage.label))}</option>`).join('');
  $('stage-index').innerHTML = STAGES.map((stage) => `<li>${esc(t(stage.label))}</li>`).join('');
  $('defense-select').value = ui.selectedDefense;
  $('stage-select').value = ui.selectedStage;
  updateDefenseDescription();
  installedKey = '';
  responseKey = '';
}

function renderInstalled() {
  const key = `${getLang()}:${game.status}:${JSON.stringify(game.defenses)}`;
  if (key === installedKey) return;
  installedKey = key;
  const list = $('installed-list');
  const focused = document.activeElement;
  const focusWasInside = list.contains(focused);
  list.innerHTML = game.defenses.length ? game.defenses.map((placed) => {
    const defense = defenseById(placed.id);
    const refund = Math.floor((defense.cost + (placed.level === 2 ? RULES.upgradeCost : 0)) / 2);
    return `<div class="installed-item">
      <div class="installed-name"><strong>${esc(t(defense.title))}</strong><small>${esc(t('defenseLevel', { level: placed.level }))} · ${esc(t(stageById(placed.stage).label))}</small></div>
      <div class="mini-actions">
        <button data-operation="upgrade" data-id="${esc(placed.id)}"${placed.level === 2 || game.status !== 'playing' ? ' disabled' : ''}>${esc(t('upgrade', { cost: RULES.upgradeCost }))}</button>
        <button data-operation="sell" data-id="${esc(placed.id)}"${game.status !== 'playing' ? ' disabled' : ''}>${esc(t('sell', { refund }))}</button>
      </div>
    </div>`;
  }).join('') : `<p class="muted small">${esc(t('noDefenses'))}</p>`;
  if (focusWasInside && !focused?.isConnected) $('defense-select').focus();
}

function renderResponses() {
  const jobs = game.jobs.filter((job) => job.state === 'held' || job.state === 'repairing');
  const exposures = game.exposures.filter((item) => item.revealed && !item.revoked);
  const debts = game.debts.filter((item) => item.revealed && !item.resolved);
  const key = `${getLang()}:${game.status}:${JSON.stringify([jobs.map(({ id, type, issue, state, holdReason }) => ({ id, type, issue, state, holdReason })), exposures, debts, Boolean(installedDefense(game, 'autofix'))])}`;
  if (key === responseKey) return;
  responseKey = key;
  const list = $('response-list');
  const focused = document.activeElement;
  const focusWasInside = list.contains(focused);
  const held = jobs.map((job) => {
    const title = t('heldItem', { id: job.id, threat: t(THREAT_KEYS[job.type]) });
    if (job.state === 'repairing') {
      return `<article class="response-card"><strong>${esc(title)}</strong><p>${esc(t('repairInProgress'))}</p></article>`;
    }
    const primary = job.holdReason === 'holdApproval'
      ? `<button data-operation="approve" data-id="${job.id}">${esc(t('approve'))}</button>`
      : `<button data-operation="repair" data-id="${job.id}">${esc(t('repair'))}</button>`;
    const autofix = job.issue === 'code' && installedDefense(game, 'autofix')
      ? `<button data-operation="autofix" data-id="${job.id}">${esc(t('autofix'))}</button>` : '';
    return `<article class="response-card"><strong>${esc(title)}</strong><p>${esc(t(job.holdReason))}</p>
      <div class="mini-actions">${primary}${autofix}<button data-operation="reject" data-id="${job.id}">${esc(t('reject'))}</button></div></article>`;
  });
  const leaks = exposures.map((exposure) => `<article class="response-card">
    <strong>${esc(t('exposureItem', { id: exposure.id, threat: t(THREAT_KEYS[exposure.kind]) }))}</strong>
    <div class="mini-actions"><button data-operation="revoke" data-id="${exposure.id}">${esc(t('revoke'))}</button></div>
  </article>`);
  const debtCards = debts.map((debt) => `<article class="response-card">
    <strong>${esc(t('debtItem', { id: debt.id }))}</strong>
    ${debt.fixing ? `<p>${esc(t('debtRepairing'))}</p>` : `<div class="mini-actions"><button data-operation="debt" data-id="${debt.id}">${esc(t('fixDebt'))}</button></div>`}
  </article>`);
  const cards = [...held, ...leaks, ...debtCards];
  list.innerHTML = cards.length ? cards.join('') : `<p class="muted small">${esc(t('noResponse'))}</p>`;
  if (focusWasInside && !focused?.isConnected) $('response-heading').focus();
}

function syncGameUi() {
  const mission = MISSIONS.find((item) => item.id === game.missionId);
  $('mission-name').textContent = t(mission.title);
  $('mission-description').textContent = t(mission.detail);
  $('wave').textContent = `${game.wave} / ${RULES.waves}`;
  $('shipped').textContent = `${game.shipped} / ${RULES.goal}`;
  $('health').textContent = String(game.health);
  $('budget').textContent = String(game.budget);
  const next = nextThreat(game);
  $('next-threat').textContent = next ? t(THREAT_KEYS[next.type]) : t('noMoreThreats');
  $('speed').textContent = t(ui.speed === 1 ? 'speedOne' : 'speedTwo');
  $('speed').setAttribute('aria-pressed', String(ui.speed === 2));
  $('speed').disabled = game.status !== 'playing';
  $('place-defense').disabled = game.status !== 'playing';
  const unknown = unresolvedExposures(game).filter((item) => !item.revealed).length +
    unresolvedDebts(game).filter((item) => !item.revealed).length;
  const alert = $('pending-alert');
  alert.hidden = !unknown && game.finalDeadline === null;
  if (game.finalDeadline !== null) {
    alert.textContent = t('finalCountdown', { seconds: Math.max(0, Math.ceil(game.finalDeadline - game.time)) });
  } else if (unknown) alert.textContent = t('unknownIssues', { count: unknown });
  renderInstalled();
  renderResponses();
  $('event-log').innerHTML = game.timeline.length
    ? game.timeline.slice(-4).reverse().map(timelineItem).join('')
    : `<li>${esc(t('noActivity'))}</li>`;
}

function report(result) {
  const text = t(result.ok ? 'actionDone' : result.reason);
  $('action-feedback').textContent = text;
  hud.announce(text);
  if (result.ok) audio.play('click');
  hud.sync();
  return result.ok;
}

const controllable = () => game.status === 'playing' && !ui.paused && !ui.menuOpen;
const actions = {
  start() {
    const selected = $('mission-select')?.value || game.missionId;
    resetGame(game, { seed: game.seed, missionId: selected });
    ui.menuMission = selected;
    ui.paused = false;
    ui.speed = 1;
    $('action-feedback').textContent = '';
    hud.close();
    startGame(game);
    canvas.focus();
    audio.unlock();
    audio.play('start');
  },
  resume() {
    ui.paused = false;
    hud.close();
    canvas.focus();
  },
  showMenu() {
    ui.menuMission = game.missionId;
    hud.showMenu();
  },
  togglePause() {
    if (game.status !== 'playing' || ui.menuOpen) return;
    ui.paused = !ui.paused;
    hud.announce(t(ui.paused ? 'paused' : 'resume'));
  },
  toggleSpeed() {
    if (game.status !== 'playing' || ui.menuOpen) return;
    ui.speed = ui.speed === 1 ? 2 : 1;
    hud.announce(t(ui.speed === 1 ? 'speedOne' : 'speedTwo'));
  },
  toggleMute() {
    ui.muted = audio.toggleMute();
    audio.unlock();
    audio.play('click');
    persist();
  },
  toggleLang() {
    setLang(getLang() === 'ja' ? 'en' : 'ja');
    persist();
  },
  toggleReduced(reduced) {
    ui.reduced = reduced;
    if (reduced) fx.clear();
    document.body.classList.toggle('reduced', reduced);
    persist();
  },
  place() { return report(placeDefense(game, ui.selectedDefense, ui.selectedStage)); },
  upgrade(id) { return report(upgradeDefense(game, id)); },
  sell(id) { return report(sellDefense(game, id)); },
  repair(id) { return report(repairJob(game, id)); },
  autofix(id) { return report(repairJob(game, id, 'autofix')); },
  approve(id) { return report(approveJob(game, id)); },
  reject(id) { return report(rejectJob(game, id)); },
  revoke(id) { return report(revokeExposure(game, id)); },
  debt(id) { return report(resolveDebt(game, id)); },
};

const hud = createHud(game, ui, actions, progress, {
  syncKey: () => [game.revision, Math.floor(game.time), ui.speed, ui.selectedDefense, ui.selectedStage].join(':'),
  onSync: syncGameUi,
  onLang: populateSelects,
  menuContent,
  resultContent,
});
document.body.classList.toggle('reduced', ui.reduced);
hud.applyLang();
hud.warning(loaded.warning);

on(game, 'reset', () => hud.renderLatestCard());
on(game, 'cardUnlocked', ({ card }) => {
  recordCards(progress, [card.id]);
  persist();
  hud.renderLatestCard();
  hud.banner(loc(card.title));
  hud.announce(t('cardUnlocked', { title: loc(card.title) }));
  audio.play('card');
});
on(game, 'activity', (entry) => {
  if (['eventHeld', 'eventExposureDetected', 'eventDebtDetected', 'eventFinalGrace'].includes(entry.key)) {
    hud.announce(activityText(entry));
  }
});
on(game, 'gameOver', (data) => {
  const result = { ...data, ...recordResult(progress, data) };
  persist();
  audio.play('gameOver');
  hud.announce(`${t('gameOver')} ${t('resultSummary', data)}`);
  hud.showResult(result);
});

$('defense-select').addEventListener('change', (event) => {
  ui.selectedDefense = event.target.value;
  ui.selectedStage = defenseById(ui.selectedDefense).stage;
  $('stage-select').value = ui.selectedStage;
  updateDefenseDescription();
  hud.sync();
});
$('stage-select').addEventListener('change', (event) => {
  ui.selectedStage = event.target.value;
  hud.sync();
});
$('place-defense').addEventListener('click', actions.place);
$('speed').addEventListener('click', actions.toggleSpeed);
$('overlay').addEventListener('change', (event) => {
  if (event.target.id !== 'mission-select') return;
  const mission = MISSIONS.find((item) => item.id === event.target.value);
  ui.menuMission = mission.id;
  $('mission-detail').textContent = t(mission.detail);
});
for (const id of ['installed-list', 'response-list']) {
  $(id).addEventListener('click', (event) => {
    const button = event.target.closest('button[data-operation]');
    if (!button) return;
    const operation = button.dataset.operation;
    const actionId = ['upgrade', 'sell'].includes(operation) ? button.dataset.id : Number(button.dataset.id);
    actions[operation](actionId);
  });
}
canvas.addEventListener('pointerdown', (event) => {
  if (game.status !== 'playing' || ui.menuOpen) return;
  const stage = renderer.stageAt(event.clientX, event.clientY);
  if (!stage) return;
  ui.selectedStage = stage;
  $('stage-select').value = stage;
  hud.announce(t('stageSelected', { stage: t(stageById(stage).label) }));
  hud.sync();
});

window.addEventListener('keydown', (event) => {
  if (ui.menuOpen || event.target.closest?.('input,select,textarea,summary')) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (event.repeat && ['p', 'Escape', 'm', 'l', 's'].includes(key)) return;
  if (key === 'p' || key === 'Escape') return actions.togglePause();
  if (key === 's') return actions.toggleSpeed();
  if (key === 'm') return actions.toggleMute();
  if (key === 'l') return actions.toggleLang();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.status === 'playing' && !ui.menuOpen) ui.paused = true;
});
window.addEventListener('resize', renderer.resize);
document.fonts?.ready.then(renderer.resize);

let last = performance.now(), accumulator = 0;
function frame(now) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (controllable()) accumulator += elapsed * ui.speed;
  else accumulator = 0;
  while (accumulator >= STEP) {
    update(game, STEP);
    accumulator -= STEP;
  }
  fx.update(ui.paused || ui.menuOpen ? 0 : elapsed);
  renderer.draw(now / 1000);
  hud.sync();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
hud.showMenu();

window.__app = Object.freeze({ game, ui, actions, hud, progress, fx });
