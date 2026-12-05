/**
 * 员工直达入口：非管理员登录后不加载 3D 场景，直接打开二级报销工作台。
 * 管理员仍走 main.js 的三维场景入口。
 */
import { AuthCloudSync } from './core/authCloudSync.js?v=20261205v1';
import { ReimburseBoard } from './ui/reimburse.js?v=20261205v1';

window.__STAFF_DIRECT__ = true;

const loading = document.getElementById('loading');
if (loading) loading.style.display = 'none';

function toast(title, desc = '', type = '') {
  let wrap = document.getElementById('toastWrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'toastWrap';
    wrap.className = 'toast-wrap';
    wrap.setAttribute('aria-live', 'polite');
    document.body.appendChild(wrap);
  }
  const el = document.createElement('div');
  el.className = `toast ${type === 'ok' ? 'is-ok' : ''}`;
  el.innerHTML = '<span class="toast-icon"></span><div class="toast-copy"><strong></strong><span></span></div>';
  el.querySelector('strong').textContent = String(title || '');
  el.querySelector('.toast-copy span').textContent = String(desc || '');
  wrap.appendChild(el);
  while (wrap.children.length > 3) wrap.firstChild.remove();
  requestAnimationFrame(() => el.classList.add('is-on'));
  setTimeout(() => {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 500);
  }, 4200);
}

const sync = new AuthCloudSync({
  getState: () => ({ tasks: [], processedEvents: [] }),
  applyState: () => {},
  getAttachmentBlob: async () => null,
  onStatus: () => {},
  onToast: () => {},
});
window.__cloudSync = sync;
window.__cloudSyncApp = sync;

const board = new ReimburseBoard({ onClose: () => {}, onToast: toast });
window.__goodworkApp = { reimburse: board };
window.__staffBoard = board;
board.open();
