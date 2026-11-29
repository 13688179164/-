/**
 * GOODWORK PWA 外壳
 * 职责：注册 Service Worker、安装到桌面入口、新版本提示、离线横幅。
 * 不涉及任何报销业务逻辑。
 */

const STORE = {
  installDismissed: 'goodwork.pwa.installDismissed.v1',
};

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// Capacitor 打包的安卓 App 内不注册 SW，也不显示“安装到桌面/新版本”提示
const isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone === true;

let deferredPrompt = null;
let waitingWorker = null;
let reloading = false;
let offlineBar = null;
let updateBar = null;
let installPill = null;
let iosSheet = null;

if (isStandalone()) document.documentElement.classList.add('gw-standalone');

/* ------------------------------------------------------------------ */
/* 样式                                                                */
/* ------------------------------------------------------------------ */

function injectStyle() {
  if (document.getElementById('gw-pwa-style')) return;
  const style = document.createElement('style');
  style.id = 'gw-pwa-style';
  style.textContent = `
    .gw-pwa-bar{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));
      transform:translateX(-50%);z-index:99990;display:flex;align-items:center;gap:10px;
      max-width:min(92vw,520px);padding:10px 14px;border-radius:12px;

      background:rgba(12,15,30,.94);border:1px solid rgba(216,180,119,.35);
      box-shadow:0 12px 36px rgba(0,0,0,.55);backdrop-filter:blur(10px);
      color:#efe7d8;font:12px/1.5 "Microsoft YaHei","PingFang SC",system-ui,sans-serif;}
    .gw-pwa-bar[hidden]{display:none;}
    .gw-pwa-bar .gw-pwa-dot{width:7px;height:7px;border-radius:50%;background:#d8b477;flex:none;}
    .gw-pwa-bar .gw-pwa-text{flex:1;min-width:0;}
    .gw-pwa-bar button{flex:none;border:0;border-radius:8px;padding:6px 12px;cursor:pointer;
      font:11px/1.2 inherit;color:#0b0c14;background:linear-gradient(135deg,#e9d5ab,#d8b477);}
    .gw-pwa-bar button.gw-pwa-ghost{background:rgba(255,255,255,.1);color:#e8e2d6;}
    .gw-pwa-close{flex:none;width:22px;height:22px;display:grid;place-items:center;
      border-radius:50%;border:0;background:transparent;color:#9c9a92;cursor:pointer;font-size:14px;}

    .gw-install-pill{position:fixed;right:14px;bottom:calc(16px + env(safe-area-inset-bottom));
      z-index:100000;display:flex;align-items:center;gap:8px;padding:8px 12px 8px 10px;border-radius:100px;
      background:rgba(12,15,30,.92);border:1px solid rgba(216,180,119,.4);color:#e9d5ab;
      box-shadow:0 10px 28px rgba(0,0,0,.5);backdrop-filter:blur(10px);cursor:pointer;
      font:11px/1 "Microsoft YaHei","PingFang SC",system-ui,sans-serif;}
    .gw-install-pill[hidden]{display:none;}
    .gw-install-pill svg{width:16px;height:16px;flex:none;}
    .gw-install-pill .gw-install-x{display:grid;place-items:center;width:18px;height:18px;margin-left:2px;
      border-radius:50%;background:rgba(255,255,255,.08);color:#9c9a92;font-size:12px;}
    @media (max-width:700px){
      .gw-install-pill{right:10px;bottom:calc(80px + env(safe-area-inset-bottom));padding:7px 10px;font-size:11px;}
      .gw-install-pill .gw-install-x{width:16px;height:16px;}
    }

    .gw-ios-mask{position:fixed;inset:0;z-index:100001;display:grid;place-items:end center;
      background:rgba(2,3,8,.66);backdrop-filter:blur(3px);padding:0 12px calc(20px + env(safe-area-inset-bottom));}
    .gw-ios-mask[hidden]{display:none;}
    .gw-ios-card{width:min(94vw,420px);border-radius:16px;padding:20px 20px 16px;
      background:#0d1020;border:1px solid rgba(216,180,119,.3);color:#efe7d8;
      font:13px/1.7 "Microsoft YaHei","PingFang SC",system-ui,sans-serif;}
    .gw-ios-card h3{margin:0 0 8px;font-size:15px;color:#e9d5ab;}
    .gw-ios-card ol{margin:0 0 14px;padding-left:20px;}
    .gw-ios-card li{margin:4px 0;}
    .gw-ios-card button{width:100%;border:0;border-radius:10px;padding:10px;cursor:pointer;
      background:linear-gradient(135deg,#5b5bff,#8b5cf6);color:#fff;font:13px/1 inherit;}
  `;
  document.head.appendChild(style);
}

/* ------------------------------------------------------------------ */
/* 通用条                                                              */
/* ------------------------------------------------------------------ */

function createBar(id, withButton) {
  const bar = document.createElement('div');
  bar.id = id;
  bar.className = 'gw-pwa-bar';
  bar.hidden = true;
  bar.innerHTML = `
    <span class="gw-pwa-dot"></span>
    <span class="gw-pwa-text"></span>
    ${withButton ? '<button type="button" class="gw-pwa-action"></button><button type="button" class="gw-pwa-ghost" hidden>关闭</button>' : ''}
  `;
  document.body.appendChild(bar);
  return bar;
}

/* ------------------------------------------------------------------ */
/* 离线横幅（只读缓存模式）                                             */
/* ------------------------------------------------------------------ */

function setupOfflineBar() {
  offlineBar = createBar('gw-offline-bar', false);
  offlineBar.querySelector('.gw-pwa-text').textContent =
    '离线模式 · 正在展示本地缓存数据，恢复网络后可继续操作';

  const sync = () => {
    offlineBar.hidden = navigator.onLine;
  };
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();
}

/* ------------------------------------------------------------------ */
/* 安装到桌面                                                           */
/* ------------------------------------------------------------------ */

function setupInstallEntry() {
  installPill = document.createElement('button');
  installPill.type = 'button';
  installPill.className = 'gw-install-pill';
  installPill.hidden = true;
  installPill.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 4v10m0 0l-3.4-3.4M12 14l3.4-3.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M5 16.5v2A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
    </svg>
    <span class="gw-install-label">安装到桌面</span>
    <span class="gw-install-x" aria-label="不再提示">×</span>
  `;
  document.body.appendChild(installPill);

  const dismiss = () => {
    installPill.hidden = true;
    try { localStorage.setItem(STORE.installDismissed, '1'); } catch (_) { /* ignore */ }
  };

  installPill.querySelector('.gw-install-x').addEventListener('click', (e) => {
    e.stopPropagation();
    dismiss();
  });

  installPill.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try {
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') dismiss();
      } catch (_) { /* ignore */ }
      deferredPrompt = null;
      return;
    }
    // 微信 / QQ / 小米 / 华为 / iOS 等没有 beforeinstallprompt 的浏览器
    openInstallSheet();
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    showInstallPill();
  });

  window.addEventListener('appinstalled', () => {
    installPill.hidden = true;
    deferredPrompt = null;
    showToast('已安装到桌面，可从主屏直接打开');
  });

  // 手机端不依赖 beforeinstallprompt（很多内置浏览器根本不触发），
  // 进入后固定展示入口，点开给出对应浏览器的安装步骤。
  if (isMobile() && !isStandalone()) {
    setTimeout(() => showInstallPill(), 1500);
  }
}

function isMobile() {
  return isIOS || /Android|Mobile|HarmonyOS/i.test(navigator.userAgent);
}

function showInstallPill(force) {
  if (!installPill || isStandalone()) return;
  let dismissed = false;
  try { dismissed = localStorage.getItem(STORE.installDismissed) === '1'; } catch (_) { /* ignore */ }
  if (dismissed && !force) return;
  installPill.hidden = false;
}

function installSteps() {
  const ua = navigator.userAgent;
  if (/MicroMessenger/i.test(ua)) {
    return {
      title: '请在浏览器中安装',
      steps: ['点右上角「…」', '选择「在浏览器打开」', '在浏览器里再点「安装到桌面」'],
    };
  }
  if (/QQ\/|QQBrowser|MQQBrowser/i.test(ua)) {
    return {
      title: '请在浏览器中安装',
      steps: ['点右上角「…」', '选择「在浏览器打开」', '在浏览器里再点「安装到桌面」'],
    };
  }
  if (isIOS) {
    if (/CriOS|EdgiOS|FxiOS|OPiOS/i.test(ua)) {
      return {
        title: '请用 Safari 打开',
        steps: ['复制网址，在 Safari 中打开', '点底部「分享」按钮', '选择「添加到主屏幕」'],
      };
    }
    return {
      title: '添加到主屏幕',
      steps: ['在 Safari 底部点「分享」按钮', '向上滑动，选择「添加到主屏幕」', '点右上角「添加」'],
    };
  }
  if (/Android/i.test(ua)) {
    if (/VivoBrowser|OppoBrowser|HeyTapBrowser|MiuiBrowser|XiaoMi|HuaweiBrowser|HONORBrowser|Quark|UCBrowser/i.test(ua)) {
      return {
        title: '请用 Chrome 安装',
        steps: ['复制网址，在 Chrome 中打开', '登录后点右上角「⋮」', '选择「安装应用」（不要选“添加到主屏幕”）'],
      };
    }
    return {
      title: '安装到桌面',
      steps: ['点浏览器右上角「⋮」或「≡」', '选择「安装应用」或「添加到主屏幕」', '按提示确认即可'],
    };
  }
  return {
    title: '安装到桌面',
    steps: ['点地址栏右侧的安装图标', '或打开浏览器菜单，选择「安装 GOODWORK」'],
  };
}

function openInstallSheet() {
  if (iosSheet) {
    iosSheet.hidden = false;
    return;
  }
  const { title, steps } = installSteps();
  iosSheet = document.createElement('div');
  iosSheet.className = 'gw-ios-mask';
  iosSheet.innerHTML = `
    <div class="gw-ios-card">
      <h3>${title}</h3>
      <ol>${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
      <button type="button" class="gw-ios-ok">我知道了</button>
    </div>
  `;
  document.body.appendChild(iosSheet);
  const close = () => {
    iosSheet.hidden = true;
  };
  iosSheet.querySelector('.gw-ios-ok').addEventListener('click', close);
  iosSheet.addEventListener('click', (e) => { if (e.target === iosSheet) close(); });
}

/* ------------------------------------------------------------------ */
/* 轻提示                                                              */
/* ------------------------------------------------------------------ */

function showToast(text) {
  const toast = createBar('gw-pwa-toast', false);
  toast.querySelector('.gw-pwa-text').textContent = text;
  toast.hidden = false;
  setTimeout(() => { toast.hidden = true; setTimeout(() => toast.remove(), 300); }, 3200);
}

/* ------------------------------------------------------------------ */
/* 新版本提示                                                           */
/* ------------------------------------------------------------------ */

function setupUpdateBar() {
  updateBar = createBar('gw-update-bar', true);
  updateBar.querySelector('.gw-pwa-text').textContent = '发现新版本，刷新即可使用';
  const action = updateBar.querySelector('.gw-pwa-action');
  action.textContent = '立即刷新';
  updateBar.querySelector('.gw-pwa-ghost').hidden = false;
  updateBar.querySelector('.gw-pwa-ghost').textContent = '稍后';

  const hide = () => { updateBar.hidden = true; };
  updateBar.querySelector('.gw-pwa-ghost').addEventListener('click', hide);
  action.addEventListener('click', () => {
    if (waitingWorker) waitingWorker.postMessage('SKIP_WAITING');
    else location.reload();
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
  }
}

function watchRegistration(reg) {
  if (reg.waiting && navigator.serviceWorker.controller) {
    waitingWorker = reg.waiting;
    updateBar.hidden = false;
  }

  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        waitingWorker = worker;
        updateBar.hidden = false;
      }
    });
  });

  // 回到前台时检查一次更新
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reg.update().catch(() => {});
  });
}

/* ------------------------------------------------------------------ */
/* 启动                                                                */
/* ------------------------------------------------------------------ */

injectStyle();
setupOfflineBar();

if (!isNativeApp) {
  setupInstallEntry();
  setupUpdateBar();
}

if (!isNativeApp && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then(watchRegistration)
      .catch((err) => console.warn('[PWA] Service Worker 注册失败', err));
  });
}
