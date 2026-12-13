import {$} from './dom.js';
import {t, categoryLabel, onLangChange} from './i18n.js';

export const categories = ['音高', '拍數', '和弦', '歌詞'];
export function pendingItems(score) {
  if (!Array.isArray(score.reviewItems)) return [];
  const seen = new Set();
  return score.reviewItems.filter(item => {
    if (
      !item ||
      typeof item.section !== 'string' ||
      !Object.hasOwn(score.sections, item.section) ||
      !Number.isInteger(item.index) ||
      item.index < 0 ||
      !score.sections[item.section][item.index] ||
      !categories.includes(item.category)
    )
      return false;
    const id = JSON.stringify([item.section, item.index, item.category]);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
export function addReviewItems(score, items = []) {
  if (!score || !Array.isArray(items) || !items.length) return pendingItems(score || {});
  const merged = pendingItems({...score, reviewItems: [...pendingItems(score), ...items]});
  if (merged.length) score.reviewItems = merged;
  else delete score.reviewItems;
  return merged;
}
export function connectReviewList({state, label, jump, save}) {
  let previousSection;
  const number = $('markBar');
  function render() {
    const {score, current} = state();
    if (!score) return;
    number.max = score.sections[current].length;
    if (previousSection !== current || Number(number.value) > Number(number.max)) number.value = '1';
    previousSection = current;
    $('markSection').textContent = label(current);
    const items = pendingItems(score),
      marked = new Set(items.filter(m => m.section === current).map(m => m.index));
    [...$('measures').children].forEach((row, i) => row.classList.toggle('needs-review', marked.has(i)));
    $('markCount').textContent = items.length;
    $('markList').replaceChildren(
      ...items.map(m => {
        const li = document.createElement('li');
        const go = document.createElement('button'),
          done = document.createElement('button');
        go.type = done.type = 'button';
        go.className = done.className = 'quiet';
        go.dataset.kind = done.dataset.kind = 'tool';
        const title = t('markItemTitle', {
          sec: label(m.section),
          bar: m.index + 1,
          cat: categoryLabel(m.category)
        });
        go.textContent = m.reason ? `${title}（${m.reason}）` : title;
        go.onclick = () => jump(m.section, m.index, m.category);
        done.textContent = t('markDoneBtn');
        done.setAttribute('aria-label', t('markDoneAria', {title}));
        done.onclick = () => {
          score.reviewItems = pendingItems(score).filter(item => item !== m);
          if (!score.reviewItems.length) delete score.reviewItems;
          save();
          render();
          $('markMessage').textContent = t('markDoneMsg', {title});
        };
        li.append(go, done);
        return li;
      })
    );
  }
  onLangChange(render);
  $('markAdd').onclick = () => {
    const {score, current} = state();
    if (!score) return;
    const index = Number(number.value) - 1,
      category = $('markCategory').value;
    if (!Number.isInteger(index) || index < 0 || index >= score.sections[current].length) {
      $('markMessage').textContent = t('markInvalidBar');
      return;
    }
    const items = pendingItems(score);
    if (items.some(m => m.section === current && m.index === index && m.category === category)) {
      $('markMessage').textContent = t('markDuplicate');
      return;
    }
    score.reviewItems = [...items, {section: current, index, category}];
    save();
    render();
    const title = t('markItemTitle', {
      sec: label(current),
      bar: index + 1,
      cat: categoryLabel(category)
    });
    $('markMessage').textContent = t('markAdded', {title});
  };
  return {
    render,
    select(index) {
      number.value = index + 1;
    },
    addItems(items) {
      const {score} = state();
      if (!score || !Array.isArray(items) || !items.length) return [];
      const merged = addReviewItems(score, items);
      save();
      render();
      return merged;
    }
  };
}
