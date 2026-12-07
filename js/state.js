import { DEFENSES, MISSIONS, RULES, STAGES } from './config.js';
import { cardById } from './content.js';
import { createSchedule, defenseById, installedDefense, stageById, unresolvedDebts, unresolvedExposures } from './rules.js';
import { emit } from './events.js';
export { on, emit } from './events.js';

const STAGE_INDEX = Object.fromEntries(STAGES.map((stage, index) => [stage.id, index]));

export function seededRandom(seed) {
  let value = seed >>> 0;
  return () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function activity(game, key, vars = {}) {
  const entry = { time: Math.floor(game.time), key, vars };
  game.timeline.push(entry);
  game.revision++;
  emit(game, 'activity', entry);
}

function unlockCard(game, id) {
  const card = cardById(id);
  if (!card || game.cards.includes(id)) return;
  game.cards.push(id);
  emit(game, 'cardUnlocked', { card });
}

export function createGame(options = {}) {
  return resetGame({ listeners: {} }, options);
}

export function resetGame(game, options = {}) {
  const seed = options.seed ?? game.seed ?? 42;
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
    throw new RangeError('seed must be an unsigned 32-bit integer');
  }
  const missionId = options.missionId ?? game.missionId ?? MISSIONS[0].id;
  const mission = MISSIONS.find((item) => item.id === missionId);
  if (!mission) throw new RangeError(`Unknown mission: ${missionId}`);
  const random = seededRandom(seed);
  Object.assign(game, {
    seed,
    random,
    missionId,
    status: 'ready',
    time: 0,
    ticks: 0,
    remainder: 0,
    score: 0,
    cards: [],
    budget: mission.budget,
    health: RULES.health,
    shipped: 0,
    blocked: 0,
    problems: 0,
    completed: 0,
    spawned: 0,
    wave: 0,
    schedule: createSchedule(mission, random),
    jobs: [],
    defenses: [],
    exposures: [],
    debts: [],
    timeline: [],
    nextJobId: 1,
    finalDeadline: null,
    revision: 0,
  });
  emit(game, 'reset');
  return game;
}

export function startGame(game) {
  if (game.status !== 'ready') return false;
  game.status = 'playing';
  activity(game, 'eventStart', { mission: game.missionId });
  emit(game, 'start');
  return true;
}

export function finishGame(game, reason) {
  if (game.status !== 'playing') return false;
  if (reason === 'victory') game.score += game.health * 2 + game.budget * 5;
  game.status = 'over';
  activity(game, reason === 'victory' ? 'eventVictory' : 'eventDefeat', { reason });
  emit(game, 'gameOver', {
    reason,
    score: game.score,
    cards: [...game.cards],
    missionId: game.missionId,
    shipped: game.shipped,
    goal: RULES.goal,
    blocked: game.blocked,
    problems: game.problems,
    health: game.health,
    unresolvedSecrets: unresolvedExposures(game).length,
    unresolvedDebts: unresolvedDebts(game).length,
    timeline: game.timeline.map((entry) => ({ ...entry, vars: { ...entry.vars } })),
  });
  return true;
}

const failure = (reason) => ({ ok: false, reason });
const success = () => ({ ok: true });

export function placeDefense(game, id, stageId) {
  if (game.status !== 'playing') return failure('actionNotPlaying');
  const defense = defenseById(id);
  if (!defense || !stageById(stageId)) return failure('actionInvalid');
  if (stageId !== defense.stage) return failure('actionWrongStage');
  if (installedDefense(game, id)) return failure('actionAlreadyPlaced');
  if (game.budget < defense.cost) return failure('actionNoBudget');
  game.budget -= defense.cost;
  game.defenses.push({ id, stage: stageId, level: 1 });
  defense.cards.forEach((card) => unlockCard(game, card));
  activity(game, 'eventPlaced', { defense: id });
  if (id === 'secretScanning') {
    for (const exposure of game.exposures) {
      if (!exposure.revoked && !exposure.revealed && exposure.kind === 'secret') revealExposure(game, exposure);
    }
    for (const job of game.jobs) {
      if (job.issue === 'secret' && job.leaked && !job.flags.includes('secretScanning')) job.flags.push('secretScanning');
    }
  }
  if (id === 'dependabot') {
    for (const debt of game.debts) {
      if (!debt.resolved && !debt.revealed) revealDebt(game, debt);
    }
  }
  return success();
}

export function upgradeDefense(game, id) {
  if (game.status !== 'playing') return failure('actionNotPlaying');
  const defense = installedDefense(game, id);
  if (!defense) return failure('actionInvalid');
  if (defense.level >= 2) return failure('actionMaxLevel');
  if (game.budget < RULES.upgradeCost) return failure('actionNoBudget');
  game.budget -= RULES.upgradeCost;
  defense.level = 2;
  activity(game, 'eventUpgraded', { defense: id });
  return success();
}

export function sellDefense(game, id) {
  if (game.status !== 'playing') return failure('actionNotPlaying');
  const index = game.defenses.findIndex((defense) => defense.id === id);
  if (index < 0) return failure('actionInvalid');
  const [defense] = game.defenses.splice(index, 1);
  const refund = Math.floor((defenseById(id).cost + (defense.level === 2 ? RULES.upgradeCost : 0)) / 2);
  game.budget += refund;
  activity(game, 'eventSold', { defense: id, refund });
  return success();
}

function creditStop(game, job, defenseId) {
  if (job.stopCredited) return;
  job.stopCredited = true;
  game.blocked++;
  game.score += 30;
  rewardUpgrade(game, defenseId, job);
}

function rewardUpgrade(game, defenseId, subject) {
  if (installedDefense(game, defenseId)?.level !== 2 || subject.rewards.includes(defenseId)) return;
  subject.rewards.push(defenseId);
  game.budget++;
  activity(game, 'eventUpgradeReward', { defense: defenseId });
}

function hold(game, job, reason, defenseId, stopped) {
  job.state = 'held';
  job.holdReason = reason;
  job.holdDefense = defenseId;
  if (stopped) creditStop(game, job, defenseId);
  activity(game, 'eventHeld', { id: job.id, threat: job.type, reason });
}

function revealExposure(game, exposure) {
  exposure.revealed = true;
  if (exposure.kind === 'secret') rewardUpgrade(game, 'secretScanning', exposure);
  activity(game, 'eventExposureDetected', { id: exposure.id, threat: exposure.kind });
}

function createExposure(game, job, kind) {
  const exposure = { id: game.exposures.length + 1, kind, revoked: false, revealed: false, rewards: [] };
  game.exposures.push(exposure);
  job.leaked = true;
  game.problems++;
  game.health = Math.max(0, game.health - 10);
  if (kind === 'longKey' || installedDefense(game, 'secretScanning')) revealExposure(game, exposure);
  else activity(game, 'eventHiddenProblem');
}

function revealDebt(game, debt) {
  debt.revealed = true;
  rewardUpgrade(game, 'dependabot', debt);
  activity(game, 'eventDebtDetected', { id: debt.id });
}

function createDebt(game) {
  const debt = { id: game.debts.length + 1, revealed: false, resolved: false, fixing: false, rewards: [] };
  game.debts.push(debt);
  game.problems++;
  if (installedDefense(game, 'dependabot')) revealDebt(game, debt);
  else activity(game, 'eventHiddenProblem');
}

function createJob(game, type, wave, maintenanceFor = null) {
  return {
    id: game.nextJobId++,
    type,
    issue: type === 'safe' || type === 'maintenance' ? null : type,
    wave,
    position: maintenanceFor ? STAGE_INDEX.branch : 0,
    state: maintenanceFor ? 'repairing' : 'moving',
    repairRemaining: maintenanceFor ? RULES.repairSeconds : 0,
    flags: [],
    rewards: [],
    attested: false,
    leaked: false,
    stopCredited: false,
    rechecking: Boolean(maintenanceFor),
    maintenanceFor,
    holdReason: null,
    holdDefense: null,
  };
}

function removeJob(game, job) {
  game.jobs = game.jobs.filter((item) => item !== job);
}

export function repairJob(game, id, mode = 'manual') {
  if (game.status !== 'playing') return failure('actionNotPlaying');
  const job = game.jobs.find((item) => item.id === id && item.state === 'held');
  if (!job || job.holdReason === 'holdApproval') return failure('actionInvalid');
  if (mode !== 'manual' && mode !== 'autofix') return failure('actionInvalid');
  if (mode === 'autofix' && (job.issue !== 'code' || !installedDefense(game, 'autofix'))) {
    return failure('actionAutofixUnavailable');
  }
  job.state = 'repairing';
  const level = installedDefense(game, mode === 'autofix' ? 'autofix' : job.holdDefense)?.level ?? 1;
  job.repairRemaining = (mode === 'autofix' ? RULES.autofixSeconds : RULES.repairSeconds) / level;
  if (mode === 'autofix') rewardUpgrade(game, 'autofix', job);
  activity(game, mode === 'autofix' ? 'eventAutofixStarted' : 'eventRepairStarted', { id: job.id });
  return success();
}

export function approveJob(game, id) {
  if (game.status !== 'playing') return failure('actionNotPlaying');
  const job = game.jobs.find((item) => item.id === id && item.state === 'held' && item.holdReason === 'holdApproval');
  if (!job) return failure('actionInvalid');
  job.issue = null;
  job.state = 'moving';
  job.holdReason = null;
  activity(game, 'eventApproved', { id: job.id });
  return success();
}

export function rejectJob(game, id) {
  if (game.status !== 'playing') return failure('actionNotPlaying');
  const job = game.jobs.find((item) => item.id === id && item.state === 'held');
  if (!job) return failure('actionInvalid');
  if (job.maintenanceFor) {
    const debt = game.debts.find((item) => item.id === job.maintenanceFor);
    if (debt) debt.fixing = false;
  } else game.completed++;
  removeJob(game, job);
  activity(game, 'eventRejected', { id: job.id });
  return success();
}

export function revokeExposure(game, id) {
  if (game.status !== 'playing') return failure('actionNotPlaying');
  const exposure = game.exposures.find((item) => item.id === id && item.revealed && !item.revoked);
  if (!exposure) return failure('actionInvalid');
  exposure.revoked = true;
  game.score += 20;
  activity(game, 'eventRevoked', { id });
  return success();
}

export function resolveDebt(game, id) {
  if (game.status !== 'playing') return failure('actionNotPlaying');
  const debt = game.debts.find((item) => item.id === id && item.revealed && !item.resolved && !item.fixing);
  if (!debt) return failure('actionInvalid');
  debt.fixing = true;
  game.jobs.push(createJob(game, 'maintenance', game.wave, debt.id));
  game.finalDeadline = null;
  activity(game, 'eventDebtRepair', { id });
  return success();
}

function arrive(game, job, stage) {
  if (stage === 'push' && job.issue === 'secret' && installedDefense(game, 'pushProtection')) {
    hold(game, job, 'holdSecret', 'pushProtection', true);
  } else if (stage === 'branch' && job.issue === 'secret' && !job.leaked) {
    createExposure(game, job, 'secret');
    if (installedDefense(game, 'secretScanning')) job.flags.push('secretScanning');
  } else if (stage === 'pr') {
    if (job.rechecking) activity(game, 'eventRecheck', { id: job.id });
    if (job.issue === 'code' && installedDefense(game, 'codeql')) {
      job.flags.push('codeql');
      rewardUpgrade(game, 'codeql', job);
      activity(game, 'eventDetected', { id: job.id, defense: 'codeql' });
    }
    if (job.issue === 'dependency' && installedDefense(game, 'dependencyReview')) {
      job.flags.push('dependencyReview');
      rewardUpgrade(game, 'dependencyReview', job);
      activity(game, 'eventDetected', { id: job.id, defense: 'dependencyReview' });
    }
  } else if (stage === 'merge' && installedDefense(game, 'rulesets')) {
    if (job.issue === 'directPush') hold(game, job, 'holdDirectPush', 'rulesets', true);
    else if (job.issue === 'code' && job.flags.includes('codeql')) hold(game, job, 'holdCode', 'rulesets', true);
    else if (job.issue === 'dependency' && job.flags.includes('dependencyReview')) hold(game, job, 'holdDependency', 'rulesets', true);
    else if (job.issue === 'secret' && job.flags.includes('secretScanning')) hold(game, job, 'holdSecretFound', 'rulesets', true);
  } else if (stage === 'build') {
    if (job.rechecking) activity(game, 'eventRebuild', { id: job.id });
    if (job.issue === 'build' && installedDefense(game, 'actions')) hold(game, job, 'holdBuild', 'actions', true);
  } else if (stage === 'artifact') {
    job.attested = Boolean(installedDefense(game, 'attestations'));
    if (job.attested) rewardUpgrade(game, 'attestations', job);
  } else if (stage === 'provenance' && installedDefense(game, 'verification')) {
    rewardUpgrade(game, 'verification', job);
    if (!job.attested) hold(game, job, 'holdMissingAttestation', 'verification', job.issue === 'artifact');
    else if (job.issue === 'artifact') hold(game, job, 'holdArtifact', 'verification', true);
  } else if (stage === 'staging') {
    if (job.issue === 'longKey') {
      if (installedDefense(game, 'oidc')) {
        creditStop(game, job, 'oidc');
        activity(game, 'eventOidc', { id: job.id });
      } else createExposure(game, job, 'longKey');
      job.issue = null;
    } else if (job.issue === 'deployment' && installedDefense(game, 'environments')) {
      hold(game, job, 'holdApproval', 'environments', true);
    }
  } else if (stage === 'production') {
    if (job.maintenanceFor) {
      const debt = game.debts.find((item) => item.id === job.maintenanceFor);
      if (debt) {
        debt.resolved = true;
        debt.fixing = false;
      }
      game.score += 40;
      activity(game, 'eventDebtResolved', { id: job.maintenanceFor });
    } else if (job.issue && job.issue !== 'debt') {
      game.completed++;
      game.problems++;
      game.health = Math.max(0, game.health - 20);
      activity(game, 'eventIncident', { id: job.id, threat: job.type });
    } else {
      game.completed++;
      game.shipped++;
      game.score += 100;
      game.budget++;
      unlockCard(game, 'balance');
      activity(game, 'eventShipped', { id: job.id });
      if (job.issue === 'debt') createDebt(game);
    }
    removeJob(game, job);
  }
}

function advance(game) {
  game.ticks++;
  game.time = game.ticks * RULES.maxStep;
  if (game.spawned < game.schedule.length && game.time + 1e-9 >= RULES.firstSpawn + game.spawned * RULES.spawnInterval) {
    const entry = game.schedule[game.spawned++];
    game.wave = entry.wave;
    const job = createJob(game, entry.type, entry.wave);
    game.jobs.push(job);
    activity(game, 'eventSpawned', { id: job.id, threat: job.type, wave: job.wave });
  }

  for (const job of [...game.jobs]) {
    if (job.state === 'repairing') {
      job.repairRemaining -= RULES.maxStep;
      if (job.repairRemaining <= 1e-9) {
        job.issue = null;
        job.flags = [];
        job.attested = false;
        job.position = STAGE_INDEX.branch;
        job.state = 'moving';
        job.rechecking = true;
        job.holdReason = null;
        activity(game, 'eventRepairComplete', { id: job.id });
      }
    } else if (job.state === 'moving') {
      const previousStage = Math.floor(job.position);
      const next = Math.min(STAGES.length - 1, job.position + RULES.maxStep / RULES.stageSeconds);
      const nextStage = Math.floor(next + 1e-9);
      job.position = next;
      if (nextStage > previousStage) {
        const reached = job.issue === 'directPush' && nextStage === STAGE_INDEX.pr ? STAGE_INDEX.merge : nextStage;
        job.position = reached;
        arrive(game, job, STAGES[reached].id);
      }
    }
    if (game.health <= 0) {
      finishGame(game, 'health');
      return;
    }
  }

  if (game.spawned === game.schedule.length && game.jobs.length === 0) {
    if (game.shipped < RULES.goal) finishGame(game, 'target');
    else if (!unresolvedExposures(game).length && !unresolvedDebts(game).length) finishGame(game, 'victory');
    else {
      if (game.finalDeadline === null) {
        game.finalDeadline = game.time + RULES.finalGrace;
        activity(game, 'eventFinalGrace', { seconds: RULES.finalGrace });
      }
      if (game.time >= game.finalDeadline) finishGame(game, 'unresolved');
    }
  }
}

export function update(game, dt) {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('dt must be a non-negative number');
  if (game.status !== 'playing') return;
  game.remainder += dt;
  while (game.remainder + 1e-9 >= RULES.maxStep && game.status === 'playing') {
    game.remainder -= RULES.maxStep;
    advance(game);
  }
}
