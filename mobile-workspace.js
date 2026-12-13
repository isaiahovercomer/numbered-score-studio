import {t, onLangChange} from './i18n.js';

export function connectMobileWorkspace() {
  const navGroups = [
    [...document.querySelectorAll('.step-bar a')],
    [...document.querySelectorAll('.mobile-nav a')]
  ].filter(list => list.length);
  const allLinks = navGroups.flat();
  const targets = [...new Set(allLinks.map(a => a.hash))].map(hash => document.querySelector(hash)).filter(Boolean);
  let frame = 0;
  let clickNav = null;

  const setActive = activeHash => {
    for (const a of allLinks) {
      const isCurrent = a.hash === activeHash;
      a.classList.toggle('active', isCurrent);
      if (isCurrent) a.setAttribute('aria-current', 'step');
      else a.removeAttribute('aria-current');
    }
  };

  const clearClickNav = () => {
    if (!clickNav) return;
    clearTimeout(clickNav.timer);
    clickNav = null;
  };

  const marginTop = panel => parseFloat(getComputedStyle(panel).scrollMarginTop) || 0;

  const computeActiveHash = () => {
    const y = window.scrollY ?? document.documentElement.scrollTop ?? 0;
    const docHeight = document.documentElement.scrollHeight;
    if (y <= 2) return '#' + targets[0].id;
    if (y > 0 && Math.ceil(window.innerHeight + y) >= docHeight - 16) {
      return '#' + targets[targets.length - 1].id;
    }
    const anchor = Math.min(200, Math.max(80, window.innerHeight * 0.28));
    let active = 0;
    targets.forEach((panel, i) => {
      if (panel.getBoundingClientRect().top <= anchor) active = i;
    });
    return '#' + targets[active].id;
  };

  const update = () => {
    frame = 0;
    if (!targets.length) return;
    if (clickNav) {
      const dist = Math.abs(clickNav.panel.getBoundingClientRect().top - marginTop(clickNav.panel));
      const y = window.scrollY ?? document.documentElement.scrollTop ?? 0;
      const atBottom = y > 0 && Math.ceil(window.innerHeight + y) >= document.documentElement.scrollHeight - 16;
      const atTop = y <= 2;
      const isFirst = clickNav.panel === targets[0];
      const isLast = clickNav.panel === targets[targets.length - 1];
      if (dist <= 24 || (isLast && atBottom) || (isFirst && atTop)) {
        const arrivedHash = clickNav.hash;
        clearClickNav();
        setActive(arrivedHash);
        return;
      }
      if (dist <= clickNav.lastDist + 2) {
        clickNav.lastDist = dist;
        setActive(clickNav.hash);
        return;
      }
      clearClickNav();
    }
    setActive(computeActiveHash());
  };

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, {passive: true});
  window.addEventListener('resize', schedule);
  window.addEventListener('scrollend', () => {
    if (!clickNav) {
      schedule();
      return;
    }
    const targetHash = clickNav.hash;
    clearClickNav();
    setActive(targetHash);
  });
  for (const ev of ['wheel', 'touchstart']) {
    window.addEventListener(ev, clearClickNav, {passive: true});
  }
  document.addEventListener('scorechange', schedule);
  if (typeof IntersectionObserver === 'function' && targets.length) {
    const observer = new IntersectionObserver(schedule, {threshold: [0, 0.25, 0.5, 0.75, 1]});
    for (const panel of targets) observer.observe(panel);
  }
  for (const link of allLinks) {
    link.addEventListener('click', e => {
      const panel = document.querySelector(link.hash);
      if (!panel) return;
      e.preventDefault();
      clearClickNav();
      const dist = Math.abs(panel.getBoundingClientRect().top - marginTop(panel));
      clickNav = {
        hash: link.hash,
        panel,
        lastDist: dist,
        timer: setTimeout(clearClickNav, 900)
      };
      setActive(link.hash);
      panel.scrollIntoView({behavior: 'smooth', block: 'start'});
      panel.focus({preventScroll: true});
    });
  }
  update();
  connectOffline();
}

function connectOffline() {
  const status = document.getElementById('offlineStatus');
  if (!document.documentElement.hasAttribute('data-offline-build')) return;
  if (!('serviceWorker' in navigator)) {
    if (!status) return;
    const sync = () => {
      status.textContent = t('offlineUnsupported');
    };
    sync();
    onLangChange(sync);
    return;
  }
  let ready = false,
    failed = false;
  const update = () => {
    if (!status) return;
    if (ready) status.textContent = navigator.onLine ? t('offlineReady') : t('offlineActive');
    else if (failed) status.textContent = t('offlineFailed');
    else status.textContent = t('offlinePreparing');
  };
  update();
  onLangChange(update);
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  navigator.serviceWorker
    .register('./sw.js')
    .then(reg => {
      const sync = () => {
        ready = reg.active?.state === 'activated';
        update();
      };
      const observe = worker => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'redundant' && !reg.active) failed = true;
          sync();
        });
      };
      observe(reg.installing || reg.waiting || reg.active);
      reg.addEventListener('updatefound', () => observe(reg.installing));
      navigator.serviceWorker.ready.then(() => {
        ready = true;
        update();
      });
      sync();
    })
    .catch(() => {
      failed = true;
      update();
    });
}
