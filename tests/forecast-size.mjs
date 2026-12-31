// Local payload comparison only. There is no connection to the weather API.
import { gzipSync } from 'node:zlib';
import { forecast } from './fixtures.js';

for (const [hours, withDirection] of [[26, false], [170, false], [170, true]]) {
  const response = forecast();
  if (!withDirection) {
    for (const key of ['current_units', 'current', 'hourly_units', 'hourly']) delete response[key].wind_direction_10m;
  }
  for (const field of Object.values(response.hourly)) field.length = hours;
  const payload = Buffer.from(JSON.stringify(response));
  const fields = ['current', 'hourly', 'daily'].flatMap(key => Object.keys(response[key]))
    .filter(key => key !== 'time' && key !== 'interval').length;
  console.log(hours, 'samples,', fields, 'fields:', payload.byteLength, 'bytes JSON,', gzipSync(payload).byteLength, 'bytes gzip');
}
