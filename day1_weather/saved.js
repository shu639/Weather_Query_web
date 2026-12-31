import { byId, element, region } from './view.js';

const storageKey = 'weather.saved.v1';
const limit = 8;
const same = (a, b) => a.lat === b.lat && a.lon === b.lon;
const validText = s => typeof s === 'string' && s.length <= 180;

// Only persist the public fields used to identify, display and query a city.
function clean({ name, admin1, admin2, country, lat, lon } = {}) {
  if (![name, admin1, admin2, country].every(validText) || !name.trim()) return;
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) return;
  return { name, admin1, admin2, country, lat, lon };
}

function decode(value) {
  if (!value || value.length > 32000) return [];
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const saved = [];
  const preferred = [];
  for (const raw of parsed) {
    const place = clean(raw ?? {});
    if (!place || saved.some(item => same(item, place))) continue;
    saved.push(place);
    if (raw.startup === true) preferred.push(place);
    if (saved.length === limit) break;
  }
  // Old six-field records remain valid. Ambiguous preferences never select a city.
  if (preferred.length === 1) preferred[0].startup = true;
  return saved;
}

export function savedCities(select, fallback, syncCompare) {
  const dialog = byId('saved');
  const list = byId('savedList');
  const save = byId('saveCity');
  let active;
  let items = [];
  let persistent = true;
  let statusTimer;

  function read() {
    if (!persistent) return;
    try {
      items = decode(localStorage.getItem(storageKey));
    } catch {
      persistent = false;
    }
  }

  function feedback(message) {
    clearTimeout(statusTimer);
    const status = byId('savedStatus');
    status.textContent = message + (persistent ? '' : ' 浏览器无法保存更改，仅在本页有效。');
    byId('savedNotice').textContent = status.textContent;
    statusTimer = setTimeout(() => {
      status.textContent = '';
      byId('savedNotice').textContent = '';
    }, 4500);
  }

  function draw() {
    syncCompare(items);
    const focused = list.contains(document.activeElement) ? document.activeElement : null;
    const focusId = focused?.parentElement.dataset.key;
    const preferred = items.find(item => item.startup) ?? fallback;
    const location = [preferred.name, region(preferred)].filter(Boolean).join(' · ');
    byId('startupPlace').textContent = persistent ? location : '存储不可用';
    const added = active && items.some(item => same(item, active));
    save.hidden = !active;
    save.setAttribute('aria-pressed', Boolean(added));
    save.title = added ? '取消收藏' : '收藏此城市';
    byId('savedCount').textContent = items.length;
    byId('savedEmpty').hidden = items.length > 0;
    byId('storageInfo').textContent = persistent
      ? '仅保存在此浏览器，最多 8 个。取消默认后，下次打开将查询' + fallback.name + '。'
      : '浏览器存储不可用，更改仅在本页有效，无法设置默认城市。';
    list.replaceChildren();
    for (const [index, place] of items.entries()) {
      const row = element('li');
      row.dataset.key = place.lat + ',' + place.lon;
      const visit = element('button', null, 'visit');
      const details = region(place);
      const coords = place.lat.toFixed(3) + '°, ' + place.lon.toFixed(3) + '°';
      visit.append(element('strong', place.name), element('span', details), element('small', coords));
      if (active && same(place, active)) visit.setAttribute('aria-current', 'location');
      visit.onclick = () => {
        dialog.close();
        select(place);
      };
      const startup = element('button', place.startup ? '取消默认' : '设为默认', 'startup');
      startup.setAttribute('aria-pressed', Boolean(place.startup));
      startup.setAttribute('aria-label', startup.textContent + ' ' + place.name + ' ' + details + ' ' + coords);
      startup.disabled = !persistent;
      startup.onclick = () => {
        read();
        const selected = items.find(item => same(item, place));
        if (!selected || selected.startup !== place.startup || !persistent) {
          draw();
          feedback('收藏状态已更新，请重新选择。');
          return;
        }
        // Save the preference and its city together. A removed city cannot
        // become the default again just because it is later re-added.
        const next = items.map(item => {
          const fields = clean(item);
          return item === selected && !place.startup ? { ...fields, startup: true } : fields;
        });
        write(next, place.startup ? '已取消默认城市。' : '已更新默认城市，当前天气不变。', true);
      };
      const remove = element('button', '移除', 'remove');
      remove.setAttribute('aria-label', '移除 ' + place.name + ' ' + details + ' ' + coords);
      remove.onclick = () => {
        read();
        write(items.filter(item => !same(item, place)), '已移除' + place.name);
        const buttons = list.querySelectorAll('.remove');
        (buttons[index] || buttons[index - 1] || byId('closeSaved')).focus();
      };
      row.append(visit, startup, remove);
      list.append(row);
    }
    if (focused) {
      const row = [...list.children].find(item => item.dataset.key === focusId);
      const target = row?.querySelector('.' + focused.className);
      (target && !target.disabled ? target : byId('closeSaved')).focus({preventScroll: true});
    }
  }

  function write(next, message, preference = false) {
    if (persistent) {
      try {
        if (next.length) localStorage.setItem(storageKey, JSON.stringify(next));
        else localStorage.removeItem(storageKey);
      } catch {
        if (preference) {
          draw();
          feedback('无法保存默认城市，原设置未改变。');
          return;
        }
        persistent = false;
      }
    }
    items = next;
    draw();
    feedback(message);
  }

  save.onclick = () => {
    read();
    if (items.some(item => same(item, active))) {
      write(items.filter(item => !same(item, active)), '已取消收藏' + active.name);
    } else if (items.length >= limit) {
      feedback('已收藏 8 个城市，请先移除一个。');
    } else if (!clean(active)) {
      feedback('地点信息不完整，无法收藏。');
    } else {
      write([clean(active), ...items], '已收藏' + active.name);
    }
  };

  byId('openSaved').onclick = () => {
    read();
    draw();
    dialog.showModal();
    (list.querySelector('.visit') || byId('closeSaved')).focus();
  };
  byId('closeSaved').onclick = () => dialog.close();
  window.addEventListener('storage', event => {
    if (persistent && event.storageArea === localStorage && (event.key === storageKey || event.key === null)) {
      read();
      draw();
      if (dialog.open) feedback('已同步此浏览器中的收藏。');
    }
  });
  read();
  draw();
  return {
    initial: items.find(item => item.startup) ?? fallback,
    markCity(place) {
      active = place;
      draw();
    },
  };
}
