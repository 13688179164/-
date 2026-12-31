import cloudbase from '../../vendor/cloudbase-v3.esm.js';
import { resolveEnv } from '../core/env.js?v=20261129v2';

const ENV = resolveEnv();
const BUILD = 'v22.14';
window.__GW_BUILD__ = BUILD;
const app = cloudbase.init({ env: ENV });
const auth = app.auth();

function injectGate() {
  const style = document.createElement('style');
  style.textContent = `
    #gw-auth-gate{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;
      background:radial-gradient(900px 600px at 50% 20%,#12183a 0%,#05070f 60%,#020308 100%);
      font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;color:#eef0ff;}
    #gw-auth-gate .gw-card{width:min(400px,86vw);padding:30px 30px 24px;border-radius:18px;
      background:rgba(16,19,38,.88);border:1px solid rgba(120,130,220,.28);
      box-shadow:0 30px 80px rgba(0,0,0,.55);backdrop-filter:blur(14px);}
    #gw-auth-gate h1{margin:0 0 4px;font-size:22px;letter-spacing:.5px;}
    #gw-auth-gate p{margin:0 0 18px;color:#9aa0c8;font-size:12px;line-height:1.6;}
    #gw-auth-gate label{display:block;font-size:12px;color:#aab0d8;margin:12px 0 0;}
    #gw-auth-gate input{width:100%;margin-top:6px;padding:11px 12px;border-radius:10px;
      border:1px solid rgba(120,130,220,.3);background:rgba(8,10,24,.8);color:#fff;font-size:14px;outline:none;}
    #gw-auth-gate input:focus{border-color:#6b6bff;}
    #gw-auth-gate button{width:100%;margin-top:18px;padding:11px;border:0;border-radius:10px;
      background:linear-gradient(135deg,#5b5bff,#8b5cf6);color:#fff;font-size:15px;cursor:pointer;}
    #gw-auth-gate button:disabled{opacity:.55;cursor:not-allowed;}
    #gw-auth-gate .gw-msg{min-height:18px;margin:10px 0 0;font-size:12px;color:#ff8f8f;}
    #gw-auth-gate .gw-brand{font-size:11px;letter-spacing:2px;color:#7d84ff;margin-bottom:14px;}
    /* 账号入口：嵌入工作台顶栏，不再悬浮遮挡按钮 */
    .gw-user-chip{position:relative;display:inline-flex;align-items:center;z-index:60;}
    .gw-user-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 12px;
      border-radius:100px;border:1px solid rgba(120,130,220,.28);background:rgba(10,12,24,.72);color:#dfe2ff;
      font:11px/1 -apple-system,"Microsoft YaHei","PingFang SC",sans-serif;cursor:pointer;backdrop-filter:blur(8px);white-space:nowrap;}
    .gw-user-btn i{width:22px;height:22px;border-radius:50%;background:linear-gradient(135deg,#5b5bff,#8b5cf6);
      display:grid;place-items:center;font-style:normal;font-size:11px;color:#fff;}
    .gw-user-menu{position:absolute;top:calc(100% + 6px);right:0;min-width:160px;padding:10px 12px;border-radius:10px;
      background:rgba(12,15,30,.97);border:1px solid rgba(120,130,220,.3);box-shadow:0 12px 30px rgba(0,0,0,.5);
      color:#e8eaff;z-index:70;display:flex;flex-direction:column;gap:5px;}
    .gw-user-menu[hidden]{display:none;}
    .gw-user-menu b{font-size:12px;font-weight:500;}
    .gw-user-menu em{font-style:normal;font-size:10px;color:#9aa0c8;}
    .gw-user-out{margin-top:4px;border:0;border-radius:8px;padding:7px 10px;background:rgba(255,255,255,.1);
      color:#fff;font-size:11px;cursor:pointer;}
    @media (max-width:700px){
      .gw-user-btn{width:34px;padding:0;}
      .gw-user-btn span{display:none;}
      .gw-user-btn i{width:26px;height:26px;}
      /* 手机端隐藏旧的左下角云同步浮窗，避免遮挡导出区域 */
      #__csStatus{display:none !important;}
    }
  `;
  document.head.appendChild(style);
  const gate = document.createElement('div');
  gate.id = 'gw-auth-gate';
  gate.innerHTML = `
    <div class="gw-card">
      <div class="gw-brand">GOODWORK FINANCE OS · ${BUILD}</div>
      <h1>账号登录</h1>
      <p>请使用管理员开通的用户名和密码进入工作台。</p>
      <label>用户名<input id="gw-user" autocomplete="username" placeholder="请输入用户名"></label>
      <label>密码<input id="gw-pass" type="password" autocomplete="current-password" placeholder="请输入密码"></label>
      <button id="gw-login">进入工作台</button>
      <p class="gw-msg" id="gw-msg"></p>
    </div>`;
  document.body.appendChild(gate);
  return gate;
}

async function boot() {
  const MAIN_URL = '../main.js?v=20261231v1';
  const REIMBURSE_URL = '../ui/reimburse.js?v=20261231v1';
  const AUTH_CLOUD_URL = '../core/authCloudSync.js?v=20261231v1';

  async function clearCacheAndReload() {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch (err) { console.warn('[boot] 注销 Service Worker 失败', err); }
    try {
      if (window.caches) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch (err) { console.warn('[boot] 清理缓存失败', err); }
    location.reload();
  }

  function showBootError(detail) {
    if (document.getElementById('gw-boot-error')) return;
    const box = document.createElement('div');
    box.id = 'gw-boot-error';
    box.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:24px;background:radial-gradient(900px 600px at 50% 20%,#12183a 0%,#05070f 60%,#020308 100%);font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#eef0ff;';
    box.innerHTML = `<div style="width:min(380px,90vw);padding:24px;border:1px solid rgba(120,130,220,.3);border-radius:16px;background:rgba(12,15,30,.97);box-shadow:0 30px 80px rgba(0,0,0,.55);">
      <h2 style="margin:0 0 8px;font-size:18px;">工作台加载失败</h2>
      <p id="gw-boot-detail" style="margin:0 0 16px;font-size:12px;line-height:1.7;color:#9aa0c8;"></p>
      <button id="gw-boot-clear" style="width:100%;padding:11px;border:0;border-radius:10px;background:linear-gradient(135deg,#5b5bff,#8b5cf6);color:#fff;font-size:14px;cursor:pointer;">清除缓存并重试</button>
      <p style="margin:10px 0 0;font-size:10px;line-height:1.7;color:#7d84ff;">如仍失败，请把 iOS 升级到最新版本，或改用 Safari 打开本页。</p>
    </div>`;
    box.querySelector('#gw-boot-detail').textContent = detail || '浏览器未能加载工作台程序。';
    box.querySelector('#gw-boot-clear').onclick = clearCacheAndReload;
    document.body.appendChild(box);
  }

  async function openPureBoard(reason) {
    // iOS 旧版 Safari / 微信内置浏览器可能不支持 import map，导致 three.js 主程序无法加载。
    // 这里直接进入纯 DOM 报销工作台，保证业务功能可用。
    window.__GW_FALLBACK__ = true;
    try {
      const loading = document.getElementById('loading');
      if (loading) loading.style.display = 'none';
      const canvas = document.getElementById('scene');
      if (canvas) canvas.style.display = 'none';
      document.body.classList.add('is-reimburse');
      if (!window.__cloudSync) {
        const { AuthCloudSync } = await import(AUTH_CLOUD_URL);
        window.__cloudSync = new AuthCloudSync({
          applyState: (state) => {
            window.__goodworkAppState = {
              tasks: state?.tasks || [],
              processedEvents: state?.processedEvents || [],
            };
            try { window.__goodworkApp?.reimburse?.applyCloudState?.(state, { silent: true }); } catch { /* noop */ }
          },
          onStatus: () => {},
          onToast: () => {},
        });
        window.__cloudSyncApp = window.__cloudSync;
      }
      const { ReimburseBoard } = await import(REIMBURSE_URL);
      const board = new ReimburseBoard({
        onClose: () => {},
        onToast: (title, desc, type) => console.log('[fallback]', title, desc, type),
      });
      window.__goodworkApp = window.__goodworkApp || {};
      window.__goodworkApp.reimburse = board;
      board.open();
      setTimeout(() => {
        try { board.toast('已进入报销工作台', '当前设备未加载 3D 场景，报销功能正常使用。', 'ok'); } catch { /* noop */ }
      }, 900);
      console.log('[boot] 已切换到纯报销工作台', reason);
      return true;
    } catch (err) {
      console.error('[boot] 纯报销工作台启动失败', err);
      showBootError(`3D 主程序与备用工作台均未能加载：${err?.message || err}`);
      return false;
    }
  }

  const gate = injectGate();
  const msg = gate.querySelector('#gw-msg');
  const btn = gate.querySelector('#gw-login');
  const pass = gate.querySelector('#gw-pass');

  let entered = false;
  const enter = async () => {
    if (entered) return;
    entered = true;
    gate.remove();
    window.__GW_BUILD__ = BUILD;
    const forceFallback = new URLSearchParams(location.search).get('fallback') === '1';
    if (forceFallback) {
      const ok = await openPureBoard('通过 ?fallback=1 手动进入纯报销模式');
      if (!ok) return;
    } else {
      try {
        await import(MAIN_URL);
      } catch (err) {
        console.error('[boot] 3D 主程序加载失败，尝试纯报销模式', err);
        const ok = await openPureBoard(`3D 主程序加载失败：${err?.message || err}`);
        if (!ok) return;
      }
    }
    const who = window.__AUTH_USER__ || {};
    document.querySelectorAll('.gw-user-chip').forEach((el) => el.remove());
    const chip = document.createElement('div');
    chip.className = 'gw-user-chip';
    chip.innerHTML = `
      <button type="button" class="gw-user-btn" aria-haspopup="true" aria-label="账号信息">
        <i>${(who.name || '?').slice(0, 1)}</i><span>${who.name || ''} · ${who.role === 'admin' ? '管理员' : '成员'}</span>
      </button>
      <div class="gw-user-menu" hidden>
        <b>${who.name || ''}</b>
        <em>${who.role === 'admin' ? '管理员' : '成员'} · ${BUILD}</em>
        <button type="button" class="gw-user-out">退出登录</button>
      </div>`;
    const chipBtn = chip.querySelector('.gw-user-btn');
    const menu = chip.querySelector('.gw-user-menu');
    chipBtn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
    chip.querySelector('.gw-user-out').onclick = async () => { try { await auth.signOut(); } catch (_) {} location.reload(); };
    document.addEventListener('click', () => { menu.hidden = true; });
    // 账号入口挂到工作台顶栏，随布局排布，不再悬浮遮挡“新增报销”
    const mountChip = () => {
      const actions = document.querySelector('.rb-top-actions');
      if (actions) {
        actions.querySelectorAll('.gw-user-chip').forEach((el) => el.remove());
        actions.appendChild(chip);
        return;
      }
      setTimeout(mountChip, 400);
    };
    mountChip();
  };

  const profile = async () => {
    const res = await app.callFunction({ name: 'api', data: { action: 'profile' } });
    const out = res && res.result;
    if (!out || !out.ok) throw new Error(out?.message || '账号未开通');
    window.__AUTH_USER__ = out.user;
    return out.user;
  };

  const doLogin = async () => {
    const username = gate.querySelector('#gw-user').value.trim();
    const password = pass.value;
    if (!username || !password) { msg.textContent = '请输入用户名和密码'; return; }
    btn.disabled = true;
    btn.textContent = '登录中…';
    msg.textContent = '';
    try {
      await auth.signInWithUsernameAndPassword(username, password);
      await profile();
      await enter();
    } catch (e) {
      try { await auth.signOut(); } catch (_) {}
      msg.textContent = e.message || '登录失败，请检查用户名和密码';
      btn.disabled = false;
      btn.textContent = '进入工作台';
    }
  };

  btn.addEventListener('click', doLogin);
  pass.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });

  try {
    const state = await auth.getLoginState();
    if (!state) { btn.disabled = false; btn.textContent = '进入工作台'; return; }
    await profile();
    await enter();
  } catch (e) {
    try { await auth.signOut(); } catch (_) {}
    btn.disabled = false;
    btn.textContent = '进入工作台';
    msg.textContent = e.message || '';
  }
}

boot();
