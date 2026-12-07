import { DEFENSES, RULES, STAGES } from './config.js';

export function createSchedule(mission, random) {
  const threats = [...mission.threats];
  for (let i = threats.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [threats[i], threats[j]] = [threats[j], threats[i]];
  }
  return Array.from({ length: RULES.waveSize * RULES.waves }, (_, index) => ({
    type: index % 2 === 0 ? 'safe' : threats[Math.floor(index / 2) % threats.length],
    wave: Math.floor(index / RULES.waveSize) + 1,
  }));
}

export const defenseById = (id) => DEFENSES.find((defense) => defense.id === id) || null;
export const stageById = (id) => STAGES.find((stage) => stage.id === id) || null;
export const installedDefense = (game, id) => game.defenses.find((defense) => defense.id === id) || null;
export const nextThreat = (game) => game.schedule.slice(game.spawned).find((entry) => entry.type !== 'safe') || null;
export const unresolvedExposures = (game) => game.exposures.filter((entry) => !entry.revoked);
export const unresolvedDebts = (game) => game.debts.filter((entry) => !entry.resolved);
