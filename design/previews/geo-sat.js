// GEO helper behaviour for the previews: eyes follow the pointer, a click sends a short signal ping.
document.addEventListener('pointermove', e => {
  document.querySelectorAll('.geo').forEach(g => {
    const r = g.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 300);
    g.style.setProperty('--lx', (dx / d * 7 * k).toFixed(1)); g.style.setProperty('--ly', (dy / d * 5 * k).toFixed(1));
  });
});
document.addEventListener('click', e => {
  const g = e.target.closest('.geo'); if (!g) return;
  g.classList.remove('is-ping'); void g.getBoundingClientRect(); g.classList.add('is-ping');
  setTimeout(() => g.classList.remove('is-ping'), 900);
});
