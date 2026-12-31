const directions = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

// A meteorological bearing marks the source, clockwise from true north.
// A motionless vector can still have a numeric direction in a model response.
export function windReading({wind, direction}) {
  if (!Number.isFinite(wind) || wind < 0) return { speed: '—', label: '—', bearing: null };
  if (wind === 0) return { speed: '0 km/h', label: '静风', bearing: null };
  const speed = (wind < 0.1 ? '<0.1' : wind < 1 ? Math.round(wind * 10) / 10 : Math.round(wind)) + ' km/h';
  if (!Number.isFinite(direction) || direction < 0 || direction > 360) return { speed, label: '—', bearing: null };
  const bearing = direction % 360;
  const cardinal = directions[Math.floor((bearing + 22.5) / 45) % 8];
  return {speed, label: cardinal + '风 ' + bearing + '°', bearing};
}

// Animate across north along the short arc instead of spinning 350 degrees.
export function nextAngle(previous, bearing) {
  if (previous == null) return bearing;
  const delta = (bearing - previous % 360 + 540) % 360 - 180;
  return previous + delta;
}
