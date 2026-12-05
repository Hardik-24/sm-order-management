const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function run() {
  const recSetting = await prisma.systemSetting.findUnique({ where: { key: 'tally_receivables_data' } });
  if (recSetting?.value) {
    const d = JSON.parse(recSetting.value);
    const sorted = d.parties.filter(p => p.bills?.length > 0).sort((a, b) => b.bills.length - a.bills.length);
    console.log('Top parties by bills:');
    sorted.slice(0, 10).forEach(p => console.log(`- ${p.party}: ${p.bills.length} bills`));
  }
  await prisma.$disconnect();
}
run();
