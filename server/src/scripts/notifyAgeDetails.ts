import '../env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { notifyMissingAgeDetails } from '../services/ageNotice.service.js';

const args = new Set(process.argv.slice(2));
const sendEmails = !args.has('--no-emails');
const skipExisting = !args.has('--force');

async function main() {
  await connectDatabase();
  const result = await notifyMissingAgeDetails({ sendEmails, skipExisting });
  console.log('[AGE-NOTICE] Result:', JSON.stringify(result, null, 2));
  await disconnectDatabase();
}

main().catch((error) => {
  console.error('[AGE-NOTICE] Failed:', error?.message || error);
  process.exit(1);
});
