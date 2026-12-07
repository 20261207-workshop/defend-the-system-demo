import assert from 'node:assert/strict';
import { DEFENSES, MISSIONS, RULES } from '../js/config.js';
import { CARDS } from '../js/content.js';
import {
  approveJob, createGame, on, placeDefense, rejectJob, repairJob,
  resolveDebt, revokeExposure, startGame, update,
} from '../js/state.js';

const requestedRuns = process.argv[2] === undefined ? 4 : Number(process.argv[2]);
if (!Number.isInteger(requestedRuns) || requestedRuns < 1 || requestedRuns > 100) {
  throw new RangeError('simulation run count must be an integer from 1 to 100');
}

const strategies = {
  m1: ['pushProtection'],
  m2: ['codeql', 'rulesets', 'autofix'],
  m3: ['dependencyReview', 'rulesets', 'dependabot'],
  m4: ['actions'],
  m5: ['attestations', 'verification', 'oidc', 'environments'],
  m6: ['rulesets', 'codeql', 'dependabot', 'actions', 'pushProtection'],
};

function run(missionId, seed, { defenses = strategies[missionId], reject = false } = {}) {
  const game = createGame({ missionId, seed });
  let result;
  on(game, 'gameOver', (event) => { result = event; });
  startGame(game);
  for (const id of defenses) {
    const defense = DEFENSES.find((item) => item.id === id);
    assert.equal(placeDefense(game, id, defense.stage).ok, true, `cannot place ${id} in ${missionId}`);
  }
  for (let tick = 0; tick < 1500 && game.status === 'playing'; tick++) {
    for (const job of [...game.jobs]) {
      if (job.state !== 'held') continue;
      const action = reject ? rejectJob(game, job.id) :
        job.holdReason === 'holdApproval' ? approveJob(game, job.id) :
          repairJob(game, job.id, job.issue === 'code' && defenses.includes('autofix') ? 'autofix' : 'manual');
      assert.equal(action.ok, true);
    }
    for (const exposure of game.exposures) {
      if (exposure.revealed && !exposure.revoked) assert.equal(revokeExposure(game, exposure.id).ok, true);
    }
    for (const debt of game.debts) {
      if (debt.revealed && !debt.resolved && !debt.fixing) assert.equal(resolveDebt(game, debt.id).ok, true);
    }
    update(game, 0.1);
  }
  assert.ok(result, `${missionId} did not finish`);
  return {
    mission: missionId,
    seed,
    seconds: Number(game.time.toFixed(2)),
    reason: result.reason,
    score: result.score,
    shipped: result.shipped,
    blocked: result.blocked,
    problems: result.problems,
    health: result.health,
    unresolvedSecrets: result.unresolvedSecrets,
    unresolvedDebts: result.unresolvedDebts,
    cards: [...result.cards].sort(),
    schedule: game.schedule.map((entry) => entry.type),
    timeline: result.timeline,
  };
}

const results = [];
for (const mission of MISSIONS) {
  for (let index = 0; index < requestedRuns; index++) {
    const seed = 1000 + index * 7919;
    const result = run(mission.id, seed);
    assert.equal(result.reason, 'victory', `${mission.id}, seed ${seed} should be winnable`);
    assert.ok(result.shipped >= RULES.goal && result.health > 0);
    assert.equal(result.unresolvedSecrets + result.unresolvedDebts, 0);
    assert.ok(result.seconds >= 60 && result.seconds <= 120, `${mission.id} took ${result.seconds}s`);
    results.push(result);
  }
}

assert.deepEqual(run('m6', 1000), run('m6', 1000), 'same seed and actions must reproduce the result');
const unlocked = new Set(results.flatMap((result) => result.cards));
assert.deepEqual([...unlocked].sort(), CARDS.map((card) => card.id).sort(), 'all learning cards must be reachable');
assert.equal(run('m1', 1000, { reject: true }).reason, 'target', 'blocking everything must miss the target');
assert.equal(run('m4', 1000, { defenses: [] }).reason, 'health', 'unprotected build attacks must matter');

console.table(MISSIONS.map((mission) => {
  const rows = results.filter((result) => result.mission === mission.id);
  return {
    mission: mission.id,
    runs: rows.length,
    minSeconds: Math.min(...rows.map((row) => row.seconds)),
    maxSeconds: Math.max(...rows.map((row) => row.seconds)),
    minHealth: Math.min(...rows.map((row) => row.health)),
    minShipped: Math.min(...rows.map((row) => row.shipped)),
  };
}));
console.log(`OK: ${results.length} seeded wins, reproducible inputs, meaningful losses, ${unlocked.size}/${CARDS.length} cards.`);
