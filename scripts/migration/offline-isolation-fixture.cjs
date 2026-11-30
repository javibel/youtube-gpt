'use strict';
// Synthetic directory identities for offline tests, never a database bootstrap.
const fs = require('node:fs');
const path = require('node:path');

module.exports = function createOfflineIsolationFixture() {
  const temporary = fs.mkdtempSync(path.join(__dirname, 'fixture-'));
  const root = path.join(temporary, 'test');
  const names = ['web', 'agent', 'database', 'memory', 'reports', 'logs'];
  const operationalRoots = ['operational-web', 'operational-agent'].map(name => path.join(temporary, name));
  const directories = [root, ...operationalRoots, ...names.map(name => path.join(root, name))];
  for (const directory of directories) fs.mkdirSync(directory);
  process.once('exit', () => {
    // Only remove our empty directories; unexpected contents must survive.
    for (const directory of [...directories].reverse()) fs.rmdirSync(directory);
    fs.rmdirSync(temporary);
  });
  const config = {
    version: 1, mode: 'migration-test', providerMode: 'simulated',
    effects: Object.fromEntries(['email', 'publication', 'payments', 'restart', 'repair'].map(name => [name, 'simulated'])),
    gitPush: false, vercelDeploy: false, scheduler: 'none',
    paths: Object.fromEntries(names.map(name => [name, name])),
    databaseUrl: 'postgresql://migration_test:synthetic_local_only@127.0.0.1:55432/ytubviral_migration_test',
    ports: {web: 4300, agent: 4301},
  };
  return {config, context: {root, operationalRoots}};
};
