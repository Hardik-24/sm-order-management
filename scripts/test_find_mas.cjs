const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function run() {
  const recSetting = await prisma.systemSetting.findUnique({ where: { key: 'tally_receivables_data' } });
  if (recSetting?.value) {
    const d = JSON.parse(recSetting.value);
    const mas = d.parties.filter(p => p.party && p.party.toLowerCase().includes('mas'));
    console.log('MAS in receivables:', mas.map(p => ({ party: p.party, billsCount: p.bills?.length })));
  }
  const paySetting = await prisma.systemSetting.findUnique({ where: { key: 'tally_payables_data' } });
  if (paySetting?.value) {
    const d = JSON.parse(paySetting.value);
    const mas = d.parties.filter(p => p.party && p.party.toLowerCase().includes('mas'));
    console.log('MAS in payables:', mas.map(p => ({ party: p.party, billsCount: p.bills?.length })));
  }
  await prisma.$disconnect();
}
run();
