import {createHistory, readDraft, saveDraft, DRAFT_KEY} from './project-history.js';
import {validateScore} from './music.js';
import {$} from './dom.js';
import {t, isEn, onLangChange} from './i18n.js';

const settings = ['mode', 'wordPreset', 'wordPaper', 'wordMarks', 'wordLyricLayout', 'wordTempo', 'wordWording'];
export function connectProjectSession({getScore, installScore, isBusy}) {
  let history,
    versions = [],
    restoring = false,
    timer,
    conflict = false,
    lastRaw = null,
    writeAllowed = false,
    lastMsgKey = '',
    lastMsgTime = null;
  let fallbackDb;
  const dateLocale = () => (isEn() ? 'en-US' : 'zh-TW');
  const setStatus = (key, time = null) => {
    lastMsgKey = key;
    lastMsgTime = time;
    $('draftStatus').textContent = time ? t(key, {time: new Date(time).toLocaleTimeString(dateLocale())}) : t(key);
  };
  const project = () => ({
    score: getScore(),
    settings: Object.fromEntries(settings.map(id => [id, $(id).type === 'checkbox' ? $(id).checked : $(id).value]))
  });
  function update() {
    let invalid = false;
    try {
      getScore();
    } catch {
      invalid = true;
    }
    $('undoEdit').disabled = isBusy() || (!invalid && !history?.canUndo);
    $('redoEdit').disabled = isBusy() || !history?.canRedo;
  }
  function persist() {
    if (conflict || !writeAllowed) return;
    const write = () => {
      if (conflict) return;
      try {
        if (localStorage.getItem(DRAFT_KEY) !== lastRaw) {
          conflict = true;
          setStatus('draftConflictPause');
          return;
        }
        saveDraft(localStorage, project(), versions);
        lastRaw = localStorage.getItem(DRAFT_KEY);
        setStatus('draftSavedAt', Date.now());
        return true;
      } catch {
        setStatus('draftSaveError');
      }
    };
    if (!fallbackDb) return Promise.resolve(write());
    return new Promise(resolve => {
      try {
        const tx = fallbackDb.transaction('draft', 'readwrite');
        let result = false;
        tx.objectStore('draft').get('lock').onsuccess = () => {
          result = !!write();
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = tx.onerror = () => {
          setStatus('draftQuotaError');
          resolve(false);
        };
      } catch {
        setStatus('draftBackupOnly');
        resolve(false);
      }
    });
  }
  function capture() {
    if (restoring) return;
    clearTimeout(timer);
    try {
      const snap = project();
      if (!history) history = createHistory(snap);
      else history.record(snap);
    } catch {
      update();
      return;
    }
    update();
    persist();
  }
  function restore(value) {
    restoring = true;
    try {
      installScore(value.score);
      for (const id of settings) {
        const v = value.settings?.[id];
        if ($(id).type === 'checkbox') {
          if (typeof v === 'boolean') $(id).checked = v;
        } else if ([...$(id).options].some(o => o.value === v)) $(id).value = v;
      }
      $('wordPaper').dispatchEvent(new Event('change'));
    } finally {
      restoring = false;
    }
    update();
  }
  function listVersions() {
    const selected = $('versionList').value;
    $('versionList').replaceChildren(
      ...versions
        .map((v, i) => {
          const option = document.createElement('option');
          option.value = i;
          option.textContent = `${new Date(v.time).toLocaleString(dateLocale())} · ${
            v.project.score.title || t('untitledShort')
          }`;
          return option;
        })
        .reverse()
    );
    if (selected !== '' && [...$('versionList').options].some(o => o.value === selected)) {
      $('versionList').value = selected;
    }
    $('restoreVersion').disabled = !versions.length;
  }
  onLangChange(() => {
    listVersions();
    if (lastMsgKey) setStatus(lastMsgKey, lastMsgTime);
  });
  function step(direction) {
    if (isBusy()) return;
    try {
      project();
    } catch {
      if (direction === 'undo') {
        restore(history.current);
        persist();
      }
      return;
    }
    capture();
    const value = history[direction]();
    if (value) {
      restore(value);
      persist();
    }
    update();
  }
  $('undoEdit').onclick = () => step('undo');
  $('redoEdit').onclick = () => step('redo');
  $('saveVersion').onclick = async () => {
    if (isBusy()) return;
    if (conflict || !writeAllowed) {
      setStatus('draftCannotSaveVersion');
      return;
    }
    try {
      capture();
      const previous = versions;
      versions = [...versions, {time: new Date().toISOString(), project: project()}].slice(-20);
      $('saveVersion').disabled = true;
      if (!(await persist())) versions = previous;
      listVersions();
    } catch {
      setStatus('draftFixBeforeVersion');
    } finally {
      $('saveVersion').disabled = false;
    }
  };
  $('restoreVersion').onclick = () => {
    if (isBusy()) return;
    const v = versions[Number($('versionList').value)];
    if (v) {
      capture();
      restore(v.project);
      capture();
    }
  };
  document.addEventListener('change', e => {
    if (settings.includes(e.target.id)) capture();
  });
  window.addEventListener('pagehide', capture);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) capture();
  });
  window.addEventListener('storage', e => {
    if (e.key === DRAFT_KEY) {
      conflict = true;
      setStatus('draftStorageConflict');
    }
  });
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y') {
      e.preventDefault();
      step(e.shiftKey || e.key.toLowerCase() === 'y' ? 'redo' : 'undo');
    }
  });
  return {
    capture,
    update,
    schedule() {
      clearTimeout(timer);
      timer = setTimeout(capture, 600);
    },
    async start() {
      const initialize = () => {
        try {
          lastRaw = localStorage.getItem(DRAFT_KEY);
          const saved = readDraft(localStorage, validateScore);
          if (saved) {
            versions = saved.versions;
            restore(saved.draft);
          }
          setStatus(saved ? 'draftRestored' : 'draftAutoSave');
        } catch {
          conflict = true;
          setStatus('draftReadError');
        }
        try {
          history = createHistory(project());
        } catch {
          history = null;
        }
        listVersions();
        update();
        if (!writeAllowed) setStatus('draftOtherTab');
      };
      if (!navigator.locks) {
        try {
          fallbackDb = await new Promise((resolve, reject) => {
            const request = indexedDB.open('numbered-score-studio-draft-lock', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('draft');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(Error('無法開啟草稿儲存'));
          });
          writeAllowed = true;
        } catch {}
        initialize();
        return;
      }
      await new Promise(resolve => {
        navigator.locks
          .request(DRAFT_KEY, {ifAvailable: true}, lock => {
            writeAllowed = !!lock;
            initialize();
            resolve();
            // 持有此分頁的寫入權直到離開；pagehide 能同步完成最後一次保存。
            if (lock) return new Promise(() => {});
          })
          .catch(() => {
            initialize();
            resolve();
          });
      });
    }
  };
}
