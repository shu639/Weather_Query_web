import { position } from './hour-chart.js';
import { outingHours } from './outing.js';

export function outingFilter(el, hours, date, timezone, validAt, ui, choose) {
  const { outing, outingBands, outingList, outingLimit, outingNote } = el;
  outing.hidden = ui.stale;
  if (ui.stale) return () => {};
  outingLimit.value = ui.outingLimit ?? '30';
  let items = [];
  let signature;

  function mark(index) {
    for (const {window, button, band} of items) {
      const active = window.first <= index && index <= window.last;
      button.setAttribute('aria-pressed', active);
      band.classList.toggle('selected', active);
    }
  }

  function refresh() {
    const now = Math.max(Date.now(), validAt);
    const {windows, incomplete, tooLate} = outingHours(hours, date, timezone, now, Number(outingLimit.value));
    const next = [incomplete, tooLate, ...windows.map(w => w.start + '/' + w.end)].join(',');
    if (signature === next) return;
    signature = next;
    const focused = outingList.contains(document.activeElement) && document.activeElement.id;
    outingList.replaceChildren();
    outingBands.replaceChildren();
    const notes = [];
    if (tooLate) notes.push('今天剩余的完整时段不足 2 小时。');
    else {
      if (incomplete) notes.push('部分小时缺测，已跳过。');
      if (!windows.length) notes.push('已知时段中没有符合条件的连续 2 小时。');
    }
    outingNote.textContent = notes.join('');
    if (windows.length) {
      const count = document.createElement('span');
      count.className = 'sr';
      count.textContent = '符合条件的时段共 ' + windows.length + ' 段。';
      outingNote.append(count);
    }
    items = windows.map(window => {
      const {first, last, from, until, peak} = window;
      const band = document.createElement('div');
      band.style.left = position(first, hours.length) + '%';
      band.style.width = (position(last, hours.length) - position(first, hours.length)) + '%';
      outingBands.append(band);
      const button = document.createElement('button');
      button.id = 'outing-' + window.start;
      button.setAttribute('aria-controls', 'planRange');
      button.textContent = from + '–' + until;
      const value = document.createElement('span');
      value.textContent = '逐小时最高 ' + peak + '%';
      button.append(value);
      const preview = () => band.classList.toggle('preview', button.matches(':focus-visible, :hover'));
      button.onfocus = button.onblur = button.onmouseenter = button.onmouseleave = preview;
      button.onclick = () => {
        if (window.start < Date.now()) return refresh();
        choose(first);
      };
      outingList.append(button);
      return {window, button, band};
    });
    mark(el.planRange.valueAsNumber);
    if (focused) (document.getElementById(focused) ?? outingLimit).focus({preventScroll:true});
  }

  outingLimit.onchange = () => {
    ui.outingLimit = outingLimit.value;
    refresh();
  };
  el.planner.addEventListener('clockchange', refresh);
  refresh();
  return mark;
}
