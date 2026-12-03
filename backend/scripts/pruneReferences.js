import { referenceService } from '../services/references.js';
import '../runtime.js';

if (!process.argv.includes('--confirmed-target') || process.env.VERCEL) {
  console.error('Select a private local reference storage directory and confirm the target. For S3 use a prefix lifecycle rule.');
  process.exitCode = 1;
} else {
  const service = referenceService();
  if (!service.prune) { console.error('Filesystem reference storage is unavailable'); process.exitCode = 1; }
  else console.log(`${await service.prune()} expired references removed.`);
}
