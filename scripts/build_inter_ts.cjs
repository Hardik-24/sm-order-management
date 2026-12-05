const fs = require('fs');
const path = require('path');

const regB64 = fs.readFileSync('server/assets/fonts/Inter-Regular.ttf').toString('base64');
const boldB64 = fs.readFileSync('server/assets/fonts/Inter-Bold.ttf').toString('base64');

const tsContent = `// Base64-encoded Inter fonts for crisp vector PDF rendering
export const INTER_REGULAR_B64 = '${regB64}'
export const INTER_BOLD_B64 = '${boldB64}'
`;

const outDir = path.resolve('server/utils/fonts');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'inter.ts'), tsContent);
console.log('Generated server/utils/fonts/inter.ts successfully!');
