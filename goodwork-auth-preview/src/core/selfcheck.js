/**
 * 系统自检：登录、云函数、数据、附件、云存储、本地能力与设备环境
 * 结果保存在本机 localStorage，按天保留最近 30 份日志。
 */
const LOGS_KEY = 'goodwork.selfcheck.logs.v1';
const MAX_LOGS = 30;

export function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function nowTime(d = new Date()) {
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}

async function step(id, name, fn, warnOnly = false) {
  const t0 = performance.now();
  try {
    const detail = await fn();
    return { id, name, status: 'ok', detail: detail || '正常', ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return {
      id, name,
      status: warnOnly ? 'warn' : 'fail',
      detail: e?.message || String(e),
      ms: Math.round(performance.now() - t0),
    };
  }
}

function probeLocalStorage() {
  const k = 'goodwork.selfcheck.probe';
  localStorage.setItem(k, '1');
  const ok = localStorage.getItem(k) === '1';
  localStorage.removeItem(k);
  if (!ok) throw new Error('本地存储读写异常');
  let used = 0;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      used += (key || '').length + String(localStorage.getItem(key) || '').length;
    }
  } catch {}
  const kb = Math.round((used * 2) / 1024);
  if (kb > 4500) throw new Error(`本地存储接近上限（约 ${kb} KB），建议导出后清理`);
  return `可读写 · 已用约 ${kb} KB`;
}

function probeIndexedDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('goodwork-selfcheck', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onerror = () => reject(new Error('IndexedDB 无法打开'));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put('ok', 'probe');
        tx.oncomplete = () => {
          const tx2 = db.transaction('kv', 'readonly');
          const get = tx2.objectStore('kv').get('probe');
          get.onsuccess = () => {
            const ok = get.result === 'ok';
            db.close();
            ok ? resolve('可读写') : reject(new Error('IndexedDB 读取不一致'));
          };
          get.onerror = () => { db.close(); reject(new Error('IndexedDB 读取失败')); };
        };
        tx.onerror = () => { db.close(); reject(new Error('IndexedDB 写入失败')); };
      } catch (e) {
        db.close();
        reject(new Error('IndexedDB 不可用'));
      }
    };
  });
}

function probeEnv() {
  const issues = [];
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!gl) issues.push('浏览器不支持 WebGL，将使用纯数据模式');
  if (new Date().getTimezoneOffset() !== -480) issues.push('设备时区不是 UTC+8，日期可能错位');
  const w = window.innerWidth || 0;
  if (w < 360) issues.push(`屏幕宽度较小（${w}px），部分按钮可能拥挤`);
  if (issues.length) return { status: 'warn', detail: issues.join('；') };
  return { status: 'ok', detail: `WebGL 正常 · 时区 UTC+8 · 屏幕 ${w}px` };
}

export async function runChecks({ cloud, tasks, user }) {
  const list = [];
  const u = user || window.__AUTH_USER__ || {};

  list.push(await step('session', '登录与会话', async () => {
    if (!u || !u.name) throw new Error('未获取到登录用户，请重新登录');
    if (!['admin', 'member'].includes(u.role)) throw new Error('账号角色异常');
    return `${u.name} · ${u.role === 'admin' ? '管理员' : '成员'}`;
  }));

  list.push(await step('cloud', '云函数连通', async () => {
    if (!cloud || !cloud.isConnected || !cloud.isConnected()) throw new Error('云同步未连接');
    const t0 = performance.now();
    await cloud.api('profile');
    return `响应 ${Math.round(performance.now() - t0)} ms`;
  }));

  list.push(await step('data', '数据加载', async () => {
    if (!cloud || !cloud.api) throw new Error('数据层未初始化');
    const t0 = performance.now();
    const out = await cloud.api('list', {});
    const n = (out.tasks || []).length;
    return `${n} 条记录 · ${Math.round(performance.now() - t0)} ms`;
  }));

  list.push(await step('valid', '数据合法性', async () => {
    const bad = [];
    const ids = new Set();
    const allowed = ['pending', 'reimbursed', 'supplemented'];
    for (const t of tasks || []) {
      if (!allowed.includes(t.status)) bad.push(`${t.id} 状态异常`);
      if (!(Number(t.amount) > 0)) bad.push(`${t.id} 金额异常`);
      const ts = Date.parse(t.appliedAt);
      if (!Number.isFinite(ts)) bad.push(`${t.id} 时间无效`);
      else if (ts > Date.now() + 86400000) bad.push(`${t.id} 时间超前`);
      if (ids.has(t.id)) bad.push(`${t.id} 记录重复`);
      ids.add(t.id);
    }
    if (bad.length) throw new Error(`${bad.slice(0, 3).join('；')}${bad.length > 3 ? ` 等 ${bad.length} 项` : ''}`);
    return `${ids.size} 条记录通过校验`;
  }));

  list.push(await step('attach', '附件登记', async () => {
    const atts = (tasks || []).flatMap((t) => t.attachments || []);
    const missing = atts.filter((a) => !a.cloudFileId);
    if (missing.length) throw new Error(`${missing.length} 个附件缺少云端文件，可让提交人重新添加`);
    return `${atts.length} 个附件均有云端标识`;
  }));

  list.push(await step('storage', '云存储写入', async () => {
    if (!cloud || !cloud.testStorage) throw new Error('当前数据层不支持存储自检');
    return cloud.testStorage();
  }));

  list.push(await step('local', '本地存储', async () => probeLocalStorage()));

  list.push(await step('idb', '浏览器数据库', async () => probeIndexedDB()));

  list.push(await step('env', '设备能力', async () => {
    const r = probeEnv();
    if (r.status === 'warn') {
      const err = new Error(r.detail);
      err.warnOnly = true;
      throw err;
    }
    return r.detail;
  }, true));

  list.push(await step('sync', '同步状态', async () => {
    const st = (cloud && cloud.getStatus && cloud.getStatus()) || {};
    if (st.error) throw new Error(st.error);
    const last = st.lastSyncAt ? new Date(st.lastSyncAt).toLocaleTimeString('zh-CN', { hour12: false }) : '尚未同步';
    return `已连接 · 最近同步 ${last}`;
  }, true));

  const fail = list.some((c) => c.status === 'fail');
  const warn = list.filter((c) => c.status === 'warn').length;
  return {
    date: todayKey(),
    time: nowTime(),
    at: new Date().toISOString(),
    overall: fail ? 'fail' : (warn ? 'warn' : 'ok'),
    checks: list,
    version: window.__GW_BUILD__ || '',
    user: u.name || '',
    role: u.role || '',
    ms: list.reduce((s, c) => s + (c.ms || 0), 0),
  };
}

export function loadLogs() {
  try {
    const raw = localStorage.getItem(LOGS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

export function saveLog(log) {
  try {
    const logs = loadLogs().filter((l) => l.date !== log.date);
    logs.unshift(log);
    localStorage.setItem(LOGS_KEY, JSON.stringify(logs.slice(0, MAX_LOGS)));
  } catch {}
}

export function logText(log) {
  if (!log) return '';
  const mark = { ok: '通过', warn: '提醒', fail: '异常' };
  const lines = [
    'GOODWORK 报销工作台 · 系统自检日志',
    `日期：${log.date} ${log.time}`,
    `版本：${log.version || '-'}`,
    `账号：${log.user || '-'}（${log.role === 'admin' ? '管理员' : '成员'}）`,
    `总体：${mark[log.overall] || log.overall}`,
    `耗时：${log.ms || 0} ms`,
    '----------------------------------------',
  ];
  for (const c of log.checks || []) {
    lines.push(`[${mark[c.status] || c.status}] ${c.name}：${c.detail}（${c.ms} ms）`);
  }
  lines.push('----------------------------------------');
  lines.push('说明：本日志由工作台自检生成，保存在本机浏览器，可通过“导出今日日志”另存。');
  return lines.join('\n');
}

export function downloadLog(log) {
  if (!log) return;
  const text = logText(log);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `GOODWORK-自检日志-${log.date}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
