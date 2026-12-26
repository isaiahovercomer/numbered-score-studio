// 譜間簡譜工作室 — Google／LINE 雙登入、雙向綁定、使用情形追蹤與管理後台

const isApiEnabled = () =>
  (location.protocol === 'https:' && !location.hostname.endsWith('.github.io')) ||
  location.port === '8788' ||
  window.__NSS_AUTH_ENABLED__ === true ||
  new URLSearchParams(location.search).get('auth_api') === '1';

const COPY = {
  zh: {
    signIn: '登入',
    account: '帳號',
    admin: '後台',
    accountTitle: '帳號與登入設定',
    close: '關閉',
    freeNote:
      '所有簡譜編輯與匯出功能皆可免登入使用。登入後可綁定 Google 與 LINE 帳號並保留使用紀錄。',
    apiOfflineNote: '目前為本機或靜態預覽模式，完整雙登入服務請於正式網站開啟。',
    signInGoogle: '使用 Google 帳號登入',
    signInLine: '使用 LINE 帳號登入',
    noProvider: '目前尚未啟用登入服務，您仍可自由使用所有簡譜功能。',
    lineInAppWarn:
      '偵測到 LINE 內建瀏覽器，Google 登入可能會被阻擋。請改用 Safari／Chrome 或直接以 LINE 登入。',
    linkedTitle: '雙向綁定狀態（Google ↔ LINE）',
    linkedHint: '同時綁定 Google 與 LINE 後，日後無論用哪一種方式登入，皆為同一位使用者。',
    connected: '已綁定',
    notConnected: '未綁定',
    linkGoogle: '綁定 Google',
    linkLine: '綁定 LINE',
    unlink: '解除綁定',
    unlinkConfirm: '確定要解除此登入方式的綁定嗎？',
    needTwoToUnlink: '至少需保留一種登入方式',
    signOut: '登出',
    signedOut: '已登出帳號。',
    noticeLinked: '帳號綁定成功！之後可直接藉著 Google 或 LINE 登入。',
    noticeMerged: '帳號已自動合併！兩邊的使用紀錄皆已完整保留。',
    errorRevoked: '此帳號目前已被停權，如有疑問請聯繫網站管理員。',
    errorGeneric: '登入或綁定未完成，請稍後再試。',
    errorConflict: '此帳號已被其他使用者綁定，無法重複綁定。',
    errorCancelled: '已取消登入授權。',
    loginCount: '登入次數',
    adminTitle: '譜間管理後台',
    totalUsers: '總使用者',
    activeUsers: '啟用中',
    revokedUsers: '已停權',
    dualBoundUsers: '雙向綁定',
    googleUsers: 'Google',
    lineUsers: 'LINE',
    totalEvents: '總使用紀錄',
    active24h: '24 小時活躍',
    searchPlaceholder: '搜尋姓名、Email、ID…',
    filterAll: '全部使用者',
    filterBoth: '雙向綁定',
    filterGoogleOnly: '僅 Google',
    filterLineOnly: '僅 LINE',
    filterRevoked: '已停權',
    refresh: '重新整理',
    showingRange: '顯示第 {from}–{to} 位，共 {total} 位',
    noUsersFound: '找不到符合條件的使用者。',
    prevPage: '上一頁',
    nextPage: '下一頁',
    loadMore: '載入更多',
    pageInfo: '第 {page} / {totalPages} 頁',
    eventsCount: '{n} 筆紀錄',
    loginsShort: '登入 {n} 次',
    backToUsers: '← 返回列表',
    revokeBtn: '停權',
    restoreBtn: '復權',
    revokePrompt: '請輸入停權原因（可留空）：',
    protectedSelf: '本人受保護',
    protectedOwner: '擁有者受保護',
    activityTitle: '使用情形時間軸',
    noEvents: '目前尚無使用紀錄。',
    loading: '載入中…',
    loadError: '載入失敗，請重試。',
    ownerBadge: '擁有者',
    statusActive: '啟用中',
    statusRevoked: '已停權',
    revokedReason: '停權原因：',
  },
  en: {
    signIn: 'Sign In',
    account: 'Account',
    admin: 'Admin',
    accountTitle: 'Account & Sign-In',
    close: 'Close',
    freeNote:
      'All score tools work without signing in. Sign in to link Google & LINE and keep usage history.',
    apiOfflineNote: 'Static or local preview mode. Full OAuth sign-in is active on the live site.',
    signInGoogle: 'Sign in with Google',
    signInLine: 'Sign in with LINE',
    noProvider: 'Sign-in is not configured yet. You can freely use all score features.',
    lineInAppWarn:
      'LINE in-app browser detected. Google sign-in may be blocked — use Safari/Chrome or LINE.',
    linkedTitle: 'Linked Accounts (Google ↔ LINE)',
    linkedHint: 'Link both Google and LINE so either sign-in opens the same account.',
    connected: 'Linked',
    notConnected: 'Not linked',
    linkGoogle: 'Link Google',
    linkLine: 'Link LINE',
    unlink: 'Unlink',
    unlinkConfirm: 'Unlink this sign-in method from your account?',
    needTwoToUnlink: 'Keep at least one sign-in method',
    signOut: 'Sign Out',
    signedOut: 'Signed out.',
    noticeLinked: 'Account linked! You can now sign in with either Google or LINE.',
    noticeMerged: 'Accounts merged! Usage history from both accounts has been combined.',
    errorRevoked: 'This account has been revoked. Please contact the administrator.',
    errorGeneric: 'Sign-in or linking could not be completed. Please try again.',
    errorConflict: 'That account is already linked to another user.',
    errorCancelled: 'Sign-in was cancelled.',
    loginCount: 'Sign-ins',
    adminTitle: 'Admin Console',
    totalUsers: 'Total Users',
    activeUsers: 'Active',
    revokedUsers: 'Revoked',
    dualBoundUsers: 'Dual Linked',
    googleUsers: 'Google',
    lineUsers: 'LINE',
    totalEvents: 'Total Events',
    active24h: 'Active 24h',
    searchPlaceholder: 'Search name, email, ID…',
    filterAll: 'All users',
    filterBoth: 'Dual linked',
    filterGoogleOnly: 'Google only',
    filterLineOnly: 'LINE only',
    filterRevoked: 'Revoked',
    refresh: 'Refresh',
    showingRange: 'Showing {from}–{to} of {total}',
    noUsersFound: 'No matching users found.',
    prevPage: 'Previous',
    nextPage: 'Next',
    loadMore: 'Load More',
    pageInfo: 'Page {page} / {totalPages}',
    eventsCount: '{n} events',
    loginsShort: '{n} logins',
    backToUsers: '← Back to Users',
    revokeBtn: 'Revoke',
    restoreBtn: 'Restore',
    revokePrompt: 'Reason for revoking access (optional):',
    protectedSelf: 'Protected (self)',
    protectedOwner: 'Protected (owner)',
    activityTitle: 'Usage Timeline',
    noEvents: 'No usage events recorded yet.',
    loading: 'Loading…',
    loadError: 'Failed to load data. Please retry.',
    ownerBadge: 'Owner',
    statusActive: 'Active',
    statusRevoked: 'Revoked',
    revokedReason: 'Reason: ',
  },
};

function getLang() {
  const htmlLang = (document.documentElement?.lang || '').toLowerCase();
  return htmlLang.startsWith('en') ? 'en' : 'zh';
}

function tr(key, vars = null) {
  const table = COPY[getLang()] || COPY.zh;
  let text = table[key] || COPY.zh[key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') node.className = v;
    else if (k === 'textContent') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v === true) {
      node.setAttribute(k, '');
    } else {
      node.setAttribute(k, String(v));
    }
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.append(document.createTextNode(String(child)));
    } else {
      node.append(child);
    }
  }
  return node;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(getLang() === 'en' ? 'en-US' : 'zh-TW', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function makeAvatar(url, name, className) {
  if (url && /^https?:\/\//i.test(url)) {
    const img = el('img', {
      className,
      src: url,
      alt: '',
      referrerpolicy: 'no-referrer',
      loading: 'lazy',
    });
    img.addEventListener('error', () => {
      const text = (name || '?').slice(0, 1).toUpperCase();
      img.replaceWith(el('span', { className, textContent: text }));
    });
    return img;
  }
  return el('span', { className, textContent: (name || '?').slice(0, 1).toUpperCase() });
}

function isLineInAppBrowser() {
  return /\bLine\//i.test(navigator.userAgent || '');
}

const state = {
  apiEnabled: false,
  config: { googleLogin: true, lineLogin: true },
  user: null,
  accountBtn: null,
  adminBtn: null,
  accountDialog: null,
  adminDialog: null,
  admin: {
    overview: null,
    q: '',
    filter: 'all',
    page: 1,
    pageSize: 30,
    users: [],
    total: 0,
    totalPages: 1,
    hasMore: false,
    selectedUserId: null,
    detailData: null,
    detailPage: 1,
  },
};

let toastTimer = null;
function showToast(message, isError = false) {
  if (!document.body) return;
  document.getElementById('nss-auth-toast')?.remove();
  if (toastTimer) clearTimeout(toastTimer);
  const toast = el(
    'div',
    {
      id: 'nss-auth-toast',
      className: `nss-toast${isError ? ' is-error' : ''}`,
      role: 'status',
      'aria-live': 'polite',
    },
    [
      el('span', { textContent: message }),
      el('button', {
        type: 'button',
        className: 'nss-toast-close',
        'aria-label': tr('close'),
        textContent: '×',
        onClick: () => toast.remove(),
      }),
    ]
  );
  document.body.append(toast);
  toastTimer = setTimeout(() => toast.remove(), 6000);
}

function handleAuthQueryNotices() {
  try {
    const url = new URL(location.href);
    const notice = url.searchParams.get('auth_notice');
    const error = url.searchParams.get('auth_error');
    if (!notice && !error) return;
    if (notice === 'linked') showToast(tr('noticeLinked'), false);
    else if (notice === 'merged') showToast(tr('noticeMerged'), false);
    else if (error === 'revoked') showToast(tr('errorRevoked'), true);
    else if (error === 'oauth_cancelled') showToast(tr('errorCancelled'), true);
    else if (error === 'provider_already_linked' || error === 'merge_provider_conflict') {
      showToast(tr('errorConflict'), true);
    } else if (error) {
      showToast(tr('errorGeneric'), true);
    }
    url.searchParams.delete('auth_notice');
    url.searchParams.delete('auth_error');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch {
    // ignore
  }
}

function currentReturnTo() {
  return `${location.pathname}${location.search}${location.hash}`;
}

function buildAuthUrl(provider, mode = 'login') {
  const params = new URLSearchParams({ returnTo: currentReturnTo() });
  if (mode === 'link') params.set('mode', 'link');
  return `/api/auth/${provider}/start?${params.toString()}`;
}

function getSongTitle() {
  const input = document.getElementById('title');
  const val = input?.value?.trim();
  return val ? val.slice(0, 200) : undefined;
}

export function trackEvent(eventType, details = {}) {
  if (!state.apiEnabled || !state.user) return;
  const payload = {
    eventType,
    actionTarget: details.actionTarget || undefined,
    songTitle: details.songTitle || getSongTitle(),
    lang: details.lang || getLang(),
    meta: details.meta || undefined,
  };
  try {
    fetch('/api/usage/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => {});
  } catch {
    // ignore
  }
}

function renderHeaderButtons() {
  const actions = document.querySelector('.top-actions');
  if (!actions) return;

  if (!state.accountBtn) {
    state.accountBtn = el('button', {
      id: 'nss-account-open',
      type: 'button',
      className: 'nss-auth-btn',
      onClick: () => openAccountDialog(),
    });
    actions.append(state.accountBtn);
  }

  state.accountBtn.textContent = '';
  if (state.user) {
    const label = state.user.displayName || state.user.email || tr('account');
    state.accountBtn.append(
      makeAvatar(state.user.avatarUrl, label, 'nss-auth-avatar-sm'),
      el('span', { className: 'nss-auth-label', textContent: label })
    );
    state.accountBtn.setAttribute('aria-label', tr('accountTitle'));
  } else {
    state.accountBtn.append(el('span', { textContent: tr('signIn') }));
    state.accountBtn.setAttribute('aria-label', tr('signIn'));
  }

  if (state.user?.isAdmin) {
    if (!state.adminBtn) {
      state.adminBtn = el('button', {
        id: 'nss-admin-open',
        type: 'button',
        className: 'nss-auth-btn nss-auth-btn-admin',
        onClick: () => openAdminDialog(),
      });
      actions.append(state.adminBtn);
    }
    state.adminBtn.textContent = tr('admin');
    state.adminBtn.hidden = false;
  } else if (state.adminBtn) {
    state.adminBtn.remove();
    state.adminBtn = null;
  }
}

function ensureDialog(id, extraClass = '') {
  let dlg = document.getElementById(id);
  if (!dlg) {
    dlg = el('dialog', {
      id,
      className: `nss-dialog${extraClass ? ` ${extraClass}` : ''}`,
    });
    dlg.addEventListener('click', e => {
      if (e.target === dlg) dlg.close();
    });
    document.body.append(dlg);
  }
  return dlg;
}

function renderAccountDialog() {
  const dlg = ensureDialog('nss-account-dialog');
  state.accountDialog = dlg;
  dlg.textContent = '';

  const body = el('div', { className: 'nss-dialog-body' });

  if (!state.user) {
    body.append(el('p', { className: 'nss-note', textContent: tr('freeNote') }));
    if (!state.apiEnabled) {
      body.append(el('div', { className: 'nss-warn-box', textContent: tr('apiOfflineNote') }));
    }
    if (isLineInAppBrowser() && state.config.googleLogin) {
      body.append(el('div', { className: 'nss-warn-box', textContent: tr('lineInAppWarn') }));
    }

    const stack = el('div', { className: 'nss-oauth-stack' });
    if (state.config.googleLogin) {
      stack.append(
        el('a', {
          className: 'nss-oauth-btn nss-oauth-google',
          href: buildAuthUrl('google', 'login'),
          textContent: tr('signInGoogle'),
        })
      );
    }
    if (state.config.lineLogin) {
      stack.append(
        el('a', {
          className: 'nss-oauth-btn nss-oauth-line',
          href: buildAuthUrl('line', 'login'),
          textContent: tr('signInLine'),
        })
      );
    }
    if (!state.config.googleLogin && !state.config.lineLogin) {
      stack.append(el('div', { className: 'nss-empty', textContent: tr('noProvider') }));
    }
    body.append(stack);
  } else {
    const u = state.user;
    const identities = Array.isArray(u.identities) ? u.identities : [];
    const googleId = identities.find(i => i.provider === 'google');
    const lineId = identities.find(i => i.provider === 'line');
    const canUnlink = identities.length >= 2;

    body.append(
      el('div', { className: 'nss-profile-card' }, [
        makeAvatar(u.avatarUrl, u.displayName || u.email, 'nss-avatar-lg'),
        el('div', { className: 'nss-profile-info' }, [
          el('div', { className: 'nss-profile-name', textContent: u.displayName || tr('account') }),
          u.email ? el('div', { className: 'nss-profile-email', textContent: u.email }) : null,
          el('div', {
            className: 'nss-profile-email',
            textContent: `${tr('loginCount')}：${u.loginCount || 1}`,
          }),
        ]),
      ])
    );

    body.append(el('h3', { className: 'nss-section-title', textContent: tr('linkedTitle') }));
    body.append(el('p', { className: 'nss-note', textContent: tr('linkedHint') }));

    const list = el('div', { className: 'nss-link-list' });
    for (const [provider, label, idRow, enabled, linkLabel] of [
      ['google', 'Google', googleId, state.config.googleLogin, tr('linkGoogle')],
      ['line', 'LINE', lineId, state.config.lineLogin, tr('linkLine')],
    ]) {
      const actionArea = el('div');
      if (idRow) {
        const unlinkBtn = el('button', {
          type: 'button',
          className: 'nss-btn nss-btn-danger',
          disabled: !canUnlink,
          title: canUnlink ? tr('unlink') : tr('needTwoToUnlink'),
          textContent: tr('unlink'),
          onClick: async () => {
            if (!canUnlink || !window.confirm(tr('unlinkConfirm'))) return;
            unlinkBtn.disabled = true;
            try {
              const res = await fetch('/api/auth/unlink', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ provider }),
                credentials: 'same-origin',
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'unlink_failed');
              state.user = data.user;
              renderHeaderButtons();
              renderAccountDialog();
            } catch {
              showToast(tr('errorGeneric'), true);
              unlinkBtn.disabled = false;
            }
          },
        });
        actionArea.append(unlinkBtn);
      } else if (enabled) {
        actionArea.append(
          el('a', {
            className: 'nss-btn nss-btn-primary',
            href: buildAuthUrl(provider, 'link'),
            textContent: linkLabel,
          })
        );
      }

      const badgeClass = provider === 'google' ? 'nss-badge-google' : 'nss-badge-line';
      list.append(
        el('div', { className: 'nss-link-row' }, [
          el('div', { className: 'nss-link-meta' }, [
            el('div', { className: 'nss-link-provider' }, [
              el('span', { className: `nss-badge ${badgeClass}`, textContent: label }),
              el('span', { textContent: idRow ? tr('connected') : tr('notConnected') }),
            ]),
            idRow
              ? el('div', {
                  className: 'nss-link-sub',
                  textContent: idRow.email || idRow.displayName || idRow.providerSub,
                })
              : null,
          ]),
          actionArea,
        ])
      );
    }
    body.append(list);

    const footer = el('div', { className: 'nss-account-footer' });
    if (u.isAdmin) {
      footer.append(
        el('button', {
          type: 'button',
          className: 'nss-btn nss-btn-primary',
          textContent: tr('adminTitle'),
          onClick: () => {
            dlg.close();
            openAdminDialog();
          },
        })
      );
    }
    footer.append(
      el('button', {
        type: 'button',
        className: 'nss-btn nss-btn-danger',
        textContent: tr('signOut'),
        onClick: async () => {
          try {
            await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
          } catch {
            // ignore
          }
          state.user = null;
          dlg.close();
          renderHeaderButtons();
          showToast(tr('signedOut'), false);
        },
      })
    );
    body.append(footer);
  }

  dlg.append(
    el('div', { className: 'nss-dialog-wrap' }, [
      el('div', { className: 'nss-dialog-header' }, [
        el('h2', { className: 'nss-dialog-title', textContent: tr('accountTitle') }),
        el('button', {
          type: 'button',
          className: 'nss-dialog-close',
          'aria-label': tr('close'),
          textContent: '×',
          onClick: () => dlg.close(),
        }),
      ]),
      body,
    ])
  );
}

function openAccountDialog() {
  renderAccountDialog();
  if (!state.accountDialog.open) state.accountDialog.showModal();
}

// === 管理後台 ===

async function fetchAdminOverview() {
  const res = await fetch('/api/admin/overview', { credentials: 'same-origin' });
  if (!res.ok) throw new Error('overview_failed');
  state.admin.overview = await res.json();
}

async function fetchAdminUsers(append = false) {
  const a = state.admin;
  const params = new URLSearchParams({
    page: String(a.page),
    pageSize: String(a.pageSize),
  });
  if (a.q) params.set('q', a.q);
  if (a.filter === 'both') params.set('linked', 'both');
  else if (a.filter === 'google_only') params.set('provider', 'google_only');
  else if (a.filter === 'line_only') params.set('provider', 'line_only');
  else if (a.filter === 'revoked') params.set('status', 'revoked');

  const res = await fetch(`/api/admin/users?${params.toString()}`, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('users_failed');
  const data = await res.json();
  a.users = append ? [...a.users, ...data.users] : data.users;
  a.total = data.total;
  a.totalPages = data.totalPages;
  a.hasMore = data.hasMore;
}

async function fetchAdminUserDetail(userId, append = false) {
  const a = state.admin;
  const params = new URLSearchParams({
    page: String(a.detailPage),
    pageSize: '40',
  });
  const url = `/api/admin/users/${encodeURIComponent(userId)}?${params.toString()}`;
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('detail_failed');
  const data = await res.json();
  if (append && a.detailData) {
    a.detailData = { ...data, events: [...a.detailData.events, ...data.events] };
  } else {
    a.detailData = data;
  }
}

function renderAdminDialog() {
  const dlg = ensureDialog('nss-admin-dialog', 'nss-dialog-admin');
  state.adminDialog = dlg;
  dlg.textContent = '';

  const body = el('div', { className: 'nss-dialog-body' });
  if (state.admin.selectedUserId) {
    renderAdminUserDetail(body);
  } else {
    renderAdminUserList(body);
  }

  dlg.append(
    el('div', { className: 'nss-dialog-wrap' }, [
      el('div', { className: 'nss-dialog-header' }, [
        el('h2', { className: 'nss-dialog-title', textContent: tr('adminTitle') }),
        el('button', {
          type: 'button',
          className: 'nss-dialog-close',
          'aria-label': tr('close'),
          textContent: '×',
          onClick: () => dlg.close(),
        }),
      ]),
      body,
    ])
  );
}

function renderAdminUserList(body) {
  const a = state.admin;

  if (a.overview) {
    const ov = a.overview;
    const grid = el('div', { className: 'nss-kpi-grid' });
    const kpis = [
      [tr('totalUsers'), ov.totalUsers],
      [tr('activeUsers'), ov.activeUsers],
      [tr('revokedUsers'), ov.revokedUsers],
      [tr('dualBoundUsers'), ov.dualBoundUsers],
      [tr('googleUsers'), ov.googleUsers],
      [tr('lineUsers'), ov.lineUsers],
      [tr('totalEvents'), ov.totalEvents],
      [tr('active24h'), ov.active24h],
    ];
    for (const [label, val] of kpis) {
      grid.append(
        el('div', { className: 'nss-kpi-card' }, [
          el('div', { className: 'nss-kpi-label', textContent: label }),
          el('div', { className: 'nss-kpi-value', textContent: String(val ?? 0) }),
        ])
      );
    }
    body.append(grid);
  }

  let searchTimer = null;
  const searchInput = el('input', {
    type: 'search',
    placeholder: tr('searchPlaceholder'),
    value: a.q,
    'aria-label': tr('searchPlaceholder'),
  });
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      a.q = searchInput.value.trim();
      a.page = 1;
      await reloadAdminList();
    }, 280);
  });

  const filterSelect = el('select', { 'aria-label': tr('filterAll') }, [
    el('option', { value: 'all', textContent: tr('filterAll'), selected: a.filter === 'all' }),
    el('option', { value: 'both', textContent: tr('filterBoth'), selected: a.filter === 'both' }),
    el('option', {
      value: 'google_only',
      textContent: tr('filterGoogleOnly'),
      selected: a.filter === 'google_only',
    }),
    el('option', {
      value: 'line_only',
      textContent: tr('filterLineOnly'),
      selected: a.filter === 'line_only',
    }),
    el('option', {
      value: 'revoked',
      textContent: tr('filterRevoked'),
      selected: a.filter === 'revoked',
    }),
  ]);
  filterSelect.addEventListener('change', async () => {
    a.filter = filterSelect.value;
    a.page = 1;
    await reloadAdminList();
  });

  const refreshBtn = el('button', {
    type: 'button',
    className: 'nss-btn',
    textContent: tr('refresh'),
    onClick: () => loadAdminDashboard(),
  });

  body.append(el('div', { className: 'nss-admin-toolbar' }, [searchInput, filterSelect, refreshBtn]));

  const from = a.total === 0 ? 0 : (a.page - 1) * a.pageSize + 1;
  const to = Math.min(a.total, (a.page - 1) * a.pageSize + a.users.length);
  body.append(
    el('div', { className: 'nss-admin-meta' }, [
      el('span', { textContent: tr('showingRange', { from, to, total: a.total }) }),
      el('span', { textContent: tr('pageInfo', { page: a.page, totalPages: a.totalPages }) }),
    ])
  );

  if (!a.users.length) {
    body.append(el('div', { className: 'nss-empty', textContent: tr('noUsersFound') }));
    return;
  }

  const list = el('div', { className: 'nss-user-list' });
  for (const u of a.users) {
    const badges = el('div', { className: 'nss-user-badges' });
    const providers = new Set((u.identities || []).map(i => i.provider));
    if (providers.size === 0 && u.provider) providers.add(u.provider);
    if (providers.has('google')) {
      badges.append(el('span', { className: 'nss-badge nss-badge-google', textContent: 'Google' }));
    }
    if (providers.has('line')) {
      badges.append(el('span', { className: 'nss-badge nss-badge-line', textContent: 'LINE' }));
    }
    const statusClass = u.status === 'revoked' ? 'nss-badge-revoked' : 'nss-badge-active';
    const statusLabel = u.status === 'revoked' ? tr('statusRevoked') : tr('statusActive');
    badges.append(el('span', { className: `nss-badge ${statusClass}`, textContent: statusLabel }));
    if (u.isOwner) {
      badges.append(
        el('span', { className: 'nss-badge nss-badge-admin', textContent: tr('ownerBadge') })
      );
    }

    const row = el(
      'div',
      {
        className: 'nss-user-row',
        tabindex: '0',
        role: 'button',
        onClick: () => openAdminUserDetail(u.id),
        onKeydown: e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openAdminUserDetail(u.id);
          }
        },
      },
      [
        el('div', { className: 'nss-user-main' }, [
          makeAvatar(u.avatarUrl, u.displayName || u.email, 'nss-auth-avatar-sm'),
          el('div', { className: 'nss-user-text' }, [
            el('div', { className: 'nss-user-name', textContent: u.displayName || u.email || u.id }),
            el('div', { className: 'nss-user-sub', textContent: u.email || u.id }),
          ]),
        ]),
        badges,
        el('div', { className: 'nss-user-stats' }, [
          el('div', {
            textContent: `${tr('loginsShort', { n: u.loginCount ?? 0 })} · ${tr('eventsCount', {
              n: u.eventCount ?? 0,
            })}`,
          }),
          el('div', { textContent: formatDate(u.lastActiveAt) }),
        ]),
      ]
    );
    list.append(row);
  }
  body.append(list);

  const pager = el('div', { className: 'nss-pager' }, [
    el('div', { className: 'nss-pager-group' }, [
      el('button', {
        type: 'button',
        className: 'nss-btn',
        disabled: a.page <= 1,
        textContent: tr('prevPage'),
        onClick: async () => {
          if (a.page <= 1) return;
          a.page -= 1;
          await reloadAdminList();
        },
      }),
      el('button', {
        type: 'button',
        className: 'nss-btn',
        disabled: a.page >= a.totalPages,
        textContent: tr('nextPage'),
        onClick: async () => {
          if (a.page >= a.totalPages) return;
          a.page += 1;
          await reloadAdminList();
        },
      }),
    ]),
    a.hasMore
      ? el('button', {
          type: 'button',
          className: 'nss-btn nss-btn-primary',
          textContent: tr('loadMore'),
          onClick: async () => {
            a.page += 1;
            await fetchAdminUsers(true);
            renderAdminDialog();
          },
        })
      : null,
  ]);
  body.append(pager);
}

function renderAdminUserDetail(body) {
  const a = state.admin;
  const data = a.detailData;

  const backBtn = el('button', {
    type: 'button',
    className: 'nss-btn',
    textContent: tr('backToUsers'),
    onClick: () => {
      a.selectedUserId = null;
      a.detailData = null;
      a.detailPage = 1;
      renderAdminDialog();
    },
  });

  if (!data) {
    body.append(backBtn, el('div', { className: 'nss-empty', textContent: tr('loading') }));
    return;
  }

  const u = data.user;
  const isSelf = state.user && u.id === state.user.id;
  const isProtected = isSelf || u.isOwner;

  const actionGroup = el('div', { className: 'nss-detail-actions' });
  if (isProtected) {
    actionGroup.append(
      el('span', {
        className: 'nss-badge nss-badge-admin',
        textContent: isSelf ? tr('protectedSelf') : tr('protectedOwner'),
      })
    );
  } else if (u.status === 'revoked') {
    actionGroup.append(
      el('button', {
        type: 'button',
        className: 'nss-btn nss-btn-primary',
        textContent: tr('restoreBtn'),
        onClick: async () => {
          const url = `/api/admin/users/${encodeURIComponent(u.id)}/restore`;
          const res = await fetch(url, { method: 'POST', credentials: 'same-origin' });
          if (res.ok) {
            await Promise.all([
              fetchAdminOverview(),
              fetchAdminUsers(false),
              fetchAdminUserDetail(u.id, false),
            ]);
            renderAdminDialog();
          } else {
            showToast(tr('errorGeneric'), true);
          }
        },
      })
    );
  } else {
    actionGroup.append(
      el('button', {
        type: 'button',
        className: 'nss-btn nss-btn-danger',
        textContent: tr('revokeBtn'),
        onClick: async () => {
          const reason = window.prompt(tr('revokePrompt'), '');
          if (reason === null) return;
          const url = `/api/admin/users/${encodeURIComponent(u.id)}/revoke`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason }),
            credentials: 'same-origin',
          });
          if (res.ok) {
            await Promise.all([
              fetchAdminOverview(),
              fetchAdminUsers(false),
              fetchAdminUserDetail(u.id, false),
            ]);
            renderAdminDialog();
          } else {
            showToast(tr('errorGeneric'), true);
          }
        },
      })
    );
  }

  body.append(el('div', { className: 'nss-detail-header' }, [backBtn, actionGroup]));

  body.append(
    el('div', { className: 'nss-profile-card' }, [
      makeAvatar(u.avatarUrl, u.displayName || u.email, 'nss-avatar-lg'),
      el('div', { className: 'nss-profile-info' }, [
        el('div', { className: 'nss-profile-name', textContent: u.displayName || u.id }),
        u.email ? el('div', { className: 'nss-profile-email', textContent: u.email }) : null,
        el('div', {
          className: 'nss-profile-email',
          textContent: `${tr('loginCount')}：${u.loginCount || 0} · ${formatDate(u.lastActiveAt)}`,
        }),
        u.status === 'revoked' && u.revokedReason
          ? el('div', {
              className: 'nss-profile-email',
              textContent: `${tr('revokedReason')}${u.revokedReason}`,
            })
          : null,
      ]),
    ])
  );

  const idChips = el('div', { className: 'nss-user-badges' });
  for (const id of data.identities || []) {
    const cls = id.provider === 'google' ? 'nss-badge-google' : 'nss-badge-line';
    const sub = id.email || id.displayName || id.providerSub;
    idChips.append(
      el('span', { className: `nss-badge ${cls}`, textContent: `${id.provider.toUpperCase()}: ${sub}` })
    );
  }
  body.append(idChips);

  if (Array.isArray(data.summary) && data.summary.length > 0) {
    const chips = el('div', { className: 'nss-summary-chips' });
    for (const s of data.summary) {
      chips.append(
        el('span', { className: 'nss-summary-chip', textContent: `${s.eventType}: ${s.count}` })
      );
    }
    body.append(chips);
  }

  body.append(el('h3', { className: 'nss-section-title', textContent: tr('activityTitle') }));

  if (!data.events || data.events.length === 0) {
    body.append(el('div', { className: 'nss-empty', textContent: tr('noEvents') }));
    return;
  }

  const timeline = el('div', { className: 'nss-timeline' });
  for (const ev of data.events) {
    const parts = [ev.eventType];
    if (ev.songTitle) parts.push(ev.songTitle);
    if (ev.actionTarget) parts.push(ev.actionTarget);
    if (ev.lang) parts.push(`[${ev.lang}]`);
    timeline.append(
      el('div', { className: 'nss-event-item' }, [
        el('div', { className: 'nss-event-left', textContent: parts.join(' · ') }),
        el('div', { className: 'nss-event-time', textContent: formatDate(ev.createdAt) }),
      ])
    );
  }
  body.append(timeline);

  if (data.hasMore) {
    body.append(
      el('div', { className: 'nss-pager' }, [
        el('button', {
          type: 'button',
          className: 'nss-btn nss-btn-primary',
          textContent: tr('loadMore'),
          onClick: async () => {
            a.detailPage += 1;
            await fetchAdminUserDetail(u.id, true);
            renderAdminDialog();
          },
        }),
      ])
    );
  }
}

async function reloadAdminList() {
  try {
    await fetchAdminUsers(false);
    renderAdminDialog();
  } catch {
    showToast(tr('loadError'), true);
  }
}

async function openAdminUserDetail(userId) {
  const a = state.admin;
  a.selectedUserId = userId;
  a.detailPage = 1;
  a.detailData = null;
  renderAdminDialog();
  try {
    await fetchAdminUserDetail(userId, false);
    renderAdminDialog();
  } catch {
    showToast(tr('loadError'), true);
  }
}

async function loadAdminDashboard() {
  try {
    await Promise.all([fetchAdminOverview(), fetchAdminUsers(false)]);
    renderAdminDialog();
  } catch {
    showToast(tr('loadError'), true);
  }
}

async function openAdminDialog() {
  if (!state.user?.isAdmin) return;
  state.admin.selectedUserId = null;
  state.admin.page = 1;
  renderAdminDialog();
  if (!state.adminDialog.open) state.adminDialog.showModal();
  await loadAdminDashboard();
}

// === 自動使用情形追蹤 ===

const CLICK_EVENT_MAP = {
  loadExample: 'load_example',
  emptyLoadExample: 'load_example',
  exportWord: 'export_word',
  exportPdf: 'export_pdf',
  render: 'export_mp3',
  midi: 'export_midi',
  sunoExport: 'export_suno',
  saveJson: 'export_json',
  singUst: 'export_openutau',
  preview: 'play_preview',
  singGo: 'play_singing',
  langToggle: 'change_lang',
  showTutorial: 'open_tutorial',
  recognize: 'ai_recognize',
  addBar: 'edit_score',
  suggestChords: 'edit_score',
};

function classifyFileEvent(file) {
  const name = (file?.name || '').toLowerCase();
  const type = (file?.type || '').toLowerCase();
  if (name.endsWith('.pdf') || type === 'application/pdf') return 'import_pdf';
  if (name.endsWith('.json') || type === 'application/json') return 'import_json';
  if (name.endsWith('.txt') || type === 'text/plain') return 'import_lyrics';
  if (type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac)$/.test(name)) return 'import_audio';
  if (type.startsWith('image/') || /\.(png|jpe?g|webp)$/.test(name)) return 'import_image';
  return 'import_file';
}

let trackingInstalled = false;
function installUsageTracking() {
  if (trackingInstalled) return;
  trackingInstalled = true;

  trackEvent('app_open', { actionTarget: location.pathname });

  document.addEventListener('click', e => {
    const btn = e.target?.closest?.('button[id]');
    if (!btn) return;
    const eventType = CLICK_EVENT_MAP[btn.id];
    if (eventType) {
      trackEvent(eventType, { actionTarget: `#${btn.id}` });
    }
  });

  document.addEventListener('change', e => {
    const target = e.target;
    if (!target || target.tagName !== 'INPUT' || target.type !== 'file') return;
    const file = target.files?.[0];
    if (!file) return;
    if (target.id === 'unifiedFile') {
      trackEvent(classifyFileEvent(file), { actionTarget: '#unifiedFile' });
    } else if (target.id === 'audioFile') {
      trackEvent('import_audio', { actionTarget: '#audioFile' });
    } else if (target.id === 'imageFile') {
      trackEvent(classifyFileEvent(file), { actionTarget: '#imageFile' });
    } else if (target.id === 'jsonFile') {
      trackEvent('import_json', { actionTarget: '#jsonFile' });
    } else if (target.id === 'lyricFile') {
      trackEvent('import_lyrics', { actionTarget: '#lyricFile' });
    }
  });

  let editTimer = null;
  document.addEventListener('input', e => {
    const target = e.target;
    if (!target || target.id !== 'lyrics') return;
    clearTimeout(editTimer);
    editTimer = setTimeout(() => {
      trackEvent('edit_score', { actionTarget: '#lyrics' });
    }, 1500);
  });

  window.nssTrackEvent = trackEvent;
}

function observeLangChanges() {
  const rerender = () => {
    renderHeaderButtons();
    if (state.accountDialog?.open) renderAccountDialog();
    if (state.adminDialog?.open) renderAdminDialog();
  };
  if (typeof MutationObserver !== 'undefined' && document.documentElement) {
    const mo = new MutationObserver(rerender);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }
}

async function initAuthAdmin() {
  state.apiEnabled = isApiEnabled();
  handleAuthQueryNotices();
  renderHeaderButtons();
  observeLangChanges();

  if (!state.apiEnabled) return;

  try {
    const [cfgRes, meRes] = await Promise.all([
      fetch('/api/auth/config', { credentials: 'same-origin' }).catch(() => null),
      fetch('/api/auth/me', { credentials: 'same-origin' }).catch(() => null),
    ]);

    if (cfgRes && cfgRes.ok) {
      const cfg = await cfgRes.json();
      state.config = {
        googleLogin: Boolean(cfg.googleLogin),
        lineLogin: Boolean(cfg.lineLogin),
      };
    }

    if (meRes) {
      const me = await meRes.json().catch(() => null);
      if (meRes.status === 403 && me?.revoked) {
        state.user = null;
        showToast(tr('errorRevoked'), true);
      } else if (meRes.ok && me?.authenticated && me.user) {
        state.user = me.user;
      } else {
        state.user = null;
      }
    }
  } catch {
    // 非阻塞：API 不可用時簡譜工作室照常運作
  }

  renderHeaderButtons();
  if (state.accountDialog?.open) renderAccountDialog();
  if (state.user) installUsageTracking();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAuthAdmin, { once: true });
  } else {
    initAuthAdmin();
  }
}
