import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFENSES, MISSIONS, RULES, STAGES, STORAGE_KEY, THREAT_KEYS } from '../js/config.js';
import { CARDS, cardById } from '../js/content.js';
import { createEffects } from '../js/effects.js';
import { MESSAGES, getLang, loc, setLang, t } from '../js/i18n.js';
import { freshProgress, loadProgress, recordCards, recordResult, saveProgress } from '../js/progress.js';
import {
  approveJob, createGame, on, placeDefense, rejectJob, repairJob, resetGame,
  resolveDebt, revokeExposure, seededRandom, sellDefense, startGame, update, upgradeDefense,
} from '../js/state.js';

const memoryStorage = (initial = {}) => {
  const data = { ...initial };
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = String(value); }, data };
};

function setup(missionId, defenses = [], seed = 12) {
  const game = createGame({ missionId, seed });
  let result = null;
  on(game, 'gameOver', (event) => { result = event; });
  startGame(game);
  for (const id of defenses) {
    const defense = DEFENSES.find((item) => item.id === id);
    assert.deepEqual(placeDefense(game, id, defense.stage), { ok: true }, id);
  }
  return { game, result: () => result };
}

function until(game, predicate, seconds = 100) {
  for (let i = 0; i < seconds * 20 && game.status === 'playing' && !predicate(); i++) update(game, 0.05);
  assert.ok(predicate(), `condition was not reached by ${game.time.toFixed(1)}s`);
}

function playAutomatically(game, { reject = false, revoke = true, repairDebt = true } = {}) {
  for (let i = 0; i < 1500 && game.status === 'playing'; i++) {
    for (const job of [...game.jobs]) {
      if (job.state !== 'held') continue;
      const result = reject ? rejectJob(game, job.id) :
        job.holdReason === 'holdApproval' ? approveJob(game, job.id) : repairJob(game, job.id);
      assert.equal(result.ok, true);
    }
    if (revoke) for (const exposure of game.exposures) {
      if (exposure.revealed && !exposure.revoked) assert.equal(revokeExposure(game, exposure.id).ok, true);
    }
    if (repairDebt) for (const debt of game.debts) {
      if (debt.revealed && !debt.resolved && !debt.fixing) assert.equal(resolveDebt(game, debt.id).ok, true);
    }
    update(game, 0.1);
  }
  assert.equal(game.status, 'over', 'automatic play should terminate');
}

test('seeded missions and fixed-step updates reproduce the same play', () => {
  const sequence = (seed) => { const random = seededRandom(seed); return Array.from({ length: 5 }, () => random()); };
  assert.deepEqual(sequence(7), sequence(7));
  assert.notDeepEqual(sequence(7), sequence(8));
  for (const seed of [-1, 1.5, 4294967296]) assert.throws(() => createGame({ seed }), RangeError);
  assert.throws(() => createGame({ missionId: 'missing' }), RangeError);

  const a = setup('m2', [], 73).game;
  const b = setup('m2', [], 73).game;
  update(a, 40);
  for (let i = 0; i < 2400; i++) update(b, 1 / 60);
  assert.deepEqual(a.schedule, b.schedule);
  assert.equal(a.time, b.time);
  assert.deepEqual(a.timeline, b.timeline);
  assert.deepEqual(a.jobs, b.jobs);
  assert.throws(() => update(a, -1), RangeError);
  assert.throws(() => update(a, NaN), RangeError);
});

test('placement validates stages and budget; upgrades and sales affect resources', () => {
  const { game } = setup('m1');
  assert.equal(placeDefense(game, 'pushProtection', 'pr').reason, 'actionWrongStage');
  assert.equal(placeDefense(game, 'unknown', 'push').reason, 'actionInvalid');
  assert.equal(placeDefense(game, 'pushProtection', 'push').ok, true);
  assert.equal(game.budget, 9);
  assert.equal(placeDefense(game, 'pushProtection', 'push').reason, 'actionAlreadyPlaced');
  assert.equal(upgradeDefense(game, 'pushProtection').ok, true);
  assert.equal(game.budget, 7);
  assert.equal(upgradeDefense(game, 'pushProtection').reason, 'actionMaxLevel');
  assert.equal(sellDefense(game, 'pushProtection').ok, true);
  assert.equal(game.budget, 9);
  assert.equal(game.defenses.length, 0);
  assert.ok(game.cards.includes('secrets'));
  assert.equal(sellDefense(game, 'pushProtection').reason, 'actionInvalid');
});

test('Push Protection stops a secret before exposure and repair goes through checks and build', () => {
  const { game } = setup('m1', ['pushProtection']);
  until(game, () => game.jobs.some((job) => job.holdReason === 'holdSecret'));
  const job = game.jobs.find((item) => item.holdReason === 'holdSecret');
  assert.equal(game.exposures.length, 0);
  assert.equal(game.blocked, 1);
  assert.equal(repairJob(game, job.id).ok, true);
  until(game, () => game.timeline.some((entry) => entry.key === 'eventRebuild' && entry.vars.id === job.id));
  assert.ok(game.timeline.some((entry) => entry.key === 'eventRecheck' && entry.vars.id === job.id));
  until(game, () => game.timeline.some((entry) => entry.key === 'eventShipped' && entry.vars.id === job.id));
  assert.equal(game.exposures.length, 0);
});

test('Secret Scanning finds an already leaked key, which must be revoked separately from the fix', () => {
  const { game } = setup('m1', ['secretScanning', 'rulesets']);
  until(game, () => game.jobs.some((job) => job.holdReason === 'holdSecretFound'));
  const job = game.jobs.find((item) => item.holdReason === 'holdSecretFound');
  const exposure = game.exposures[0];
  assert.ok(exposure.revealed && !exposure.revoked);
  assert.equal(repairJob(game, job.id).ok, true);
  assert.equal(exposure.revoked, false);
  assert.equal(revokeExposure(game, exposure.id).ok, true);
  assert.equal(exposure.revoked, true);
});

test('CodeQL and Rulesets together hold findings; Autofix still reruns checks and build', () => {
  const { game } = setup('m2', ['codeql', 'rulesets', 'autofix']);
  until(game, () => game.jobs.some((job) => job.holdReason === 'holdCode'));
  const job = game.jobs.find((item) => item.holdReason === 'holdCode');
  assert.equal(repairJob(game, job.id, 'autofix').ok, true);
  until(game, () => game.timeline.some((entry) => entry.key === 'eventRebuild' && entry.vars.id === job.id));
  assert.ok(game.timeline.some((entry) => entry.key === 'eventRecheck' && entry.vars.id === job.id));

  const unprotected = setup('m2', ['codeql']).game;
  until(unprotected, () => unprotected.timeline.some((entry) => entry.key === 'eventIncident' && entry.vars.threat === 'code'));
  assert.ok(unprotected.timeline.some((entry) => entry.key === 'eventDetected' && entry.vars.defense === 'codeql'));
  assert.equal(unprotected.timeline.some((entry) => entry.key === 'eventHeld' && entry.vars.reason === 'holdCode'), false);
});

test('upgraded detection, Autofix, and attestations provide their stated benefits', () => {
  const { game } = setup('m2', ['codeql', 'rulesets', 'autofix']);
  assert.equal(upgradeDefense(game, 'codeql').ok, true);
  assert.equal(upgradeDefense(game, 'autofix').ok, true);
  until(game, () => game.jobs.some((job) => job.holdReason === 'holdCode'));
  const job = game.jobs.find((item) => item.holdReason === 'holdCode');
  assert.ok(game.timeline.some((entry) => entry.key === 'eventUpgradeReward' && entry.vars.defense === 'codeql'));
  assert.equal(repairJob(game, job.id, 'autofix').ok, true);
  assert.equal(job.repairRemaining, RULES.autofixSeconds / 2);
  assert.ok(game.timeline.some((entry) => entry.key === 'eventUpgradeReward' && entry.vars.defense === 'autofix'));

  const signer = setup('m5', ['attestations', 'verification']).game;
  assert.equal(upgradeDefense(signer, 'attestations').ok, true);
  until(signer, () => signer.timeline.some((entry) => entry.key === 'eventUpgradeReward' && entry.vars.defense === 'attestations'));
});

test('Dependency Review catches new issues and Dependabot repairs post-release debt through the pipeline', () => {
  const { game } = setup('m3', ['dependencyReview', 'rulesets', 'dependabot']);
  until(game, () => game.jobs.some((job) => job.holdReason === 'holdDependency'));
  assert.equal(repairJob(game, game.jobs.find((job) => job.holdReason === 'holdDependency').id).ok, true);
  until(game, () => game.debts.some((debt) => debt.revealed));
  const debt = game.debts[0];
  assert.equal(resolveDebt(game, debt.id).ok, true);
  const maintenance = game.jobs.find((job) => job.maintenanceFor === debt.id);
  until(game, () => debt.resolved);
  assert.ok(game.timeline.some((entry) => entry.key === 'eventRecheck' && entry.vars.id === maintenance.id));
  assert.ok(game.timeline.some((entry) => entry.key === 'eventRebuild' && entry.vars.id === maintenance.id));
});

test('provenance verification requires attestations and rejects a tampered artifact', () => {
  const missing = setup('m5', ['verification']).game;
  until(missing, () => missing.jobs.some((job) => job.holdReason === 'holdMissingAttestation'));
  const clean = missing.jobs.find((job) => job.holdReason === 'holdMissingAttestation');
  assert.equal(clean.type, 'safe');
  assert.equal(missing.blocked, 0);
  assert.equal(placeDefense(missing, 'attestations', 'artifact').ok, true);
  assert.equal(repairJob(missing, clean.id).ok, true);
  until(missing, () => missing.timeline.some((entry) => entry.key === 'eventShipped' && entry.vars.id === clean.id));

  const protectedGame = setup('m5', ['attestations', 'verification']).game;
  until(protectedGame, () => protectedGame.jobs.some((job) => job.holdReason === 'holdArtifact'));
  assert.ok(protectedGame.jobs.find((job) => job.holdReason === 'holdArtifact').attested);
});

test('OIDC prevents long-lived key theft and Environments hold deployments for approval', () => {
  const { game } = setup('m5', ['oidc', 'environments']);
  until(game, () => game.timeline.some((entry) => entry.key === 'eventOidc'));
  assert.equal(game.exposures.filter((item) => item.kind === 'longKey').length, 0);
  until(game, () => game.jobs.some((job) => job.holdReason === 'holdApproval'));
  const job = game.jobs.find((item) => item.holdReason === 'holdApproval');
  assert.equal(repairJob(game, job.id).ok, false);
  assert.equal(approveJob(game, job.id).ok, true);
  until(game, () => game.timeline.some((entry) => entry.key === 'eventShipped' && entry.vars.id === job.id));
});

test('a responsive player can win in one to two minutes, but rejecting all threats misses the shipping target', () => {
  const winning = setup('m1', ['pushProtection']);
  playAutomatically(winning.game);
  assert.equal(winning.result().reason, 'victory');
  assert.ok(winning.result().shipped >= RULES.goal);
  assert.ok(winning.game.time >= 60 && winning.game.time <= 120);
  assert.ok(winning.result().score > 0);
  assert.ok(winning.result().timeline.length > 0);

  const blocking = setup('m1', ['pushProtection']);
  playAutomatically(blocking.game, { reject: true });
  assert.equal(blocking.result().reason, 'target');
  assert.equal(blocking.result().shipped, 6);
  assert.equal(blocking.result().blocked, 6);
});

test('unrevoked leaked keys prevent victory even after the shipping goal is reached', () => {
  const run = setup('m1', ['secretScanning', 'rulesets']);
  playAutomatically(run.game, { revoke: false });
  assert.ok(run.result().shipped >= RULES.goal);
  assert.equal(run.result().reason, 'unresolved');
  assert.ok(run.result().unresolvedSecrets > 0);
});

test('unresolved post-release dependency debt prevents victory', () => {
  const run = setup('m3', ['dependencyReview', 'rulesets', 'dependabot']);
  playAutomatically(run.game, { repairDebt: false });
  assert.ok(run.result().shipped >= RULES.goal);
  assert.equal(run.result().reason, 'unresolved');
  assert.ok(run.result().unresolvedDebts > 0);
});

test('Rulesets block direct pushes independently of vulnerability scanners', () => {
  const { game } = setup('m2', ['rulesets']);
  until(game, () => game.jobs.some((job) => job.holdReason === 'holdDirectPush'));
  const job = game.jobs.find((item) => item.holdReason === 'holdDirectPush');
  assert.equal(job.flags.length, 0);
  assert.equal(repairJob(game, job.id).ok, true);
  until(game, () => game.timeline.some((entry) => entry.key === 'eventRecheck' && entry.vars.id === job.id));
});

test('reset preserves listeners, resets mission state, and clears visual effects', () => {
  const game = createGame({ seed: 1 });
  const ui = { reduced: false };
  const fx = createEffects(game, ui);
  let resets = 0;
  on(game, 'reset', () => { resets++; });
  startGame(game);
  fx.items.push({ life: 1 });
  resetGame(game, { seed: 2, missionId: 'm3' });
  assert.equal(resets, 1);
  assert.equal(game.status, 'ready');
  assert.equal(game.missionId, 'm3');
  assert.deepEqual(fx.items, []);
  ui.reduced = true;
  fx.items.push({ life: 1 });
  fx.update(0.1);
  assert.deepEqual(fx.items, []);
});

test('progress reports storage failures and persists results and learning cards', () => {
  assert.equal(loadProgress(null).warning, 'storageUnavailable');
  assert.equal(loadProgress(memoryStorage({ [STORAGE_KEY]: '{oops' })).warning, 'storageInvalid');
  assert.equal(loadProgress(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ ...freshProgress(), cards: ['unknown'] }) })).warning, 'storageInvalid');
  assert.equal(loadProgress({ getItem() { throw new Error('denied'); } }).warning, 'storageUnavailable');
  const storage = memoryStorage();
  const progress = freshProgress();
  assert.deepEqual(recordCards(progress, [CARDS[0].id]), [CARDS[0].id]);
  assert.equal(recordResult(progress, { score: 250, cards: [CARDS[0].id] }).newBest, true);
  assert.equal(recordResult(progress, { score: 100, cards: [] }).newBest, false);
  assert.equal(saveProgress(storage, progress), null);
  assert.deepEqual(loadProgress(storage).data, progress);
  assert.equal(saveProgress({ setItem() { throw new Error('quota'); } }, progress), 'saveFailed');
});

test('translations and learning cards have matching keys, placeholders, and nonempty content', () => {
  const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join();
  assert.deepEqual(Object.keys(MESSAGES.en).sort(), Object.keys(MESSAGES.ja).sort());
  for (const [key, text] of Object.entries(MESSAGES.ja)) {
    assert.ok(text.trim() && MESSAGES.en[key].trim(), key);
    assert.equal(placeholders(text), placeholders(MESSAGES.en[key]), key);
  }
  const dynamicKeys = [
    ...STAGES.map((stage) => stage.label),
    ...DEFENSES.flatMap((defense) => [defense.title, defense.detail]),
    ...MISSIONS.flatMap((mission) => [mission.title, mission.detail]),
    ...Object.values(THREAT_KEYS),
  ];
  for (const key of dynamicKeys) assert.ok(MESSAGES.ja[key] && MESSAGES.en[key], `missing dynamic translation: ${key}`);
  assert.equal(new Set(CARDS.map((card) => card.id)).size, CARDS.length);
  assert.equal(cardById(CARDS[0].id), CARDS[0]);
  for (const card of CARDS) for (const field of ['title', 'body']) {
    assert.ok(card[field].ja.trim() && card[field].en.trim(), `${card.id}.${field}`);
  }
  assert.equal(getLang(), 'ja');
  assert.equal(loc(CARDS[0].title), CARDS[0].title.ja);
  assert.throws(() => setLang('fr'));
  setLang('en');
  assert.equal(t('resultSummary', { score: 42 }), 'Score 42');
  setLang('ja');
  assert.ok(MISSIONS.length > 1);
});
