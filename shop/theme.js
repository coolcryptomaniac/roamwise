/* Optional storefront appearance only. No catalogue, cart or payment state is changed. */
(function () {
  'use strict';
  const root = document.documentElement;
  const picker = document.getElementById('rw-shop-theme');
  if (!picker) return;
  const key = 'rwShopThemeV1';
  const valid = (value) => value === 'editorial' ? 'editorial' : 'original';
  const apply = (value) => {
    const selected = valid(value);
    root.dataset.rwShopTheme = selected;
    picker.value = selected;
  };
  let saved = 'original';
  try { saved = localStorage.getItem(key); } catch (_) {}
  apply(saved);
  picker.addEventListener('change', () => {
    apply(picker.value);
    try { localStorage.setItem(key, picker.value); } catch (_) {}
  });
  window.addEventListener('storage', (event) => {
    if (event.key === key) apply(event.newValue);
  });
})();
