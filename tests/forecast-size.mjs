// Local payload comparison only. There is no connection to the weather API.
import { gzipSync } from 'node:zlib';
import { forecast } from './fixtures.js';

for (const hours of [26, 170]) {
  const response = forecast();
  for (const field of Object.values(response.hourly)) field.length = hours;
  const payload = Buffer.from(JSON.stringify(response));
  console.log(hours, 'samples:', payload.byteLength, 'bytes JSON,', gzipSync(payload).byteLength, 'bytes gzip');
}
