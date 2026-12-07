export const CANVAS = { width: 900, height: 390 };
export const STORAGE_KEY = 'defend-the-system-v1';

export const RULES = {
  maxStep: 1 / 60,
  firstSpawn: 6,
  spawnInterval: 4.8,
  stageSeconds: 1.75,
  waveSize: 4,
  waves: 3,
  goal: 7,
  health: 100,
  repairSeconds: 3,
  autofixSeconds: 1.2,
  upgradeCost: 2,
  finalGrace: 12,
};

export const STAGES = [
  { id: 'device', label: 'stageDevice', x: 80, y: 112 },
  { id: 'push', label: 'stagePush', x: 228, y: 112 },
  { id: 'branch', label: 'stageBranch', x: 376, y: 112 },
  { id: 'pr', label: 'stagePr', x: 524, y: 112 },
  { id: 'merge', label: 'stageMerge', x: 672, y: 112 },
  { id: 'main', label: 'stageMain', x: 820, y: 112 },
  { id: 'build', label: 'stageBuild', x: 820, y: 278 },
  { id: 'artifact', label: 'stageArtifact', x: 635, y: 278 },
  { id: 'provenance', label: 'stageProvenance', x: 450, y: 278 },
  { id: 'staging', label: 'stageStaging', x: 265, y: 278 },
  { id: 'production', label: 'stageProduction', x: 80, y: 278 },
];

export const DEFENSES = [
  { id: 'pushProtection', title: 'defensePushProtection', detail: 'descPushProtection', stage: 'push', cost: 3, cards: ['secrets'] },
  { id: 'secretScanning', title: 'defenseSecretScanning', detail: 'descSecretScanning', stage: 'branch', cost: 2, cards: ['secrets'] },
  { id: 'codeql', title: 'defenseCodeql', detail: 'descCodeql', stage: 'pr', cost: 3, cards: ['source'] },
  { id: 'autofix', title: 'defenseAutofix', detail: 'descAutofix', stage: 'pr', cost: 2, cards: ['source'] },
  { id: 'rulesets', title: 'defenseRulesets', detail: 'descRulesets', stage: 'merge', cost: 3, cards: ['source', 'branch'] },
  { id: 'dependencyReview', title: 'defenseDependencyReview', detail: 'descDependencyReview', stage: 'pr', cost: 3, cards: ['dependencies'] },
  { id: 'dependabot', title: 'defenseDependabot', detail: 'descDependabot', stage: 'main', cost: 2, cards: ['dependencies'] },
  { id: 'actions', title: 'defenseActions', detail: 'descActions', stage: 'build', cost: 3, cards: ['build'] },
  { id: 'attestations', title: 'defenseAttestations', detail: 'descAttestations', stage: 'artifact', cost: 3, cards: ['provenance'] },
  { id: 'verification', title: 'defenseVerification', detail: 'descVerification', stage: 'provenance', cost: 3, cards: ['provenance'] },
  { id: 'oidc', title: 'defenseOidc', detail: 'descOidc', stage: 'staging', cost: 3, cards: ['delivery'] },
  { id: 'environments', title: 'defenseEnvironments', detail: 'descEnvironments', stage: 'staging', cost: 2, cards: ['delivery'] },
];

export const MISSIONS = [
  { id: 'm1', title: 'mission1', detail: 'mission1Detail', threats: ['secret'], budget: 12 },
  { id: 'm2', title: 'mission2', detail: 'mission2Detail', threats: ['code', 'directPush'], budget: 12 },
  { id: 'm3', title: 'mission3', detail: 'mission3Detail', threats: ['dependency', 'debt'], budget: 12 },
  { id: 'm4', title: 'mission4', detail: 'mission4Detail', threats: ['build'], budget: 12 },
  { id: 'm5', title: 'mission5', detail: 'mission5Detail', threats: ['artifact', 'longKey', 'deployment'], budget: 12 },
  { id: 'm6', title: 'mission6', detail: 'mission6Detail', threats: ['secret', 'code', 'directPush', 'dependency', 'debt', 'build', 'artifact', 'longKey', 'deployment'], budget: 15 },
];

export const THREAT_KEYS = {
  safe: 'threatSafe',
  secret: 'threatSecret',
  code: 'threatCode',
  directPush: 'threatDirectPush',
  dependency: 'threatDependency',
  debt: 'threatDebt',
  build: 'threatBuild',
  artifact: 'threatArtifact',
  longKey: 'threatLongKey',
  deployment: 'threatDeployment',
  maintenance: 'threatMaintenance',
};
