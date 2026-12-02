import {t, onLangChange} from './i18n.js';

export function connectMobileWorkspace() {
  const links = [...document.querySelectorAll('.mobile-nav a')];
  const sections = links.map(a => document.querySelector(a.hash));
  let frame = 0;
  const update = () => {
    frame = 0;
    const threshold = Math.min(160, innerHeight / 3);
    let active = 0;
    sections.forEach((panel, i) => {
      if (panel.getBoundingClientRect().top <= threshold) active = i;
    });
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) active = sections.length - 1;
    links.forEach((a, i) => {
      if (i === active) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, {passive: true});
  window.addEventListener('resize', schedule);
  links.forEach((link, i) =>
    link.addEventListener('click', e => {
      e.preventDefault();
      sections[i].scrollIntoView({behavior: 'instant', block: 'start'});
      sections[i].focus({preventScroll: true});
      update();
    })
  );
  update();

  const install = document.getElementById('installStudio'),
    hint = document.getElementById('installHint');
  let deferred,
    isStandalone = false,
    hintKey = 'installHint';
  const renderInstall = () => {
    install.textContent = isStandalone ? t('installInstalled') : t('installStudio');
    hint.textContent = t(hintKey);
  };
  onLangChange(renderInstall);
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
  });
  const installed = () => {
    isStandalone = true;
    hintKey = 'installStandaloneHint';
    renderInstall();
  };
  window.addEventListener('appinstalled', () => {
    deferred = null;
    hintKey = 'installDoneHint';
    renderInstall();
  });
  install.onclick = async () => {
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) {
      installed();
      return;
    }
    if (deferred) {
      const prompt = deferred;
      deferred = null;
      try {
        await prompt.prompt();
        const {outcome} = await prompt.userChoice;
        hintKey = outcome === 'accepted' ? 'installAcceptedHint' : 'installDismissedHint';
        renderInstall();
        return;
      } catch {}
    }
    hintKey = 'installManualHint';
    renderInstall();
  };
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) installed();
  connectOffline();
}
function connectOffline() {
  const status = document.getElementById('offlineStatus');
  if (!document.documentElement.hasAttribute('data-offline-build')) return;
  if (!('serviceWorker' in navigator)) {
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
