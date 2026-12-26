/** Builds an element. Text children become text nodes, so stored names can never inject markup. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  let value;
  for (const [key, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), v);
    else if (key.startsWith('--')) el.style.setProperty(key, v);
    else if (key === 'value') value = v;
    else if (key === 'checked') el.checked = true;
    else el.setAttribute(key, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  // A select only accepts a value once its options exist.
  if (value !== undefined) el.value = value;
  return el;
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 3500);
}
