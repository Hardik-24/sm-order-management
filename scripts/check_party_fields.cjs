const path = require('path');
const { createJiti } = require('jiti');
const jiti = createJiti(__filename, { alias: { '~~': path.resolve(__dirname, '..'), '~': path.resolve(__dirname, '..') } });
const { computePartyLedger } = jiti('../server/utils/ledger.ts');

async function check() {
  const d = await computePartyLedger('MAS Furniture,Mys', '2026-04-01', '2026-11-30');
  console.log('Company:', d.company);
  console.log('Party:', d.party);
  console.log('Period:', d.period);
}
check();
