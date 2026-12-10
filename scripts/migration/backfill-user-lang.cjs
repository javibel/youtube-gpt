'use strict';

const { languageForCountry } = require('../../lib/language.ts');

// Restrict country inference to accounts created before locale-aware signup.
const legacyCutoff = '2026-12-10T00:00:00.000Z';
const eligibility = `u.lang = 'es' AND u."createdAt" < $1::timestamp
  AND NOT EXISTS (SELECT 1 FROM profile_update_attempts a
    WHERE a."userId" = u.id AND a.operation = 'language')`;

const candidates = `WITH countries AS (
    SELECT u.id, upper(btrim(p.country)) AS country, count(*) AS visits
    FROM users u JOIN page_views p ON p.user_id = u.id
    WHERE ${eligibility} AND NOT p.internal AND btrim(p.country) ~ '^[A-Za-z]{2}$'
    GROUP BY u.id, upper(btrim(p.country))
  ), ranked AS (
    SELECT *, rank() OVER (PARTITION BY id ORDER BY visits DESC) AS priority,
      count(*) OVER (PARTITION BY id, visits) AS peers
    FROM countries
  )
  SELECT id, country FROM ranked WHERE priority = 1 AND peers = 1 ORDER BY id`;

async function backfill(client, { apply = false, before = legacyCutoff } = {}) {
  await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');
  try {
    const { rows } = await client.query(candidates, [before]);
    const changes = rows.filter(row => !['XX', 'ZZ', 'EU'].includes(row.country))
      .map(row => ({ ...row, from: 'es', to: languageForCountry(row.country) }))
      .filter(row => row.to !== 'es');
    let updated = 0;
    if (apply) {
      for (const { id, to } of changes) {
        // Profile changes take this same user lock before recording a choice.
        await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [id]);
        const result = await client.query(`UPDATE users u SET lang = $3 WHERE u.id = $2 AND ${eligibility}`, [before, id, to]);
        updated += result.rowCount;
      }
    }
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
    return { mode: apply ? 'apply' : 'dry-run', before, proposed: changes.length, updated, changes };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main(args) {
  if (args.length > 1 || (args[0] && !['--dry-run', '--apply'].includes(args[0]))) {
    throw Error('Usage: node scripts/migration/backfill-user-lang.cjs [--dry-run|--apply]');
  }
  if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL explicitly before running the backfill.');
  const { Client } = require('pg');
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    process.stdout.write(JSON.stringify(await backfill(db, { apply: args[0] === '--apply' }), null, 2) + '\n');
  } finally { await db.end(); }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { backfill };