/**
 * GOODWORK 古德車房 · 二级报销工作台
 * 三列看板 / 本地持久化 / 附件凭证 / D 盘文件夹授权写入 / Excel 与统计报告
 */
import {
  DEPARTMENTS, DEPT_CATEGORIES, STATUS_LIST, STATUS_MAP,
  EMPLOYEE_NAMES, categoriesFor, isHighValuePart, highValueText,
  BUSINESS_UNITS, MONTHLY_COST_ROWS, mapCostToStatement,
  applyLimitFor, allowedDepartmentsFor, allowedCategoriesFor, applyLimitHint,
} from '../core/reimburseConfig.js?v=20261205v1';
import { CloudSync } from '../core/cloudSync.js?v=20261125v935';
import { runChecks, loadLogs, saveLog, downloadLog, todayKey } from '../core/selfcheck.js?v=20261128v1';
import { checkTaskAttachments, isImageAttachment } from '../core/receiptOcr.js?v=20261207v5';

// 历史遗留的内置示例任务（GW-RB-SAMPLE-*），一律过滤不再展示/同步
function isSampleTask(t) {
  if (!t) return false;
  return String(t.id || '').startsWith('GW-RB-SAMPLE');
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

const TASKS_KEY = 'goodwork.reimburse.tasks.v3';
const PROCESSED_KEY = 'goodwork.reimburse.processed.v1';
const SETTINGS_KEY = 'goodwork.reimburse.settings.v3';
const PENDING_CREATE_KEY = 'goodwork.reimburse.pendingCreate.v1';
const LOCAL_RESET_KEY = 'goodwork.reimburse.resetEpoch';
const LOCAL_RESET_EPOCH = '20261207-official-start';
const DB_NAME = 'goodwork-reimburse';
const DB_VERSION = 1;
const VOUCHER_FOLDER = '车房凭证';

const STATUS_ORDER = { pending: 0, reimbursed: 1, supplemented: 2 };
const STATUS_LABEL = Object.fromEntries(STATUS_LIST.map((s) => [s.id, s.label]));
const RISK_META = {
  match: { label: '金额一致', cls: 'ok' },
  pending: { label: '金额待核对', cls: 'warn' },
  risk: { label: '金额不符', cls: 'danger' },
  unrecognized: { label: '金额未识别', cls: 'unknown' },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function pad(n) { return String(n).padStart(2, '0'); }
function toDateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function dateKeyOf(value) {
  if (!value) return toDateKey();
  const s = String(value);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? toDateKey() : toDateKey(d);
}
function parseLocalDate(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
function addDays(key, delta) {
  const d = parseLocalDate(key);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}
function formatDateTime(value) {
  if (!value) return '—';
  return String(value).replace('T', ' ').slice(0, 16);
}
function localTimestamp(date = new Date()) {
  return `${toDateKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function formatDateLabel(key) {
  const d = parseLocalDate(key);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}
function money(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function compactMoney(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
}
function riskText(t) {
  if (t?.riskReview === 'ignored') return '已忽略核对';
  const level = t?.riskLevel || '';
  if (!level) return (t?.attachments?.length ? '未核对' : '—');
  if (level === 'match') return '一致';
  if (level === 'unrecognized') {
    return `未识别${t.riskAmount != null ? `（已识别 ¥${money(t.riskAmount)}）` : ''}`;
  }
  const diff = Math.abs(Number(t.amount) - Number(t.riskAmount || 0));
  return `${level === 'risk' ? '风险' : '待核对'}：识别 ¥${money(t.riskAmount)}，差额 ¥${money(diff)}`;
}
function monthStartKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
}
function weekStartKey(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = x.getDay() || 7;
  x.setDate(x.getDate() - day + 1);
  return toDateKey(x);
}
function nowTimeValue() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function currentMonthValue(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function monthRange(month) {
  const [y, m] = String(month).split('-').map(Number);
  const start = `${y}-${pad(m)}-01`;
  const last = new Date(y, m, 0).getDate();
  return { start, end: `${y}-${pad(m)}-${pad(last)}`, last, year: y, month: m };
}
function localTimeFromIso(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function localDateTimeFromIso(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${toDateKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function uid(prefix = 'GW') {
  // 🔧 数据库 id 字段是 varchar(40)，必须严格 ≤ 40 chars
  // 用 short uuid (8 chars) 替代完整 UUID (36 chars)
  // 这样前缀 + short = 安全在 40 以内
  const shortId = () => Math.random().toString(36).slice(2, 10); // 8 chars
  const p = (prefix || '').slice(0, 10); // 前缀也截断防超长
  if (crypto?.randomUUID) {
    // UUID 前 8 位短 id 更够了，8 chars 足够
    const full = crypto.randomUUID();
    return `${p}-${full.slice(0, 8)}`;  // 前缀 + 8 chars = ≤ 19 chars，安全！
  }
  return `${p}-${Date.now().toString(36).slice(-4)}${shortId()}`;  // ≤ 16 chars
}
function sanitizeNamePart(value) {
  return String(value ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40) || '未命名';
}
function fileExtension(name = '') {
  const m = String(name).match(/(\.[A-Za-z0-9]{1,10})$/);
  return m ? m[1].toLowerCase() : '';
}
function isImageFile(file) {
  return file?.type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file?.name || '');
}
function isAllowedFile(file) {
  const name = String(file?.name || '');
  const type = String(file?.type || '');
  if (type.startsWith('image/')) return true;
  if (/\.(png|jpe?g|webp|gif|bmp|svg|pdf|docx?|xlsx?|txt|csv)$/i.test(name)) return true;
  return false;
}
function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
function startOfDay(key) { return parseLocalDate(key); }
function inRange(task, start, end) {
  const key = dateKeyOf(task.appliedAt);
  return key >= start && key <= end;
}

/* ------------------------------------------------------------------ */
/* SVG icons                                                           */
/* ------------------------------------------------------------------ */

// 内置附件占位图（420×300 PNG），当浏览器无法绘制预览图时兜底嵌入
const ATTACHMENT_TILE_PNG = "iVBORw0KGgoAAAANSUhEUgAAAaQAAAEsCAYAAACMr8eAAAAFXElEQVR42u3dMYrCQBiG4dzSS+lFrLyAgl0QInbmAqm0EUFLxVokUTH/zPg88G2/W/iiGXeq/W59MzMzi171+HE5H83MzMImSGZmJkhmZmaCZGZmgmRmZvYySAAQSZAAECQAECQABAkABAkAQQIAQQJAkABAkAAQJAAQJAAECQAECQBBAgBBAkCQAECQABAkABAkAAQJAAQJAEECAEECQJAAQJAAECQAECQABOnX2uXUMhqAIJkgAYI0RpCup84SniABgmSCBAiSIJkgAYJkggQIkiCZIAGCZIIECJIgmSABguRFX5AABMkECRAkQRIkAEEyQQIESZAECUCQTJAAQRIkQQIQJBMkQJAESZAABMkECRAkQRIkAEEyQQIESZAECUCQ+lev5klMkAAEKYk/uiABCJIgCRIgSIIkSACCJEiCBAiSIAkSgCAJUoJBqjdbMxtpgiRIgiRIZoIkSIIkSGYmSIIkSIJkJkiCJEiCZGaCJEiCJEhmgiRIguTYN1ACQRIkQQIE6V+D9NHHXAH/JVyQAEESJEECBEmQBEmQAEESJEECBEmQBEmQAEESJEECBEmQBEmQAEESJEECEKRni9kkdIIECJIgCZIgAYIkSIIEIEjZECRAkARJkAAESZAECRAkQRIkF/SZFXUBniAJkiAJkgkSgiRIgmQmSIIkSIIkSCZICJLvIQmSmSAJkiAJkiCZICFIguTYNyBIniF5hgQgSIIkSIAgCZIgAQiSIAkSIEiCJEgAgiRIggQIkiAJEoAg5f09JEECECRBEiRAkARJkAAEyTMkQQIESZAECUCQBEmQAEESJEECECRBEiRAkARJkAb+Li51MxfgIUiCJEgmSAiSIAmSIJkgIUiCJEgmSAiSIAmSIJkgIUiCJEgmSAiSIAkSgCAJkiABgiRIggQgSIIkSIAgCZIgAQiSIAkSIEiCJEgAgvR+kHKeIAGCVEiQTJAAQRIkQQIQJBMkQJAESZAABMkECRAkQRIkAEEyQQIESZAECUCQzAV9ZpbvBYeCZIJkJkiC5EVfkMxMkATJBMlMkARJkATJzARJkEyQzARJkARJkAAEyQQJECRBEiQAQTJBAgRJkAQJQJBMkABBGhoky2MAgmSCBAgSAAgSAIIEAIIEgCABgCABIEiCBIAgAYAgEcWlaeYCPAQJQTITJEECQTJBQpAQJDNBEiQQJBMkBAlBMhMkQQIAQQJAkABAkAAQJAAQJAAECQAECQBBAgBBAkCQAECQABAkABAkAAQJAAQJAEECAEECQJAAQJAAECQAECQABEmQABAkABAkAAQJAAQJAEECAEECQJAAQJAAECQAECQABAkABAkAQQIAQQJAkABAkAAQJAAQJAAECQAECQBBAgBBAkCQAECQABAkABAkAAQJAAQJAEECAEECQJAECQBBAgBBAkCQAECQABAkABAkAAQJAAQJAEECAEECQJAAQJAAECQAECQABAkABAkAQQIAQQJAkABAkAAQJAAQJAAECQAECQBBAgBBAkCQAECQABAkABAkAAQJAAQJAEESJAAECQAECQBBAgBBAkCQAECQABAkABAkAAQJANIN0qFrzcwsg3mHBIB3SAAgSAAIEgAIEgCCJEgACBIACBIAggQAggSAIAGAIAEgSACQYpCapjGzwgeCZGaChCAJkpkJEp4hASBIACBIAAgSAAgSAIL0LSeQzJx2A0EyEyQQJEEyEyTwDAkAQQIAQQJAkABAkAAQpD5OPpnTboAgmQkSCJIgmSABSQUJAAQJAEECAEECQJAAQJAAECQAECQABAkABAkAQQIAQQJAkABAkAAoK0hmZmbRuwMdpLmNt+5r7AAAAABJRU5ErkJggg==";

const ICON = {
  close: '<svg viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none"><path d="M19 12H6M11 6l-5.5 6 5.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 20l4.2-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M13.6 7.6l3 3" stroke="currentColor" stroke-width="1.3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none"><path d="M5 7h14M9 7V4.5h6V7M7.5 7l.8 12h7.4l.8-12M10 11v4.5M14 11v4.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  grip: '<svg viewBox="0 0 20 20" fill="currentColor"><circle cx="6" cy="5" r="1.1"/><circle cx="14" cy="5" r="1.1"/><circle cx="6" cy="10" r="1.1"/><circle cx="14" cy="10" r="1.1"/><circle cx="6" cy="15" r="1.1"/><circle cx="14" cy="15" r="1.1"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="none"><path d="M3.5 7.5h6l1.8 2H20.5v9.8H3.5V7.5z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M3.5 7.5V5.7h5.2l1.5 1.8" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  sync: '<svg viewBox="0 0 24 24" fill="none"><path d="M19 8.5A7.5 7.5 0 0 0 5.7 6.8L4 8.5M4 4.5v4h4M5 15.5a7.5 7.5 0 0 0 13.3 1.7L20 15.5M20 19.5v-4h-4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none"><path d="M6 3.5h8l4 4V20.5H6V3.5z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M14 3.5v4h4M9 12h6M9 15h6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5.5" width="17" height="13" rx="1.4" stroke="currentColor" stroke-width="1.3"/><circle cx="9" cy="10" r="1.5" stroke="currentColor" stroke-width="1.2"/><path d="M5 17l4.5-4.2L13 16l2.2-2.1L19.5 18" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  paperclip: '<svg viewBox="0 0 24 24" fill="none"><path d="M8.5 12.5l5.4-5.4a2.8 2.8 0 0 1 4 4l-7.1 7.1a4.6 4.6 0 0 1-6.5-6.5l6.7-6.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  invoice: '<svg viewBox="0 0 24 24" fill="none"><path d="M5 3.5h14v17l-2.3-1.5-2.3 1.5-2.4-1.5-2.3 1.5L7.3 19 5 20.5v-17z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  report: '<svg viewBox="0 0 24 24" fill="none"><path d="M5 19.5V10M12 19.5V4.5M19 19.5v-6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M3.5 19.5h17" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  excel: '<svg viewBox="0 0 24 24" fill="none"><path d="M5 3.5h14v17H5v-17z" stroke="currentColor" stroke-width="1.3"/><path d="M8 8l5 8M13 8l-5 8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  check: '<svg viewBox="0 0 16 16" fill="none"><path d="M3 8.4l3.2 3.2L13 4.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevronLeft: '<svg viewBox="0 0 24 24" fill="none"><path d="M14.5 6l-6 6 6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" fill="none"><path d="M9.5 6l6 6-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" fill="none"><path d="M6 9.5l6 6 6-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  drop: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 4v10M8 10.5l4 4 4-4M6 19h12" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="none"><path d="M7.2 18h9.6a4.2 4.2 0 0 0 .6-8.36A6.1 6.1 0 0 0 6 8.9 4.7 4.7 0 0 0 7.2 18z" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.5 13.4l2.5 2.4 2.5-2.4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5l7 2.6v5.2c0 4.3-2.9 7.6-7 9.2-4.1-1.6-7-4.9-7-9.2V6.1l7-2.6z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M8.8 12.1l2.2 2.2 4.2-4.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

/* ------------------------------------------------------------------ */
/* IndexedDB                                                           */
/* ------------------------------------------------------------------ */

let dbPromise = null;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB 不可用')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('attachments')) db.createObjectStore('attachments', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 打开失败'));
  });
  return dbPromise;
}
async function dbPut(storeName, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
  });
}
async function dbGet(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbDelete(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function storeAttachmentBlob(id, file) {
  return dbPut('attachments', {
    id,
    name: file.name,
    type: file.type || 'application/octet-stream',
    size: file.size || 0,
    blob: file,
    savedAt: new Date().toISOString(),
  });
}
async function readAttachmentBlob(id) {
  const rec = await dbGet('attachments', id);
  return rec?.blob || null;
}
async function deleteAttachmentBlob(id) {
  try { await dbDelete('attachments', id); } catch { /* noop */ }
}
async function clearAttachmentBlobs() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('attachments', 'readwrite');
    tx.objectStore('attachments').clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ------------------------------------------------------------------ */
/* 主类                                                                */
/* ------------------------------------------------------------------ */

export class ReimburseBoard {
  constructor({ onClose, onToast } = {}) {
    console.log('%c[ReimburseBoard] 构造函数开始', 'color:#0066cc;font-weight:bold');
    try {
      this.onClose = onClose || (() => {});
      this.onToast = onToast || (() => {});
      this.applyLocalReset();
      this.tasks = this.loadTasks();
      this.processedEvents = this.loadProcessedEvents();
      this.settings = this.loadSettings();
    this.viewDate = toDateKey();
    this.exportStart = this.settings.exportStart || monthStartKey();
    this.exportEnd = this.settings.exportEnd || toDateKey();
    this.filterApplicant = 'all';
    this.filterInvoice = 'all';
    this.filterRisk = 'all';
    this.filterStart = monthStartKey();
    this.filterEnd = toDateKey();
    this.riskRunning = new Set();
    this.selectedTaskIds = new Set();
    this.batchBusy = false;
    this.lastProcessedTotal = -1;
    this.openFlag = false;
    this.closing = false;
    this.drawerOpen = false;
    this.drawerMode = null;
    this.editingId = null;
    this.draft = null;
    this.draftExisting = [];
    this.draftNewFiles = [];
    this.draftRemoved = new Set();
    this.draftLoading = false;
    this.drag = null;
    this.suppressClick = false;
    this.reportOpen = false;
    this.invoiceOpen = false;
    this.invoiceTab = 'pending';
    this.invoiceFilterApplicant = 'all';
    this.invoiceFilterStart = '';
    this.invoiceFilterEnd = '';
    this.statementOpen = false;
    this.statementMonth = currentMonthValue();
    this.summaryOpen = false;
    this.summaryThumbToken = 0;
    this.summaryPreviewUrls = [];
    this.cloudOpen = false;
    this.cloudBusy = false;
    this.applyingCloud = false;
    this.previewUrl = null;
    this.folderHandle = null;
    this.folderStatus = 'checking';
    this.folderBusy = false;
    this.exporting = false;
    this.syncing = false;
    this.lastPct = 0;
    this._buildShell();
    this._bind();
    this.renderAll({ animate: false });
    this.initFolder();
    this.updateSelfCheckDot();
    this.scheduleDailyCheck();
    this.cloud = window.__cloudSync || new CloudSync({
      getState: () => this.getCloudState(),
      applyState: (state, meta) => this.applyCloudState(state, meta),
      getAttachmentBlob: (id) => readAttachmentBlob(id),
      onAttachmentsUploaded: () => this.persistTasks(),
      onStatus: (status, detail) => this.onCloudStatus(status, detail),
      onToast: (title, desc, type) => this.toast(title, desc, type),
    });
    // 🔧 不再覆盖 getState —— 让 CloudSync 自己从 localStorage 读（更可靠，不依赖 ReimburseBoard 是否初始化完成）
    // this.cloud.getState = () => this.getCloudState();
    this.cloud.applyState = (state, meta) => this.applyCloudState(state, meta);
    this.cloud.getAttachmentBlob = (id) => readAttachmentBlob(id);
    this.cloud.putAttachmentBlob = (id, blob, meta) => storeAttachmentBlob(
      id,
      new File([blob], meta?.name || '附件', {
        type: blob?.type || meta?.type || 'application/octet-stream',
      })
    );
    this.cloud.onAttachmentsUploaded = () => this.persistTasks();
    this.cloud.onStatus = (status, detail) => this.onCloudStatus(status, detail);
    this.cloud.onToast = (title, desc, type) => this.toast(title, desc, type);
    window.__cloudSync = this.cloud;
    window.__cloudSyncApp = this.cloud;
    if (this.cloud.isConnected()) {
      this.cloud.syncAllAttachments({ silent: true })
        .catch((err) => console.warn('历史附件补传失败', err));
    }
    this.cloud.onStatus(this.cloud.status, this.cloud.getStatus());
    console.log('%c[ReimburseBoard] CloudSync 实例就绪', 'color:#0a6', `connected=${this.cloud.isConnected()}`);
    // 如果还没连，手动 init 一次
    if (!this.cloud.isConnected()) {
      this.cloud.init().then(() => {
        const s = this.cloud.getStatus();
        console.log('%c[reimburse] cloud.init() 完成', 'color:#0a6', `connected=${s.connected}`);
        if (s.error) console.warn('[reimburse] init error detail:', s.error);
      }).catch(e => {
        console.error('[reimburse] cloud.init() 抛异常:', e);
      });
    }
    } catch (e) {
      console.error('[ReimburseBoard] 构造函数抛异常:', e);
      console.error('  栈:', e.stack);
    }
    console.log('%c[ReimburseBoard] 构造函数结束', 'color:#0066cc;font-weight:bold');
  }

  /* ---------------- 存储 ---------------- */

  applyLocalReset() {
    try {
      if (localStorage.getItem(LOCAL_RESET_KEY) === LOCAL_RESET_EPOCH) return;
      localStorage.removeItem(TASKS_KEY);
      localStorage.removeItem(PROCESSED_KEY);
      localStorage.removeItem(PENDING_CREATE_KEY);
      localStorage.setItem(LOCAL_RESET_KEY, LOCAL_RESET_EPOCH);
      try {
        const sync = window.__cloudSync;
        if (sync?._pendingCreates?.clear) sync._pendingCreates.clear();
        if (sync?._persistPendingCreates) sync._persistPendingCreates();
      } catch { /* noop */ }
      clearAttachmentBlobs().catch((err) => console.warn('[reimburse] 清空本机附件缓存失败', err));
      console.log('[reimburse] 本地缓存已重置', LOCAL_RESET_EPOCH);
    } catch (err) {
      console.warn('[reimburse] 本地缓存重置失败', err);
    }
  }

  loadTasks() {
    try {
      const raw = localStorage.getItem(TASKS_KEY);
      // 🔧 不再生成默认示例报销任务；首次打开就是空看板
      if (raw === null) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error('tasks not array');
      // 🔧 清掉历史遗留的示例任务（SAMPLE 系列）与已撤销申请，避免删了刷新又出现
      const cleaned = parsed.filter((t) => !isSampleTask(t) && t?.serverStatus !== 'cancelled' && t?.status !== 'cancelled');
      // 包含了示例任务/已撤销记录 → 立即回写干净的本地数据，防止 CloudSync 再次把它们推到云端
      if (cleaned.length !== parsed.length) {
        try { localStorage.setItem(TASKS_KEY, JSON.stringify(cleaned)); } catch { /* noop */ }
      }
      return cleaned.map((t) => this.normalizeTask(t));
    } catch (err) {
      console.warn('报销数据读取失败，按空看板处理', err);
      return [];
    }
  }

  loadProcessedEvents() {
    try {
      const raw = localStorage.getItem(PROCESSED_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (err) {
      console.warn('已处理记录读取失败', err);
    }
    return [];
  }

  makeProcessedEvent(task) {
    const now = new Date();
    return {
      id: uid('evt'),
      taskId: task.id,
      eventDate: toDateKey(now),
      timestamp: now.toISOString(),
      amount: Number(task.amount) || 0,
      applicant: task.applicant,
      department: task.department,
      category: task.category,
      content: task.content,
      hasInvoice: !!task.hasInvoice,
    };
  }

  persistProcessed() {
    try {
      localStorage.setItem(PROCESSED_KEY, JSON.stringify(this.processedEvents));
      if (!this.applyingCloud) this.cloud?.markLocalChange();
    } catch (err) {
      console.warn('已处理记录保存失败', err);
    }
  }

  recordProcessed(task, fromStatus, toStatus) {
    if (fromStatus !== 'pending' || toStatus !== 'reimbursed') return;
    const today = toDateKey();
    const existing = this.processedEvents.find((e) => e.taskId === task.id && e.eventDate === today);
    if (existing) {
      existing.amount = Number(task.amount) || 0;
      existing.applicant = task.applicant;
      existing.department = task.department;
      existing.category = task.category;
      existing.content = task.content;
      existing.hasInvoice = !!task.hasInvoice;
      existing.timestamp = new Date().toISOString();
    } else {
      this.processedEvents.push(this.makeProcessedEvent(task));
    }
    this.persistProcessed();
  }

  removeProcessed(taskId) {
    const today = toDateKey();
    const before = this.processedEvents.length;
    this.processedEvents = this.processedEvents.filter((e) => !(e.taskId === taskId && e.eventDate === today));
    if (this.processedEvents.length !== before) this.persistProcessed();
  }

  syncProcessed(task, fromStatus) {
    const hasEvent = this.processedEvents.some((e) => e.taskId === task.id && e.eventDate === toDateKey());
    if (task.status === 'reimbursed' && (fromStatus === 'pending' || hasEvent)) {
      this.recordProcessed(task, 'pending', 'reimbursed');
    } else if (task.status !== 'reimbursed' && hasEvent) {
      this.removeProcessed(task.id);
    }
  }

  // 认证模式下状态由云函数变更，pullNow 只回传任务、不带已处理事件；
  // 这里按 reimbursed_at 补齐本月缺失的事件（幂等，跨设备/刷新后也能恢复当日金额与月报）
  withProcessedBackfill(tasks, baseEvents) {
    const { start, end } = monthRange(currentMonthValue());
    const out = [...(baseEvents || [])];
    const seen = new Set(out.map((e) => `${e.taskId}|${e.eventDate}`));
    for (const task of tasks) {
      if (task.status !== 'reimbursed' || !task.reimbursedAt) continue;
      const at = new Date(task.reimbursedAt);
      if (Number.isNaN(at.getTime())) continue;
      const eventDate = toDateKey(at);
      if (eventDate < start || eventDate > end) continue;
      const key = `${task.id}|${eventDate}`;
      if (seen.has(key)) continue;
      out.push({ ...this.makeProcessedEvent(task), eventDate, timestamp: task.reimbursedAt });
      seen.add(key);
    }
    return out;
  }

  normalizeTask(t) {
    return {
      // 🔧 云端 id 字段是 varchar(40)，旧数据里超过 40 位的 id 会导致 DATABASE_22001
      id: (t.id && String(t.id).length > 0 && String(t.id).length <= 40) ? t.id : uid('GW-RB'),
      applicant: String(t.applicant || ''),
      amount: Number(t.amount) || 0,
      department: DEPARTMENTS.includes(t.department) ? t.department : '其他',
      category: t.category || categoriesFor(t.department)[0],
      appliedAt: t.appliedAt || `${toDateKey()}T${nowTimeValue()}`,
      hasInvoice: !!t.hasInvoice,
      content: String(t.content || ''),
      status: STATUS_MAP[t.status] ? t.status : 'pending',
      serverStatus: String(t.serverStatus || (STATUS_MAP[t.status] ? t.status : 'pending')),
      legacyUnclaimed: !!t.legacyUnclaimed,
      highValuePart: !!t.highValuePart,
      crossMonth: t.highValuePart ? !!t.crossMonth : null,
      stockingCost: t.highValuePart ? !!t.stockingCost : null,
      attachments: Array.isArray(t.attachments) ? t.attachments.map((a) => ({
        id: a.id || uid('att'),
        name: a.name || '附件',
        size: Number(a.size) || 0,
        type: a.type || '',
        written: !!a.written,
        voucherName: a.voucherName || '',
        cloudFileId: a.cloudFileId || '',
      })) : [],
      riskFlag: !!t.riskFlag,
      riskLevel: t.riskLevel || '',
      riskAmount: t.riskAmount == null ? null : Number(t.riskAmount),
      riskReason: String(t.riskReason || ''),
      riskSource: t.riskSource || '',
      riskReview: t.riskReview || '',
      riskCheckedAt: t.riskCheckedAt || null,
      ocrItems: Array.isArray(t.ocrItems) ? t.ocrItems.map((o) => ({
        attachmentId: o.attachmentId || '',
        name: o.name || '',
        amount: o.amount == null ? null : Number(o.amount),
        status: o.status || '',
        reason: o.reason || '',
        confidence: Number(o.confidence) || 0,
      })) : [],
      collapsed: !!t.collapsed,
      invoiceReceived: !!t.invoiceReceived,
      invoiceReceivedAt: t.invoiceReceivedAt || null,
      reimbursedAt: t.reimbursedAt || null,
      reimbursedFrom: t.reimbursedFrom || null,
      order: Number.isFinite(Number(t.order)) ? Number(t.order) : Date.now(),
      createdAt: t.createdAt || new Date().toISOString(),
      updatedAt: t.updatedAt || new Date().toISOString(),
    };
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  }

  persistTasks({ silent = false } = {}) {
    try {
      localStorage.setItem(TASKS_KEY, JSON.stringify(this.tasks));
      if (!this.applyingCloud && !silent) this.cloud?.markLocalChange();
      return true;
    } catch (err) {
      console.warn('保存报销数据失败', err);
      this.toast('本地保存失败', '浏览器存储空间不足，请先导出或删除部分记录。');
      return false;
    }
  }

  persistSettings() {
    try {
      this.settings.exportStart = this.exportStart;
      this.settings.exportEnd = this.exportEnd;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch { /* noop */ }
  }

  toast(title, desc = '', type = '') {
    this.onToast(title, desc, type);
  }

  /* ---------------- DOM ---------------- */

  _buildShell() {
    const statusColumns = STATUS_LIST.map((s) => `
      <section class="rb-col rb-col--${s.id}" data-status="${s.id}" aria-label="${s.label}">
        <header class="rb-col-head">
          <div class="rb-col-title">
            <i class="rb-col-dot"></i>
            <h3>${s.label}</h3>
            <span class="rb-col-en">${s.en}</span>
          </div>
          <div class="rb-col-meta">
            <span class="rb-col-count" data-count="${s.id}">0</span>
            <b class="rb-col-sum" data-sum="${s.id}">¥0.00</b>
          </div>
          <p class="rb-col-hint">${s.hint}</p>
        </header>
        <div class="rb-col-scroll">
          <div class="rb-cards" data-cards="${s.id}"></div>
          <div class="rb-empty" data-empty="${s.id}">
            <span>${s.id === 'pending' ? '今天还没有待报销申请' : s.id === 'reimbursed' ? '还没有已报销记录' : '还没有补充附件的记录'}</span>
            ${s.id === 'pending' ? '<button type="button" class="rb-empty-btn" data-rb="new">新建第一笔 ' + ICON.plus + '</button>' : '<small>可将卡片拖拽至此列</small>'}
          </div>
        </div>
      </section>
    `).join('');

    const shell = document.createElement('div');
    shell.className = 'rboard';
    shell.id = 'reimburseBoard';
    shell.setAttribute('aria-hidden', 'true');
    shell.innerHTML = `
      <div class="rb-shell">
        <header class="rb-top">
          <div class="rb-brand">
            <div class="rb-mark">G</div>
            <div class="rb-brand-copy">
              <div class="rb-brand-name">GOODWORK <span>古德車房</span></div>
              <div class="rb-brand-sub">FINANCE OS · REIMBURSEMENT WORKSPACE</div>
            </div>
          </div>
          <div class="rb-day-nav">
            <button type="button" class="rb-icon-btn" data-rb="prev-day" aria-label="前一天">${ICON.chevronLeft}</button>
            <label class="rb-day-field">
              <span id="rbDayKicker">今天 / TODAY</span>
              <input type="date" id="rbViewDate" aria-label="选择报销日期" />
            </label>
            <button type="button" class="rb-icon-btn" data-rb="next-day" aria-label="后一天">${ICON.chevronRight}</button>
            <button type="button" class="rb-today-btn" data-rb="today">回到今天</button>
          </div>
          <div class="rb-top-actions">
            <button type="button" class="rb-cloud-btn" data-rb="cloud" id="rbCloudBtn" title="腾讯云开发 · 多设备同步">
              ${ICON.cloud}<span id="rbCloudLabel">云同步</span><i class="rb-cloud-dot" id="rbCloudDot"></i>
            </button>
            ${window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin' ? `
            <button type="button" class="rb-btn ghost rb-selfcheck-btn" data-rb="selfcheck" title="系统自检 · 每日体检日志">
              ${ICON.shield}<span>系统自检</span><i class="rb-selfcheck-dot" id="rbSelfCheckDot"></i>
            </button>` : ''}
            <button type="button" class="rb-invoice-btn" data-rb="invoice" title="发票追踪 · 自动抓取已报销中有发票的记录">
              ${ICON.invoice}<span>发票追踪</span><b class="rb-inv-badge" id="rbInvoiceBadge">0</b>
            </button>
            <button type="button" class="rb-new-btn" data-rb="new">${ICON.plus}<span>新增报销</span></button>
            <button type="button" class="rb-back-btn" data-rb="close" title="返回场景">${ICON.back}<span>返回场景</span></button>
            <button type="button" class="rb-more-btn" data-rb="more" aria-label="更多操作" title="更多操作">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/></svg>
              <i class="rb-more-dot" id="rbMoreDot" hidden></i>
            </button>
          </div>
        </header>

        <div class="rb-more-sheet" id="rbMoreSheet" data-rb="more-close" aria-hidden="true">
          <div class="rb-more-panel" role="dialog" aria-label="更多操作">
            <div class="rb-more-head"><span>更多操作</span><button type="button" class="rb-more-close" data-rb="more-close" aria-label="关闭">×</button></div>
            <button type="button" class="rb-more-item" data-rb="cloud">
              ${ICON.cloud}<span>云同步</span><em id="rbMoreCloud">云同步</em>
            </button>
            <button type="button" class="rb-more-item" data-rb="invoice">
              ${ICON.invoice}<span>发票追踪</span><em id="rbMoreInvoice">0</em>
            </button>
            ${window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin' ? `
            <button type="button" class="rb-more-item" data-rb="selfcheck">
              ${ICON.shield}<span>系统自检</span><em>管理员</em>
            </button>` : ''}
            <button type="button" class="rb-more-item" data-rb="close">
              ${ICON.back}<span>返回场景</span>
            </button>
          </div>
        </div>

        <section class="rb-processed" id="rbProcessed">
          <div class="rb-processed-main">
            <span class="rb-processed-kicker"><i></i>TODAY PROCESSED · 当日已处理待报销</span>
            <div class="rb-processed-value">
              <b id="rbProcessedAmount">¥0.00</b>
              <span id="rbProcessedCount">0 笔</span>
            </div>
          </div>
          <div class="rb-processed-list" id="rbProcessedList"></div>
          <button type="button" class="rb-btn ghost rb-processed-export" data-rb="processed-export" id="rbProcessedExport">
            ${ICON.excel}<span>导出本月日报</span>
          </button>
        </section>

        <section class="rb-hero">
          <div class="rb-hero-main">
            <div class="rb-eyebrow"><i></i><span id="rbHeroEyebrow">今日未完成报销 / UNFINISHED</span></div>
            <div class="rb-pct-wrap">
              <span class="rb-pct" id="rbPct">0.0</span><em class="rb-pct-sign">%</em>
            </div>
            <div class="rb-pct-label">未完成报销 <span id="rbHeroScope">待报销金额 / 当日总金额</span></div>
            <div class="rb-mini-row">
              <span><b id="rbHeroCount">0</b> 笔申请</span>
              <span><b id="rbHeroInvoice">0%</b> 有发票</span>
              <span><b id="rbHeroHigh">0</b> 笔高额配件</span>
              <span><b id="rbHeroFiles">0</b> 个附件</span>
            </div>
          </div>

          <div class="rb-hero-progress">
            <div class="rb-progress-head">
              <span id="rbHeroComposition">今日报销构成</span>
              <b id="rbHeroTotal">¥0.00</b>
            </div>
            <div class="rb-progress" id="rbProgress" aria-label="今日报销金额分段进度">
              <i class="rb-seg rb-seg--pending" data-seg="pending"></i>
              <i class="rb-seg rb-seg--reimbursed" data-seg="reimbursed"></i>
              <i class="rb-seg rb-seg--supplemented" data-seg="supplemented"></i>
            </div>
            <div class="rb-legend" id="rbLegend"></div>
            <div class="rb-progress-foot">
              <span>卡片可在三列间拖拽流转</span>
              <span>数据自动保存于本机</span>
            </div>
          </div>

          <div class="rb-export-card">
            <div class="rb-export-head">
              <span class="rb-export-kicker">EXPORT / 导出</span>
              <span class="rb-export-range-hint" id="rbExportHint">0 笔 · ¥0.00</span>
            </div>
            <div class="rb-range">
              <input type="date" id="rbExportStart" aria-label="导出开始日期" />
              <span>至</span>
              <input type="date" id="rbExportEnd" aria-label="导出结束日期" />
            </div>
            <div class="rb-presets">
              <button type="button" data-preset="today">今天</button>
              <button type="button" data-preset="week">本周</button>
              <button type="button" data-preset="month">本月</button>
              <button type="button" data-preset="all">全部</button>
            </div>
            <div class="rb-export-actions">
              <button type="button" class="rb-btn ghost" data-rb="report">${ICON.report}<span>统计报告</span></button>
              <button type="button" class="rb-btn primary" data-rb="export">${ICON.excel}<span>导出 Excel</span></button>
              ${this.canViewAll()
                ? `<button type="button" class="rb-btn ghost rb-summary-btn" data-rb="summary">${ICON.report}<span>报销小结</span></button>`
                : ''}
            </div>
            <div class="rb-folder-row">
              <div class="rb-folder-info">
                <span class="rb-folder-icon">${ICON.folder}</span>
                <div>
                  <b>D:\\${VOUCHER_FOLDER}</b>
                  <span id="rbFolderStatus">正在检查凭证文件夹…</span>
                </div>
              </div>
              <button type="button" class="rb-folder-btn" data-rb="folder">绑定</button>
            </div>
          </div>
        </section>

        <section class="rb-filterbar" id="rbFilterBar" aria-label="报销筛选查询">
          <div class="rb-filter-lead">
            <span>QUERY</span>
            <b>筛选查询</b>
          </div>
          <label class="rb-filter-field">
            <span>申请人</span>
            <select id="rbFilterApplicant" aria-label="按申请人筛选"></select>
          </label>
          <label class="rb-filter-field">
            <span>是否有发票</span>
            <select id="rbFilterInvoice" aria-label="按是否有发票筛选">
              <option value="all">全部</option>
              <option value="yes">有发票</option>
              <option value="no">无发票</option>
            </select>
          </label>
          <label class="rb-filter-field">
            <span>金额核对</span>
            <select id="rbFilterRisk" aria-label="按附件金额核对结果筛选">
              <option value="all">全部</option>
              <option value="flag">异常/待核对</option>
              <option value="risk">金额不符</option>
              <option value="pending">待核对</option>
              <option value="unrecognized">未识别</option>
              <option value="match">金额一致</option>
            </select>
          </label>
          <div class="rb-filter-field rb-filter-date">
            <span>申请日期</span>
            <div class="rb-filter-range">
              <input type="date" id="rbFilterStart" aria-label="申请日期开始" />
              <em>→</em>
              <input type="date" id="rbFilterEnd" aria-label="申请日期结束" />
            </div>
          </div>
          <div class="rb-filter-actions">
            <button type="button" class="rb-filter-chip" data-rb="filter-today">今天</button>
            <button type="button" class="rb-filter-chip" data-rb="filter-month">本月</button>
            <button type="button" class="rb-filter-chip" data-rb="filter-reset">重置</button>
          </div>
          <span class="rb-filter-result" id="rbFilterResult">0 笔</span>
        </section>

        <main class="rb-kanban" id="rbKanban">${statusColumns}</main>

        <div class="rb-batchbar" id="rbBatchBar" hidden>
          <label class="rb-batch-all">
            <input type="checkbox" id="rbBatchAll" aria-label="全选可批量操作的报销" />
            <span>全选</span>
          </label>
          <span class="rb-batch-count" id="rbBatchCount">勾选卡片进行批量操作</span>
          <div class="rb-batch-actions">
            <button type="button" class="rb-batch-btn" data-rb="batch-approve" id="rbBatchApprove" disabled>一键审批 <em></em></button>
            <button type="button" class="rb-batch-btn" data-rb="batch-reimburse" id="rbBatchReimburse" disabled>一键标记已报销 <em></em></button>
            <button type="button" class="rb-batch-btn ghost" data-rb="batch-clear">取消选择</button>
          </div>
        </div>

        <footer class="rb-bottom">
          <div class="rb-total rb-total--pending">
            <span>待报销总额</span>
            <b id="rbTotalPending">¥0.00</b>
            <small>PENDING</small>
          </div>
          <div class="rb-total rb-total--reimbursed">
            <span>已报销总额</span>
            <b id="rbTotalReimbursed">¥0.00</b>
            <small>REIMBURSED</small>
          </div>
          <div class="rb-total rb-total--supplemented">
            <span>已补充附件</span>
            <b id="rbTotalSupplemented">¥0.00</b>
            <small>SUPPLEMENTED</small>
          </div>
          <div class="rb-bottom-note">
            <span class="rb-live-dot"></span>
            本地自动保存 · 附件会同步至已授权的凭证文件夹
          </div>
        </footer>
      </div>

      <div class="rb-drawer-scrim" id="rbDrawerScrim"></div>
      <aside class="rb-drawer" id="rbDrawer" aria-hidden="true">
        <form class="rb-form" id="rbTaskForm" novalidate>
          <header class="rb-drawer-head">
            <div>
              <span class="rb-export-kicker" id="rbDrawerKicker">NEW / 新建</span>
              <h2 id="rbDrawerTitle">新增报销申请</h2>
            </div>
            <button type="button" class="rb-icon-btn" data-rb="drawer-close" aria-label="关闭">${ICON.close}</button>
          </header>
          <div class="rb-drawer-body" id="rbDrawerBody"></div>
          <footer class="rb-drawer-foot" id="rbDrawerFoot">
            <button type="button" class="rb-btn ghost" data-rb="drawer-close">取消</button>
            <button type="submit" class="rb-btn primary" id="rbSaveBtn">保存报销</button>
          </footer>
        </form>
      </aside>

      <div class="rb-modal rb-report-modal" id="rbReportModal" aria-hidden="true">
        <div class="rb-report-sheet">
          <header class="rb-report-head">
            <div>
              <span class="rb-export-kicker">STATISTICS REPORT</span>
              <h2>报销统计报告</h2>
              <p id="rbReportRange"></p>
            </div>
            <div class="rb-report-head-actions">
              <button type="button" class="rb-btn ghost" data-rb="statement">${ICON.report}<span>月度财务报表</span></button>
              <button type="button" class="rb-btn ghost" data-rb="report-export">${ICON.excel}<span>导出 Excel</span></button>
              <button type="button" class="rb-icon-btn" data-rb="report-close" aria-label="关闭报告">${ICON.close}</button>
            </div>
          </header>
          <div class="rb-report-body" id="rbReportBody"></div>
        </div>
      </div>

      <div class="rb-modal rb-summary-modal" id="rbSummaryModal" aria-hidden="true">
        <div class="rb-summary-sheet">
          <header class="rb-report-head">
            <div>
              <span class="rb-export-kicker">REIMBURSEMENT SUMMARY / 最近 5 天</span>
              <h2>报销小结</h2>
              <p id="rbSummaryMeta"></p>
            </div>
            <div class="rb-report-head-actions">
              <button type="button" class="rb-icon-btn" data-rb="summary-close" aria-label="关闭报销小结">${ICON.close}</button>
            </div>
          </header>
          <div class="rb-summary-body" id="rbSummaryBody"></div>
        </div>
      </div>

      <div class="rb-modal rb-invoice-modal" id="rbInvoiceModal" aria-hidden="true">
        <div class="rb-invoice-sheet">
          <header class="rb-report-head">
            <div>
              <span class="rb-export-kicker">INVOICE TRACKING</span>
              <h2>发票追踪</h2>
              <p id="rbInvoiceMeta"></p>
            </div>
            <div class="rb-report-head-actions">
              <button type="button" class="rb-icon-btn" data-rb="invoice-close" aria-label="关闭发票追踪">${ICON.close}</button>
            </div>
          </header>
          <div class="rb-invoice-tabs">
            <button type="button" class="rb-invoice-tab is-active" data-rb="invoice-tab" data-tab="pending">
              未取得发票 <b id="rbInvoicePendingCount">0</b>
            </button>
            <button type="button" class="rb-invoice-tab" data-rb="invoice-tab" data-tab="received">
              已取得发票 <b id="rbInvoiceReceivedCount">0</b>
            </button>
          </div>
          <div class="rb-invoice-filters">
            <label class="rb-filter-field">
              <span>申请人</span>
              <select id="rbInvoiceApplicant" aria-label="按申请人筛选发票"></select>
            </label>
            <div class="rb-filter-field rb-filter-date">
              <span>时间范围</span>
              <div class="rb-filter-range">
                <input type="date" id="rbInvoiceStart" aria-label="发票记录开始日期" />
                <em>→</em>
                <input type="date" id="rbInvoiceEnd" aria-label="发票记录结束日期" />
              </div>
            </div>
            <button type="button" class="rb-filter-chip" data-rb="invoice-reset">重置筛选</button>
          </div>
          <div class="rb-invoice-body" id="rbInvoiceBody"></div>
        </div>
      </div>

      <div class="rb-modal rb-statement-modal" id="rbStatementModal" aria-hidden="true">
        <div class="rb-statement-sheet">
          <header class="rb-report-head">
            <div>
              <span class="rb-export-kicker">MONTHLY FINANCIAL STATEMENT</span>
              <h2>月度财务报表</h2>
              <p id="rbStatementMeta"></p>
            </div>
            <div class="rb-report-head-actions">
              <label class="rb-month-picker">
                <span>编制月份</span>
                <input type="month" id="rbStatementMonth" aria-label="选择报表月份" />
              </label>
              <button type="button" class="rb-btn primary" data-rb="statement-export">${ICON.excel}<span>导出 Excel</span></button>
              <button type="button" class="rb-icon-btn" data-rb="statement-close" aria-label="关闭月度财务报表">${ICON.close}</button>
            </div>
          </header>
          <div class="rb-statement-body" id="rbStatementBody"></div>
        </div>
      </div>

      <div class="rb-modal rb-cloud-modal" id="rbCloudModal" aria-hidden="true">
        <div class="rb-cloud-sheet">
          <header class="rb-report-head">
            <div>
              <span class="rb-export-kicker">TENCENT CLOUDBASE SYNC</span>
              <h2>腾讯云开发同步</h2>
              <p id="rbCloudMeta">团队共享一个工作区 · 多设备自动实时同步</p>
            </div>
            <div class="rb-report-head-actions">
              <span class="rb-cloud-status" id="rbCloudStatus">未配置</span>
              <button type="button" class="rb-icon-btn" data-rb="cloud-close" aria-label="关闭云同步设置">${ICON.close}</button>
            </div>
          </header>
          <div class="rb-cloud-body">
            <section class="rb-cloud-section">
              <div class="rb-cloud-section-head">
                <span>01</span>
                <div><h3>一键连接云开发</h3><p>使用匿名登录，无需账号密码。所有设备连接同一个环境即可共享工作区。</p></div>
              </div>
              <label class="rb-field rb-cloud-field">
                <span>云开发环境 ID <em>ENV ID</em></span>
                <input id="rbCloudEnv" placeholder="attractive-starfish-d0bp2e865971" autocomplete="off" />
              </label>
              <div class="rb-cloud-actions">
                <button type="button" class="rb-btn primary" data-rb="cloud-connect" id="rbCloudConnectBtn">${ICON.cloud}<span>连接云开发</span></button>
                <button type="button" class="rb-btn ghost" data-rb="cloud-disconnect" id="rbCloudDisconnectBtn">断开连接</button>
              </div>
              <p class="rb-cloud-hint">首次连接会在云端自动创建工作区；之后每台设备都点同一个「连接云开发」即可同步。</p>
              <div class="rb-cloud-message" id="rbCloudMessage"></div>
            </section>

            <section class="rb-cloud-section">
              <div class="rb-cloud-section-head">
                <span>02</span>
                <div><h3>同步控制</h3><p>自动同步会在修改后约 1.5 秒上传，并监听其他设备的变化。</p></div>
              </div>
              <div class="rb-cloud-sync-row">
                <label class="rb-cloud-switch">
                  <input type="checkbox" id="rbCloudAuto" checked />
                  <span>自动实时同步</span>
                </label>
                <span class="rb-cloud-last" id="rbCloudLast">尚未同步</span>
              </div>
              <div class="rb-cloud-actions">
                <button type="button" class="rb-btn ghost" data-rb="cloud-upload">${ICON.drop}<span>上传本机到云端</span></button>
                <button type="button" class="rb-btn ghost" data-rb="cloud-download">${ICON.cloud}<span>从云端拉取</span></button>
                <button type="button" class="rb-btn ghost" data-rb="cloud-attachments">${ICON.paperclip}<span>同步附件</span></button>
              </div>
              <p class="rb-cloud-hint">本机数据始终保留；云同步只负责让多台设备看到同一份工作区。</p>
            </section>

            <section class="rb-cloud-section">
              <div class="rb-cloud-section-head">
                <span>03</span>
                <div><h3>云开发配置清单</h3><p>首次使用需要先在腾讯云开发控制台完成以下配置。</p></div>
              </div>
              <ol class="rb-cloud-steps">
                <li>环境 ID 已预填为 <code>attractive-starfish-d0bp2e865971</code>；如使用其他环境，直接替换上方 ID。</li>
                <li>在「登录授权」中开启「匿名登录」（本版本免账号密码）。</li>
                <li>创建数据库集合 <code>goodwork_workspaces</code>，权限选「<strong>所有用户可读，仅创建者可写</strong>」或自定义安全规则允许匿名用户读写 <code>_id === 'team'</code> 的文档。</li>
                <li>开启云存储；新附件会保存到云存储的 <code>attachments/</code> 目录，数据库只记录文件标识；上传失败时自动回退到数据库。</li>
                <li>在「安全域名」中加入当前站点：<code id="rbCloudDomain"></code>。</li>
              </ol>
              <p class="rb-cloud-hint">所有设备通过匿名登录共享同一个 <code>goodwork_workspaces.team</code> 文档，自动实时同步。本机数据始终保留，离线时仍可继续使用。</p>
            </section>
          </div>
          <footer class="rb-cloud-foot">
            <span>数据会同时保存在本机与云开发，离线时仍可继续使用。</span>
            <button type="button" class="rb-btn ghost" data-rb="cloud-close">关闭</button>
          </footer>
        </div>
      </div>

      <div class="rb-modal rb-confirm-modal" id="rbConfirmModal" aria-hidden="true">
        <div class="rb-confirm-card">
          <span class="rb-confirm-icon">${ICON.trash}</span>
          <h3>删除这条报销记录？</h3>
          <p id="rbConfirmText"></p>
          <div class="rb-confirm-actions">
            <button type="button" class="rb-btn ghost" data-rb="confirm-cancel">取消</button>
            <button type="button" class="rb-btn danger" data-rb="confirm-delete">确认删除</button>
          </div>
        </div>
      </div>

      <div class="rb-modal rb-selfcheck-modal" id="rbSelfCheckModal" aria-hidden="true">
        <div class="rb-selfcheck-card">
          <header class="rb-sc-head">
            <div>
              <span class="rb-sc-kicker">SYSTEM SELF-CHECK</span>
              <h3>系统自检</h3>
            </div>
            <button type="button" class="rb-icon-btn" data-rb="selfcheck-close" aria-label="关闭">${ICON.close}</button>
          </header>
          <div class="rb-sc-summary" id="rbSelfCheckSummary"></div>
          <div class="rb-sc-list" id="rbSelfCheckList"></div>
          <div class="rb-sc-history-wrap">
            <h4>每日日志 · 本机保留最近 30 天</h4>
            <div class="rb-sc-history" id="rbSelfCheckHistory"></div>
          </div>
          <footer class="rb-sc-actions">
            <button type="button" class="rb-btn ghost" data-rb="selfcheck-export">导出今日日志</button>
            <button type="button" class="rb-btn primary" data-rb="selfcheck-run">重新体检</button>
          </footer>
        </div>
      </div>

      <div class="rb-modal rb-preview-modal" id="rbPreviewModal" aria-hidden="true">
        <div class="rb-preview-card">
          <button type="button" class="rb-icon-btn" data-rb="preview-close" aria-label="关闭预览">${ICON.close}</button>
          <div class="rb-preview-content" id="rbPreviewContent"></div>
        </div>
      </div>
    `;
    document.body.appendChild(shell);
    this.root = shell;
    this.el = {
      shell: $('.rb-shell', shell),
      viewDate: $('#rbViewDate', shell),
      dayKicker: $('#rbDayKicker', shell),
      pct: $('#rbPct', shell),
      heroCount: $('#rbHeroCount', shell),
      heroInvoice: $('#rbHeroInvoice', shell),
      heroHigh: $('#rbHeroHigh', shell),
      heroFiles: $('#rbHeroFiles', shell),
      heroTotal: $('#rbHeroTotal', shell),
      legend: $('#rbLegend', shell),
      progress: $('#rbProgress', shell),
      exportStart: $('#rbExportStart', shell),
      exportEnd: $('#rbExportEnd', shell),
      exportHint: $('#rbExportHint', shell),
      folderStatus: $('#rbFolderStatus', shell),
      folderBtn: $('.rb-folder-btn', shell),
      totalPending: $('#rbTotalPending', shell),
      totalReimbursed: $('#rbTotalReimbursed', shell),
      totalSupplemented: $('#rbTotalSupplemented', shell),
      drawer: $('#rbDrawer', shell),
      drawerScrim: $('#rbDrawerScrim', shell),
      drawerBody: $('#rbDrawerBody', shell),
      drawerTitle: $('#rbDrawerTitle', shell),
      drawerKicker: $('#rbDrawerKicker', shell),
      form: $('#rbTaskForm', shell),
      saveBtn: $('#rbSaveBtn', shell),
      report: $('#rbReportModal', shell),
      reportBody: $('#rbReportBody', shell),
      reportRange: $('#rbReportRange', shell),
      summary: $('#rbSummaryModal', shell),
      summaryMeta: $('#rbSummaryMeta', shell),
      summaryBody: $('#rbSummaryBody', shell),
      confirm: $('#rbConfirmModal', shell),
      confirmText: $('#rbConfirmText', shell),
      preview: $('#rbPreviewModal', shell),
      previewContent: $('#rbPreviewContent', shell),
      heroEyebrow: $('#rbHeroEyebrow', shell),
      heroScope: $('#rbHeroScope', shell),
      heroComposition: $('#rbHeroComposition', shell),
      processedAmount: $('#rbProcessedAmount', shell),
      processedCount: $('#rbProcessedCount', shell),
      processedList: $('#rbProcessedList', shell),
      processedExport: $('#rbProcessedExport', shell),
      invoiceBadge: $('#rbInvoiceBadge', shell),
      moreSheet: $('#rbMoreSheet', shell),
      moreDot: $('#rbMoreDot', shell),
      moreCloud: $('#rbMoreCloud', shell),
      moreInvoice: $('#rbMoreInvoice', shell),
      filterBar: $('#rbFilterBar', shell),
      filterApplicantEl: $('#rbFilterApplicant', shell),
      filterInvoiceEl: $('#rbFilterInvoice', shell),
      filterRiskEl: $('#rbFilterRisk', shell),
      filterStartEl: $('#rbFilterStart', shell),
      filterEndEl: $('#rbFilterEnd', shell),
      filterResult: $('#rbFilterResult', shell),
      batchBar: $('#rbBatchBar', shell),
      batchAll: $('#rbBatchAll', shell),
      batchCount: $('#rbBatchCount', shell),
      batchApprove: $('#rbBatchApprove', shell),
      batchReimburse: $('#rbBatchReimburse', shell),
      invoice: $('#rbInvoiceModal', shell),
      invoiceMeta: $('#rbInvoiceMeta', shell),
      invoiceApplicantEl: $('#rbInvoiceApplicant', shell),
      invoiceStartEl: $('#rbInvoiceStart', shell),
      invoiceEndEl: $('#rbInvoiceEnd', shell),
      invoiceBody: $('#rbInvoiceBody', shell),
      invoicePendingCount: $('#rbInvoicePendingCount', shell),
      invoiceReceivedCount: $('#rbInvoiceReceivedCount', shell),
      statement: $('#rbStatementModal', shell),
      statementMonthEl: $('#rbStatementMonth', shell),
      statementMeta: $('#rbStatementMeta', shell),
      statementBody: $('#rbStatementBody', shell),
      cloudBtn: $('#rbCloudBtn', shell),
      cloudLabel: $('#rbCloudLabel', shell),
      cloudDot: $('#rbCloudDot', shell),
      selfCheckModal: $('#rbSelfCheckModal', shell),
      selfCheckSummary: $('#rbSelfCheckSummary', shell),
      selfCheckList: $('#rbSelfCheckList', shell),
      selfCheckHistory: $('#rbSelfCheckHistory', shell),
      selfCheckDot: $('#rbSelfCheckDot', shell),
      cloud: $('#rbCloudModal', shell),
      cloudMeta: $('#rbCloudMeta', shell),
      cloudStatus: $('#rbCloudStatus', shell),
      cloudEnv: $('#rbCloudEnv', shell),
      cloudAuto: $('#rbCloudAuto', shell),
      cloudLast: $('#rbCloudLast', shell),
      cloudMessage: $('#rbCloudMessage', shell),
      cloudDomain: $('#rbCloudDomain', shell),
      cloudConnectBtn: $('#rbCloudConnectBtn', shell),
      cloudDisconnectBtn: $('#rbCloudDisconnectBtn', shell),
    };
    this.cardRects = new Map();
  }

  _bind() {
    // 看板 / 导出 / 弹层通用动作
    this.root.addEventListener('click', (e) => {
      const actionEl = e.target.closest('[data-rb]');
      if (actionEl) {
        e.preventDefault();
        this.handleAction(actionEl.dataset.rb, actionEl);
        return;
      }
      const preset = e.target.closest('[data-preset]');
      if (preset) {
        e.preventDefault();
        this.applyPreset(preset.dataset.preset);
        return;
      }
      const removeAttach = e.target.closest('[data-remove-attach]');
      if (removeAttach) {
        e.preventDefault();
        this.removeDraftAttachment(removeAttach.dataset.removeAttach, removeAttach.dataset.origin);
        return;
      }
      const downloadAttach = e.target.closest('[data-download-attach]');
      if (downloadAttach) {
        e.preventDefault();
        this.downloadAttachment(downloadAttach.dataset.downloadAttach);
        return;
      }
      const summaryAttach = e.target.closest('[data-summary-attach]');
      if (summaryAttach) {
        e.preventDefault();
        this.openAttachmentPreview(summaryAttach.dataset.taskId, summaryAttach.dataset.attachId);
        return;
      }
      // 点击卡片主体折叠 / 展开
      if (!this.suppressClick) {
        const card = e.target.closest('.rb-card');
        if (card && !e.target.closest('button, a, input, select, textarea')) {
          this.toggleCardById(card.dataset.id);
        }
      }
    });

    this.root.addEventListener('change', (e) => {
      const single = e.target.closest('[data-select-task]');
      if (single) {
        const id = single.dataset.selectTask;
        if (single.checked) this.selectedTaskIds.add(id);
        else this.selectedTaskIds.delete(id);
        this.renderBatchBar();
        return;
      }
      if (e.target === this.el.batchAll) {
        this.selectAllEligible(e.target.checked);
      }
    });

    this.el.viewDate.addEventListener('change', () => {
      if (!this.el.viewDate.value) return;
      this.viewDate = this.el.viewDate.value;
      this.filterStart = this.viewDate;
      this.filterEnd = this.viewDate;
      this.renderAll();
    });

    const rerenderFiltered = () => {
      const before = this.captureCardRects();
      this.renderAll({ fromRects: before });
    };
    this.el.filterApplicantEl.addEventListener('change', () => {
      this.filterApplicant = this.el.filterApplicantEl.value || 'all';
      rerenderFiltered();
    });
    this.el.filterInvoiceEl.addEventListener('change', () => {
      this.filterInvoice = this.el.filterInvoiceEl.value || 'all';
      rerenderFiltered();
    });
    this.el.filterRiskEl.addEventListener('change', () => {
      this.filterRisk = this.el.filterRiskEl.value || 'all';
      rerenderFiltered();
    });
    this.el.filterStartEl.addEventListener('change', () => {
      this.filterStart = this.el.filterStartEl.value || this.viewDate;
      if (this.filterEnd && this.filterStart > this.filterEnd) this.filterEnd = this.filterStart;
      rerenderFiltered();
    });
    this.el.filterEndEl.addEventListener('change', () => {
      this.filterEnd = this.el.filterEndEl.value || this.filterStart || this.viewDate;
      if (this.filterStart && this.filterStart > this.filterEnd) this.filterStart = this.filterEnd;
      rerenderFiltered();
    });

    this.el.invoiceApplicantEl.addEventListener('change', () => {
      this.invoiceFilterApplicant = this.el.invoiceApplicantEl.value || 'all';
      this.renderInvoice();
    });
    this.el.invoiceStartEl.addEventListener('change', () => {
      this.invoiceFilterStart = this.el.invoiceStartEl.value || '';
      this.renderInvoice();
    });
    this.el.invoiceEndEl.addEventListener('change', () => {
      this.invoiceFilterEnd = this.el.invoiceEndEl.value || '';
      this.renderInvoice();
    });
    this.el.statementMonthEl.addEventListener('change', () => {
      this.statementMonth = this.el.statementMonthEl.value || currentMonthValue();
      this.renderStatement();
    });

    this.el.cloudAuto.addEventListener('change', () => {
      this.cloud?.setAutoSync(this.el.cloudAuto.checked);
      this.renderCloudSettings();
    });

    this.el.cloudEnv.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.cloudConnect();
      }
    });

    this.el.exportStart.addEventListener('change', () => {
      this.exportStart = this.el.exportStart.value || monthStartKey();
      this.persistSettings();
      this.renderExportMeta();
    });
    this.el.exportEnd.addEventListener('change', () => {
      this.exportEnd = this.el.exportEnd.value || toDateKey();
      this.persistSettings();
      this.renderExportMeta();
    });

    this.el.drawerScrim.addEventListener('click', () => this.closeDrawer());

    // 表单字段
    this.el.form.addEventListener('input', (e) => this.onFormInput(e));
    this.el.form.addEventListener('change', (e) => this.onFormChange(e));
    this.el.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveDrawer();
    });
    this.el.form.addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-toggle-field]');
      if (toggle) {
        e.preventDefault();
        this.setDraftToggle(toggle.dataset.toggleField, toggle.dataset.toggleValue === 'true');
        return;
      }
      // 附件上传：多点触达兜底
      // 1) 点击透明覆盖的 input 时由浏览器原生打开（不要 preventDefault）
      // 2) 若点击落在拖拽区（部分 WebView 命中异常），主动触发 input.click()
      if (e.target.id === 'rbFileInput') {
        this.onFilePickStart();
        return;
      }
      if (e.target.closest('[data-rb="add-files"]')) {
        const input = $('#rbFileInput', this.el.form);
        if (input) {
          this.onFilePickStart();
          input.click();
        }
        return;
      }
      if (e.target.closest('[data-rb="drawer-close"]')) {
        e.preventDefault();
        this.closeDrawer();
      }
    });
    this.el.form.addEventListener('change', (e) => {
      if (e.target.id === 'rbFileInput') {
        this.addFiles(e.target.files);
        e.target.value = '';
      }
    });
    const drop = this.el.drawerBody;
    drop.addEventListener('dragover', (e) => {
      if (!e.target.closest('.rb-drop')) return;
      e.preventDefault();
      e.target.closest('.rb-drop')?.classList.add('is-dragover');
    });
    drop.addEventListener('dragleave', (e) => {
      e.target.closest('.rb-drop')?.classList.remove('is-dragover');
    });
    drop.addEventListener('drop', (e) => {
      const zone = e.target.closest('.rb-drop');
      if (!zone) return;
      e.preventDefault();
      zone.classList.remove('is-dragover');
      if (e.dataTransfer?.files?.length) this.addFiles(e.dataTransfer.files);
    });

    // 卡片拖拽
    this.root.addEventListener('pointerdown', (e) => this.onCardPointerDown(e));
    document.addEventListener('keydown', (e) => {
      if (!this.openFlag) return;
      if ((e.key === 'Enter' || e.key === ' ') && e.target?.classList?.contains('rb-card')) {
        e.preventDefault();
        this.toggleCardById(e.target.dataset.id);
        return;
      }
      if (e.key !== 'Escape') return;
      if (this.cloudOpen) { this.closeCloudModal(); return; }
      if (this.statementOpen) { this.closeStatement(); return; }
      if (this.invoiceOpen) { this.closeInvoice(); return; }
      if ($('#rbPreviewModal', this.root).classList.contains('is-open')) { this.closePreview(); return; }
      if (this.summaryOpen) { this.closeSummary(); return; }
      if (this.el.confirm.classList.contains('is-open')) { this.closeConfirm(); return; }
      if (this.reportOpen) { this.closeReport(); return; }
      if (this.drawerOpen) { this.closeDrawer(); return; }
      this.close();
    });
  }

  /* ---------------- 打开 / 关闭 ---------------- */

  open() {
    if (this.openFlag) return;
    this.openFlag = true;
    this.closing = false;
    this.viewDate = toDateKey();
    this.filterStart = monthStartKey();
    this.filterEnd = toDateKey();
    this.filterApplicant = 'all';
    this.filterInvoice = 'all';
    this.lastPct = 0;
    this.lastProcessedTotal = -1;
    this.renderAll({ animate: false });
    this.el.shell.scrollTop = 0;
    this.root.classList.add('is-open');
    this.root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-reimburse');
    requestAnimationFrame(() => {
      this.root.classList.add('is-visible');
      this.animatePercentage();
    });
  }

  close() {
    if (!this.openFlag || this.closing) return;
    this.closing = true;
    this.closeDrawer(true);
    this.closeReport(true);
    this.closeStatement(true);
    this.closeSummary(true);
    this.closeInvoice(true);
    this.closeCloudModal(true);
    this.closeConfirm(true);
    this.cancelDrag();
    this.root.classList.remove('is-visible');
    this.root.classList.add('is-closing');
    setTimeout(() => {
      this.root.classList.remove('is-open', 'is-closing');
      this.root.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('is-reimburse');
      this.openFlag = false;
      this.closing = false;
      this.onClose();
    }, 420);
  }

  isOpen() { return this.openFlag; }

  openMore() {
    if (!this.el.moreSheet) return;
    this.el.moreSheet.classList.add('is-open');
    this.el.moreSheet.setAttribute('aria-hidden', 'false');
  }

  closeMore() {
    if (!this.el.moreSheet) return;
    this.el.moreSheet.classList.remove('is-open');
    this.el.moreSheet.setAttribute('aria-hidden', 'true');
  }

  handleAction(action, el) {
    switch (action) {
      case 'close': this.closeMore(); this.close(); break;
      case 'more': this.openMore(); break;
      case 'more-close': this.closeMore(); break;
      case 'new': this.openDrawer(); break;
      case 'prev-day':
        this.viewDate = addDays(this.viewDate, -1);
        this.filterStart = this.viewDate;
        this.filterEnd = this.viewDate;
        this.renderAll();
        break;
      case 'next-day':
        this.viewDate = addDays(this.viewDate, 1);
        this.filterStart = this.viewDate;
        this.filterEnd = this.viewDate;
        this.renderAll();
        break;
      case 'today':
        this.viewDate = toDateKey();
        this.filterStart = this.viewDate;
        this.filterEnd = this.viewDate;
        this.renderAll();
        break;
      case 'filter-today':
        this.viewDate = toDateKey();
        this.filterStart = this.viewDate;
        this.filterEnd = this.viewDate;
        this.renderAll();
        break;
      case 'filter-month':
        this.filterStart = monthStartKey();
        this.filterEnd = toDateKey();
        this.renderAll();
        break;
      case 'filter-reset':
        this.filterApplicant = 'all';
        this.filterInvoice = 'all';
        this.filterRisk = 'all';
        this.filterStart = monthStartKey();
        this.filterEnd = toDateKey();
        this.renderAll();
        break;
      case 'toggle-card': this.toggleCardById(el.dataset.id); break;
      case 'edit-task': this.openDrawer(el.dataset.id); break;
      case 'delete-task': this.openDeleteConfirm(el.dataset.id); break;
      case 'auth-approve': this.authAction(el.dataset.id, 'approve'); break;
      case 'auth-reject': this.authAction(el.dataset.id, 'reject'); break;
      case 'auth-reimburse': this.authAction(el.dataset.id, 'reimburse'); break;
      case 'auth-cancel': this.authAction(el.dataset.id, 'cancel'); break;
      case 'auth-reassign': this.authAction(el.dataset.id, 'reassign'); break;
      case 'batch-approve': this.batchApproveSelected(); break;
      case 'batch-reimburse': this.batchReimburseSelected(); break;
      case 'batch-clear': this.clearSelection(); break;
      case 'risk-confirm': this.confirmRisk(el.dataset.id); break;
      case 'risk-ignore': this.ignoreRisk(el.dataset.id); break;
      case 'risk-manual': this.manualRisk(el.dataset.id); break;
      case 'preview-attach': this.openAttachmentPreview(el.dataset.id, el.dataset.attachId); break;
      case 'drawer-close': this.closeDrawer(); break;
      case 'report': this.openReport(); break;
      case 'report-close': this.closeReport(); break;
      case 'report-export': this.exportExcel(true); break;
      case 'statement': this.openStatement(); break;
      case 'statement-close': this.closeStatement(); break;
      case 'statement-export': this.exportStatement(); break;
      case 'cloud': this.closeMore(); this.openCloudModal(); break;
      case 'selfcheck': this.closeMore(); this.openSelfCheck(); break;
      case 'selfcheck-close':
        this.el.selfCheckModal?.classList.remove('is-open');
        this.el.selfCheckModal?.setAttribute('aria-hidden', 'true');
        break;
      case 'selfcheck-run': this.runSelfCheck(true); break;
      case 'selfcheck-export': downloadLog(this._selfCheckLog || loadLogs()[0] || null); break;
      case 'cloud-close': this.closeCloudModal(); break;
      case 'cloud-connect': this.cloudConnect(); break;
      case 'cloud-disconnect': this.cloudDisconnect(); break;
      case 'cloud-upload': this.cloudUpload(); break;
      case 'cloud-download': this.cloudDownload(); break;
      case 'cloud-attachments': this.cloudSyncAttachments(); break;
      case 'processed-export': this.exportProcessed(); break;
      case 'invoice': this.closeMore(); this.openInvoice(); break;
      case 'invoice-close': this.closeInvoice(); break;
      case 'invoice-tab':
        this.invoiceTab = el.dataset.tab === 'received' ? 'received' : 'pending';
        $$('.rb-invoice-tab', this.root).forEach((b) => b.classList.toggle('is-active', b.dataset.tab === this.invoiceTab));
        this.renderInvoice();
        break;
      case 'invoice-reset':
        this.invoiceFilterApplicant = 'all';
        this.invoiceFilterStart = '';
        this.invoiceFilterEnd = '';
        this.renderInvoice();
        break;
      case 'invoice-mark': this.markInvoiceReceived(el.dataset.id); break;
      case 'export': this.exportExcel(false); break;
      case 'summary': this.openSummary(); break;
      case 'summary-close': this.closeSummary(); break;
      case 'folder': this.folderAction(); break;
      case 'confirm-cancel': this.closeConfirm(); break;
      case 'confirm-delete': this.confirmDelete(); break;
      case 'preview-close': this.closePreview(); break;
      case 'remove-attach': break;
      default: break;
    }
  }

  /* ---------------- 渲染：整体 ---------------- */

  isDefaultRange() {
    return this.filterStart === monthStartKey() && this.filterEnd === toDateKey();
  }

  filtersActive() {
    if (this.filterApplicant !== 'all' || this.filterInvoice !== 'all' || this.filterRisk !== 'all') return true;
    // 默认视图为“本月”；单日视图（今日/历史日报）也不标记为筛选
    if (this.filterStart === this.filterEnd) return this.filterStart !== this.viewDate;
    return !this.isDefaultRange();
  }

  scopeLabel() {
    const today = toDateKey();
    if (this.filterStart === this.filterEnd) {
      return this.filterStart === today ? '今日' : `${this.filterStart}`;
    }
    if (this.filterStart === monthStartKey() && this.filterEnd === today) return '本月';
    return '筛选范围';
  }

  dayTasks() {
    return this.tasks.filter((t) => {
      const key = dateKeyOf(t.appliedAt);
      if (this.filterStart && key < this.filterStart) return false;
      if (this.filterEnd && key > this.filterEnd) return false;
      if (this.filterApplicant !== 'all' && t.applicant !== this.filterApplicant) return false;
      if (this.filterInvoice === 'yes' && !t.hasInvoice) return false;
      if (this.filterInvoice === 'no' && t.hasInvoice) return false;
      const riskLevel = t.riskReview === 'ignored' ? '' : (t.riskLevel || '');
      if (this.filterRisk === 'flag' && !['risk', 'pending', 'unrecognized'].includes(riskLevel)) return false;
      if (this.filterRisk !== 'all' && this.filterRisk !== 'flag' && riskLevel !== this.filterRisk) return false;
      return true;
    });
  }

  tasksByStatus(status) {
    return this.dayTasks()
      .filter((t) => t.status === status)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  captureCardRects() {
    const map = new Map();
    $$('.rb-card', this.root).forEach((card) => {
      map.set(card.dataset.id, card.getBoundingClientRect());
    });
    return map;
  }

  renderAll({ animate = false, fromRects = null } = {}) {
    const previous = fromRects || (animate ? this.captureCardRects() : new Map());
    this.el.viewDate.value = this.viewDate;
    const scope = this.scopeLabel();
    this.el.dayKicker.textContent = this.filtersActive()
      ? (scope === '今日' ? '今天 / TODAY' : '筛选范围 / RANGE')
      : (this.isDefaultRange()
        ? '本月 / MONTH'
        : (this.viewDate === toDateKey() ? '今天 / TODAY' : '历史日报 / ARCHIVE'));
    this.renderFilters();
    this.renderCards(previous);
    this.renderBatchBar();
    this.renderStats();
    this.renderProcessed();
    this.renderInvoiceBadge();
    this.renderExportMeta();
    this.renderFolderStatus();
    if (animate) this.animateNewCards();
  }

  renderFilters() {
    const names = [...new Set(this.tasks.map((t) => t.applicant).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'zh-CN'));
    if (this.filterApplicant !== 'all' && !names.includes(this.filterApplicant)) {
      this.filterApplicant = 'all';
    }
    const namesSig = names.join('\u0001');
    if (namesSig !== this._filterNamesSig) {
      this._filterNamesSig = namesSig;
      this.el.filterApplicantEl.innerHTML = [
        '<option value="all">全部申请人</option>',
        ...names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`),
      ].join('');
    }
    this.el.filterApplicantEl.value = this.filterApplicant;
    this.el.filterInvoiceEl.value = this.filterInvoice;
    this.el.filterRiskEl.value = this.filterRisk;
    this.el.filterStartEl.value = this.filterStart;
    this.el.filterEndEl.value = this.filterEnd;
    const tasks = this.dayTasks();
    const total = tasks.reduce((s, t) => s + t.amount, 0);
    this.el.filterResult.innerHTML = tasks.length
      ? `${this.filterStart}${this.filterStart === this.filterEnd ? '' : ' 至 ' + this.filterEnd} · <b>${tasks.length}</b> 笔 · ¥${money(total)}`
      : `${this.filterStart}${this.filterStart === this.filterEnd ? '' : ' 至 ' + this.filterEnd} · 无匹配记录`;
    this.el.filterBar?.classList.toggle('is-filtered', this.filtersActive());
  }

  renderProcessed() {
    const today = toDateKey();
    const aliveIds = new Set(this.tasks.map((t) => t.id));
    const events = this.processedEvents
      // 🔧 报销已被删除的，不再计入当日已处理金额
      .filter((e) => e.eventDate === today && aliveIds.has(e.taskId))
      .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
    const total = events.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    this.el.processedAmount.textContent = `¥${money(total)}`;
    this.el.processedCount.textContent = `${events.length} 笔 · 待报销 → 已报销`;
    this.el.processedList.innerHTML = events.length
      ? events.slice(0, 4).map((e) => `
          <span class="rb-processed-chip">
            <em>${localTimeFromIso(e.timestamp)}</em>
            <b>${esc(e.applicant || '未填写')}</b>
            <i>¥${money(e.amount)}</i>
          </span>`).join('')
      : '<span class="rb-processed-empty">今天还没有「待报销 → 已报销」的流转记录</span>';
    this.el.processedExport.title = `导出 ${currentMonthValue()} 每日已处理待报销金额汇总`;
    if (this.lastProcessedTotal >= 0 && Math.abs(total - this.lastProcessedTotal) > 0.001) {
      this.el.processedAmount.classList.remove('is-bump');
      void this.el.processedAmount.offsetWidth;
      this.el.processedAmount.classList.add('is-bump');
    }
    this.lastProcessedTotal = total;
  }

  invoicePendingTasks() {
    return this.tasks.filter((t) => t.status === 'reimbursed' && t.hasInvoice && !t.invoiceReceived);
  }

  invoiceReceivedTasks() {
    return this.tasks.filter((t) => t.status === 'reimbursed' && t.hasInvoice && t.invoiceReceived);
  }

  renderInvoiceBadge() {
    if (!this.el.invoiceBadge) return;
    const pending = this.invoicePendingTasks().length;
    this.el.invoiceBadge.textContent = String(pending);
    this.el.invoiceBadge.classList.toggle('is-zero', pending === 0);
    if (this.el.moreInvoice) this.el.moreInvoice.textContent = pending === 0 ? '暂无待办' : `${pending} 笔待处理`;
    if (this.el.moreDot) this.el.moreDot.hidden = pending === 0;
    if (this.invoiceOpen) this.renderInvoice();
  }

  toggleCardById(id) {
    const task = this.tasks.find((t) => t.id === id);
    const card = $(`.rb-card[data-id="${CSS.escape(id)}"]`, this.root);
    if (!task || !card) return;
    task.collapsed = !task.collapsed;
    this.persistTasks();
    card.classList.toggle('is-collapsed', task.collapsed);
    card.setAttribute('aria-expanded', String(!task.collapsed));
    const btn = $('.rb-card-toggle', card);
    if (btn) btn.setAttribute('aria-label', task.collapsed ? '展开报销详情' : '折叠报销详情');
    if (task.collapsed) {
      card.animate?.(
        [{ boxShadow: '0 0 0 1px rgba(217,255,67,0.18)' }, { boxShadow: '0 0 0 1px rgba(217,255,67,0)' }],
        { duration: 420, easing: 'ease-out' }
      );
    }
  }

  // 只重绘单张卡片（金额核对回写等局部更新），避免整块看板重排
  refreshCard(taskId) {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const card = $(`.rb-card[data-id="${CSS.escape(taskId)}"]`, this.root);
    if (!card) return;
    card.outerHTML = this.cardHtml({ ...task, collapsed: card.classList.contains('is-collapsed') });
  }

  // 卡片内容签名：列内数据未变时跳过 innerHTML 重建
  cardSig(task) {
    const atts = (task.attachments || []).map((a) => `${a.id}:${a.name}:${a.size}:${a.cloudFileId ? 1 : 0}`).join(',');
    const ocr = (task.ocrItems || []).map((o) => `${o.attachmentId}:${o.status}:${o.amount}`).join(',');
    return [
      task.id, task.amount, task.applicant, task.department, task.category, task.appliedAt,
      task.content, task.hasInvoice ? 1 : 0, task.highValuePart ? 1 : 0, task.serverStatus,
      task.legacyUnclaimed ? 1 : 0, task.riskLevel, task.riskReview, task.riskAmount,
      task.riskReason, task.riskSource, task.collapsed ? 1 : 0,
      this.selectedTaskIds.has(task.id) ? 1 : 0, atts, ocr,
    ].join('~');
  }

  renderCards(previousRects = new Map()) {
    this._cardSigs = this._cardSigs || {};
    for (const status of STATUS_LIST) {
      const list = $(`[data-cards="${status.id}"]`, this.root);
      const empty = $(`[data-empty="${status.id}"]`, this.root);
      const tasks = this.tasksByStatus(status.id);
      $(`[data-count="${status.id}"]`, this.root).textContent = String(tasks.length);
      $(`[data-sum="${status.id}"]`, this.root).textContent = `¥${money(tasks.reduce((s, t) => s + t.amount, 0))}`;
      const sig = tasks.map((t) => this.cardSig(t)).join('\n');
      if (sig !== this._cardSigs[status.id]) {
        this._cardSigs[status.id] = sig;
        list.innerHTML = tasks.map((t) => this.cardHtml(t)).join('');
      }
      empty.classList.toggle('is-visible', tasks.length === 0);
      const emptyLabel = empty.querySelector('span');
      if (emptyLabel) {
        emptyLabel.textContent = this.filtersActive()
          ? '没有符合筛选条件的记录'
          : status.id === 'pending'
            ? '今天还没有待报销申请'
            : status.id === 'reimbursed'
              ? '还没有已报销记录'
              : '还没有补充附件的记录';
      }
    }
    // FLIP 布局动画
    if (previousRects.size) {
      requestAnimationFrame(() => {
        $$('.rb-card', this.root).forEach((card) => {
          const before = previousRects.get(card.dataset.id);
          if (!before) return;
          const after = card.getBoundingClientRect();
          const dx = before.left - after.left;
          const dy = before.top - after.top;
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            card.animate(
              [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0,0)' }],
              { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)' }
            );
          }
        });
      });
    }
  }

  renderStats() {
    const tasks = this.dayTasks();
    const count = tasks.length;
    const sum = (arr) => arr.reduce((s, t) => s + t.amount, 0);
    const pending = tasks.filter((t) => t.status === 'pending');
    const reimbursed = tasks.filter((t) => t.status === 'reimbursed');
    const supplemented = tasks.filter((t) => t.status === 'supplemented');
    const totalAmount = sum(tasks);
    const pendingAmount = sum(pending);
    const reimbursedAmount = sum(reimbursed);
    const supplementAmount = sum(supplemented);
    const pct = totalAmount > 0 ? (pendingAmount / totalAmount) * 100 : 0;
    this.lastPct = pct;
    const scope = this.scopeLabel();
    this.el.heroEyebrow.textContent = `${scope}未完成报销 / UNFINISHED`;
    this.el.heroScope.textContent = `待报销金额 / ${scope}总金额`;
    this.el.heroComposition.textContent = `${scope}报销构成`;
    this.el.pct.textContent = pct.toFixed(1);
    this.el.heroCount.textContent = String(count);
    const invoiceCount = tasks.filter((t) => t.hasInvoice).length;
    this.el.heroInvoice.textContent = count ? `${Math.round(invoiceCount / count * 100)}%` : '0%';
    this.el.heroHigh.textContent = String(tasks.filter((t) => t.highValuePart).length);
    this.el.heroFiles.textContent = String(tasks.reduce((s, t) => s + t.attachments.length, 0));
    this.el.heroTotal.textContent = `¥${money(totalAmount)}`;
    this.el.legend.innerHTML = STATUS_LIST.map((s) => {
      const arr = tasks.filter((t) => t.status === s.id);
      return `<span class="rb-legend-item"><i class="rb-legend-dot rb-legend-dot--${s.id}"></i><b>${s.label}</b><em>${arr.length} 笔</em><strong>¥${money(sum(arr))}</strong></span>`;
    }).join('');
    const segAmounts = { pending: pendingAmount, reimbursed: reimbursedAmount, supplemented: supplementAmount };
    STATUS_LIST.forEach((s) => {
      const seg = $(`[data-seg="${s.id}"]`, this.root);
      if (!seg) return;
      const value = segAmounts[s.id];
      seg.style.flexGrow = String(value > 0 ? value : 0);
      seg.style.minWidth = value > 0 ? '3px' : '0';
      seg.classList.toggle('is-zero', value <= 0);
    });
    this.el.totalPending.textContent = `¥${money(pendingAmount)}`;
    this.el.totalReimbursed.textContent = `¥${money(reimbursedAmount)}`;
    this.el.totalSupplemented.textContent = `¥${money(supplementAmount)}`;
    this.animatePercentage();
  }

  animatePercentage() {
    const target = Number(this.lastPct) || 0;
    const start = Number(this.el.pct.textContent) || 0;
    if (Math.abs(target - start) < 0.05) {
      this.el.pct.textContent = target.toFixed(1);
      return;
    }
    const t0 = performance.now();
    const dur = 520;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      this.el.pct.textContent = (start + (target - start) * eased).toFixed(1);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  animateNewCards() {
    $$('.rb-card', this.root).forEach((card) => {
      if (!card.dataset.justRendered) {
        card.dataset.justRendered = '1';
        card.animate(
          [{ opacity: 0, transform: 'translateY(10px) scale(.985)' }, { opacity: 1, transform: 'none' }],
          { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' }
        );
      }
    });
  }

  // 可查看全部报销的账号（管理员 + 甘文康 / 李古月，服务端下发 viewAll）
  canViewAll() {
    const u = window.__AUTH_USER__;
    return !!(u && (u.role === 'admin' || u.viewAll));
  }

  // 是否为当前登录人自己的申请：优先用账号 UID，旧数据回退到姓名
  isOwnTask(task) {
    const u = window.__AUTH_USER__;
    if (!u) return true;
    if (task?.applicantUid && u.uid) return task.applicantUid === u.uid;
    return !!(task?.applicant && u.name && task.applicant === u.name);
  }

  cardHtml(task) {
    const files = task.attachments.length;
    const high = task.highValuePart;
    const invoice = task.hasInvoice;
    const cleanContent = esc(task.content).slice(0, 150);
    const collapsed = !!task.collapsed;
    const isAdmin = !!(window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin');
    const isOwn = this.isOwnTask(task);
    const ignoredRisk = task.riskReview === 'ignored';
    const riskLevel = ignoredRisk ? '' : (task.riskLevel || '');
    const riskMeta = RISK_META[riskLevel];
    const riskDiff = task.riskAmount != null ? Math.abs(Number(task.amount) - Number(task.riskAmount)) : null;
    const hasAttachments = files > 0;
    const hasImageAttachment = (task.attachments || []).some(isImageAttachment);
    // 管理员始终能看到金额核对状态：一致 / 待核对 / 不符 / 未识别 / 未核对 / 已忽略 / 无附件
    const riskBadge = riskMeta
      ? `<span class="rb-badge rb-badge--${riskMeta.cls}">${riskMeta.label}</span>`
      : isAdmin && hasAttachments
        ? `<span class="rb-badge rb-badge--warn">${ignoredRisk ? '已忽略核对' : '金额未核对'}</span>`
        : isAdmin
          ? '<span class="rb-badge rb-badge--unknown">无附件</span>'
          : '';
    const riskPanelLevel = riskLevel || (ignoredRisk ? 'ignored' : 'unchecked');
    const riskPanelTitle = riskMeta?.label || (ignoredRisk ? '已忽略核对' : '金额未核对');
    const riskDefaultReason = ignoredRisk
      ? '管理员已忽略该笔金额核对。'
      : hasImageAttachment
        ? '附件金额尚未完成自动识别，可补录凭证金额后重新比对。'
        : '附件不是可识别的图片（如 PDF/表格），请管理员补录凭证金额。';
    const riskReasonText = ignoredRisk
      ? riskDefaultReason
      : `${task.riskReason || riskDefaultReason}${task.riskSource === 'manual' ? ' · 人工补录' : ''}${task.riskReview === 'confirmed' ? ' · 已确认' : ''}`;
    const showRiskPanel = isAdmin ? hasAttachments : (riskMeta && riskLevel !== 'match');
    const canSelect = isAdmin && task.status === 'pending' && ['submitted', 'approved'].includes(task.serverStatus);
    // 管理员可编辑任意记录；成员/查询账号只能编辑自己的草稿与已提交待审批的申请
    const canEditTask = isAdmin || (isOwn && (!task.serverStatus || ['draft', 'submitted'].includes(task.serverStatus)));
    const canDeleteTask = isAdmin || (isOwn && (!task.serverStatus || task.serverStatus === 'draft'));
    const selected = this.selectedTaskIds.has(task.id);
    return `
      <article class="rb-card rb-card--${task.status} ${collapsed ? 'is-collapsed' : ''} ${selected ? 'is-selected' : ''}" data-id="${esc(task.id)}" data-card-id="${esc(task.id)}" tabindex="0" aria-expanded="${!collapsed}" aria-label="${esc(task.applicant)} ${esc(task.department)} ${money(task.amount)}，点击${collapsed ? '展开' : '折叠'}详情">
        <div class="rb-card-glow"></div>
        <header class="rb-card-top">
          ${canSelect ? `<input type="checkbox" class="rb-card-check" data-select-task="${esc(task.id)}" ${selected ? 'checked' : ''} aria-label="选择 ${esc(task.applicant)} 的报销" />` : ''}
          <div class="rb-card-person">
            <span class="rb-avatar">${esc(task.applicant.slice(0, 1) || '?')}</span>
            <div>
              <b>${esc(task.applicant || '未填写')}</b>
              <span>${esc(task.department)} · ${esc(task.category)}</span>
            </div>
          </div>
          <div class="rb-card-amount">¥${money(task.amount)}</div>
          <button type="button" class="rb-drag-handle" data-drag-handle aria-label="拖拽排序">${ICON.grip}</button>
        </header>
        <div class="rb-card-body">
          <div class="rb-card-body-inner">
            <p class="rb-card-content">${cleanContent || '未填写报销内容'}</p>
            <div class="rb-card-badges">
              <span class="rb-badge ${invoice ? 'rb-badge--ok' : 'rb-badge--warn'}">${invoice ? '有发票' : '无发票'}</span>
              ${high ? `<span class="rb-badge rb-badge--high">高额配件成本属性</span>` : ''}
              ${files ? `<span class="rb-badge rb-badge--file">${ICON.paperclip}<span>附件 ${files}</span></span>` : ''}
              ${riskBadge}
              ${task.serverStatus === 'submitted' ? '<span class="rb-badge rb-badge--warn">待审批</span>' : ''}
              ${task.serverStatus === 'approved' ? '<span class="rb-badge rb-badge--ok">待报销</span>' : ''}
              ${task.legacyUnclaimed ? '<span class="rb-badge rb-badge--high">历史待认领</span>' : ''}
            </div>
            ${high ? `<div class="rb-high-note">跨月：${task.crossMonth ? '是' : '否'} · 备货成本：${task.stockingCost ? '是' : '否'}</div>` : ''}
            ${files ? `
              <div class="rb-card-files">
                <div class="rb-card-files-head"><span>附件凭证</span><span>点击查看核对</span></div>
                ${task.attachments.map((a) => {
                  const ocr = (task.ocrItems || []).find((o) => o.attachmentId === a.id);
                  const ocrText = ocr
                    ? ` · 识别 ${ocr.status === 'recognized' && ocr.amount != null ? `¥${money(ocr.amount)}` : '未识别'}`
                    : '';
                  return `<button type="button" class="rb-card-file" data-rb="preview-attach" data-id="${esc(task.id)}" data-attach-id="${esc(a.id)}" title="查看附件 ${esc(a.name)}">
                    <span class="rb-card-file-icon">${isImageAttachment(a) ? ICON.image : ICON.file}</span>
                    <span class="rb-card-file-copy">
                      <b>${esc(a.name || '附件')}</b>
                      <em>${formatBytes(a.size)}${a.cloudFileId ? ' · 云端' : ' · 本地'}${ocrText}</em>
                    </span>
                    <span class="rb-card-file-open">查看</span>
                  </button>`;
                }).join('')}
              </div>` : ''}
            ${showRiskPanel ? `
              <div class="rb-risk-panel rb-risk-panel--${riskPanelLevel}">
                <div class="rb-risk-line">
                  <b>${riskPanelTitle}</b>
                  <span>申报 ¥${money(task.amount)} · 附件识别 ${task.riskAmount != null ? `¥${money(task.riskAmount)}` : '—'}${riskDiff != null ? ` · 差额 ¥${money(riskDiff)}` : ''}</span>
                </div>
                <div class="rb-risk-reason">${esc(riskReasonText)}</div>
                ${task.ocrItems?.length ? `<div class="rb-risk-items">${task.ocrItems.map((o) => `<span>${esc(o.name || '附件')}：${o.status === 'recognized' && o.amount != null ? `¥${money(o.amount)}` : '未识别'}</span>`).join('')}</div>` : ''}
                ${isAdmin ? `<div class="rb-risk-actions">
                  ${riskLevel && task.riskReview !== 'confirmed' ? `<button type="button" class="rb-risk-btn" data-rb="risk-confirm" data-id="${esc(task.id)}">确认无误</button>` : ''}
                  <button type="button" class="rb-risk-btn" data-rb="risk-manual" data-id="${esc(task.id)}">${ignoredRisk ? '重新补录' : '补录金额'}</button>
                  ${riskLevel && !ignoredRisk && riskLevel !== 'match' ? `<button type="button" class="rb-risk-btn ghost" data-rb="risk-ignore" data-id="${esc(task.id)}">忽略</button>` : ''}
                </div>` : ''}
              </div>` : ''}
          </div>
        </div>
        <footer class="rb-card-foot">
          <span class="rb-card-time">${ICON.invoice}<span>${formatDateTime(task.appliedAt)}</span></span>
          <div class="rb-card-actions">
            ${window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin' && task.serverStatus === 'submitted'
              ? `<button type="button" class="rb-card-action" data-rb="auth-approve" data-id="${esc(task.id)}" title="通过审批" style="padding:2px 8px;font-size:12px;width:auto">通过</button>
                 <button type="button" class="rb-card-action" data-rb="auth-reject" data-id="${esc(task.id)}" title="驳回" style="padding:2px 8px;font-size:12px;width:auto">驳回</button>` : ''}
            ${window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin' && task.serverStatus === 'approved'
              ? `<button type="button" class="rb-card-action" data-rb="auth-reimburse" data-id="${esc(task.id)}" title="标记已报销" style="padding:2px 8px;font-size:12px;width:auto">标记已报销</button>` : ''}
            ${window.__AUTH_USER__ && window.__AUTH_USER__.role !== 'admin' && isOwn && task.serverStatus === 'submitted'
              ? `<button type="button" class="rb-card-action" data-rb="auth-cancel" data-id="${esc(task.id)}" title="撤销申请" style="padding:2px 8px;font-size:12px;width:auto">撤销</button>` : ''}
            ${window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin' && task.legacyUnclaimed
              ? `<button type="button" class="rb-card-action" data-rb="auth-reassign" data-id="${esc(task.id)}" title="认领归属" style="padding:2px 8px;font-size:12px;width:auto">认领</button>` : ''}
            <button type="button" class="rb-card-action rb-card-toggle" data-rb="toggle-card" data-id="${esc(task.id)}" aria-label="${collapsed ? '展开报销详情' : '折叠报销详情'}" title="${collapsed ? '展开' : '折叠'}">${ICON.chevronDown}</button>
            ${canEditTask
              ? `<button type="button" class="rb-card-action" data-rb="edit-task" data-id="${esc(task.id)}" aria-label="编辑此报销">${ICON.edit}</button>` : ''}
            ${canDeleteTask
              ? `<button type="button" class="rb-card-action danger" data-rb="delete-task" data-id="${esc(task.id)}" aria-label="删除此报销">${ICON.trash}</button>` : ''}
          </div>
        </footer>
      </article>
    `;
  }

  /* ---------------- 导出时间范围 ---------------- */

  renderExportMeta() {
    this.el.exportStart.value = this.exportStart;
    this.el.exportEnd.value = this.exportEnd;
    const tasks = this.tasks.filter((t) => inRange(t, this.exportStart, this.exportEnd));
    const total = tasks.reduce((s, t) => s + t.amount, 0);
    this.el.exportHint.textContent = `${tasks.length} 笔 · ¥${money(total)}`;
    $$('.rb-presets [data-preset]', this.root).forEach((b) => b.classList.remove('is-active'));
    const today = toDateKey();
    if (this.exportStart === today && this.exportEnd === today) $('[data-preset="today"]', this.root)?.classList.add('is-active');
    else if (this.exportStart === weekStartKey() && this.exportEnd === today) $('[data-preset="week"]', this.root)?.classList.add('is-active');
    else if (this.exportStart === monthStartKey() && this.exportEnd === today) $('[data-preset="month"]', this.root)?.classList.add('is-active');
    const allDates = this.tasks.map((t) => dateKeyOf(t.appliedAt)).sort();
    if (allDates.length && this.exportStart === allDates[0] && this.exportEnd === allDates[allDates.length - 1]) {
      $('[data-preset="all"]', this.root)?.classList.add('is-active');
    }
  }

  applyPreset(preset) {
    const today = toDateKey();
    if (preset === 'today') {
      this.exportStart = today;
      this.exportEnd = today;
    } else if (preset === 'week') {
      this.exportStart = weekStartKey();
      this.exportEnd = today;
    } else if (preset === 'month') {
      this.exportStart = monthStartKey();
      this.exportEnd = today;
    } else if (preset === 'all') {
      const dates = this.tasks.map((t) => dateKeyOf(t.appliedAt)).sort();
      this.exportStart = dates[0] || today;
      this.exportEnd = dates[dates.length - 1] || today;
    }
    this.persistSettings();
    this.renderExportMeta();
  }

  ensureValidRange() {
    if (!this.exportStart || !this.exportEnd) {
      this.toast('请选择完整的时间范围', '导出与统计需要开始日期和结束日期。');
      return false;
    }
    if (this.exportStart > this.exportEnd) {
      this.toast('时间范围不正确', '开始日期不能晚于结束日期。');
      return false;
    }
    return true;
  }

  rangeTasks() {
    return this.tasks
      .filter((t) => inRange(t, this.exportStart, this.exportEnd))
      .sort((a, b) => String(a.appliedAt).localeCompare(String(b.appliedAt)));
  }

  /* ---------------- 新增 / 编辑表单 ---------------- */

  openDrawer(taskId = null) {
    const editing = !!taskId;
    this.drawerMode = editing ? 'edit' : 'create';
    this.editingId = editing ? taskId : null;
    this.draftRemoved = new Set();
    this.revokeDraftPreviews();
    this.draftNewFiles = [];
    if (editing) {
      const task = this.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const authUser = window.__AUTH_USER__;
      if (authUser && authUser.role !== 'admin' && !this.isOwnTask(task)) {
        this.toast('不能编辑', '只能编辑自己的报销申请。', 'error');
        return;
      }
      this.draft = JSON.parse(JSON.stringify(task));
      this.draftExisting = this.draft.attachments.map((a) => ({ ...a }));
      this.draft.attachments = [];
    } else {
      const now = new Date();
      const time = nowTimeValue();
      const authUser = window.__AUTH_USER__;
      const allowedDepts = allowedDepartmentsFor(authUser);
      const department = allowedDepts[0] || DEPARTMENTS[0];
      const allowedCats = allowedCategoriesFor(authUser, department);
      this.draft = {
        id: uid('GW-RB'),
        applicant: (authUser && authUser.role !== 'admin' && authUser.name) ? authUser.name : '',
        amount: '',
        department,
        category: allowedCats[0] || categoriesFor(department)[0],
        appliedAt: `${this.viewDate}T${time}`,
        hasInvoice: false,
        content: '',
        status: 'pending',
        highValuePart: false,
        crossMonth: null,
        stockingCost: null,
        attachments: [],
      };
      this.draftExisting = [];
    }
    this.drawerOpen = true;
    this.el.drawerTitle.textContent = editing ? '编辑报销申请' : '新增报销申请';
    this.el.drawerKicker.textContent = editing ? 'EDIT / 编辑' : 'NEW / 新建';
    this.el.drawerBody.innerHTML = this.drawerHtml();
    this.el.drawer.classList.add('is-open');
    this.el.drawer.setAttribute('aria-hidden', 'false');
    this.el.drawerScrim.classList.add('is-open');
    document.body.classList.add('is-reimburse-drawer');
    this.renderDrawerAttachments();
    this.updateHighValueSection();
    setTimeout(() => $('#rbApplicant', this.el.form)?.focus(), 260);
  }

  closeDrawer(immediate = false) {
    if (!this.drawerOpen) return;
    this.drawerOpen = false;
    this.el.drawer.classList.remove('is-open');
    this.el.drawer.setAttribute('aria-hidden', 'true');
    this.el.drawerScrim.classList.remove('is-open');
    document.body.classList.remove('is-reimburse-drawer');
    this.revokeDraftPreviews();
    this.draftNewFiles = [];
    if (!immediate) this.draft = null;
  }

  drawerHtml() {
    const d = this.draft;
    const authUser = window.__AUTH_USER__;
    const authLocked = !!authUser;
    const allowedDepts = allowedDepartmentsFor(authUser);
    const restricted = !!applyLimitFor(authUser);
    const editingHistorical = !!(this.editingId && !allowedDepts.includes(d.department));
    const deptList = allowedDepts.includes(d.department) ? allowedDepts : [d.department, ...allowedDepts];
    const deptOptions = deptList.map((x) => `<option value="${esc(x)}" ${d.department === x ? 'selected' : ''}>${esc(x)}</option>`).join('');
    let cats;
    if (editingHistorical) {
      cats = [d.category];
    } else {
      cats = allowedCategoriesFor(authUser, d.department);
      if (!cats.length) cats = categoriesFor(d.department);
      if (!cats.includes(d.category)) d.category = cats[0];
    }
    const catOptions = cats.map((x) => `<option value="${esc(x)}" ${d.category === x ? 'selected' : ''}>${esc(x)}</option>`).join('');
    const statusOptions = STATUS_LIST.map((s) => `<option value="${s.id}" ${d.status === s.id ? 'selected' : ''}>${s.label}</option>`).join('');
    const memberLocked = !!(authUser && authUser.role !== 'admin');
    const applicantValue = memberLocked ? (authUser.name || '') : d.applicant;
    const accountNames = (this.cloud?.users || [])
      .filter((u) => u.status === 'active')
      .map((u) => u.name);
    const employeeList = [...new Set([...accountNames, ...EMPLOYEE_NAMES, ...this.tasks.map((t) => t.applicant)])].filter(Boolean);
    const deptLocked = restricted && deptList.length <= 1;
    const limitHint = restricted ? applyLimitHint(authUser) + (editingHistorical ? ' 当前记录为历史分类，仅可保持原值。' : '') : '';
    return `
      ${limitHint ? `<div class="rb-limit-note">${esc(limitHint)}</div>` : ''}
      <div class="rb-form-grid">
        <label class="rb-field">
          <span>报销人员 <em>APPLICANT</em></span>
          <input id="rbApplicant" name="applicant" value="${esc(applicantValue)}" placeholder="输入姓名" list="rbEmployeeList" autocomplete="off" ${memberLocked ? 'readonly' : ''} />
          <datalist id="rbEmployeeList">${employeeList.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
        </label>
        <label class="rb-field">
          <span>金额 <em>AMOUNT</em></span>
          <div class="rb-amount-input"><i>¥</i><input id="rbAmount" name="amount" type="number" min="0" step="0.01" value="${d.amount === '' ? '' : Number(d.amount).toFixed(2)}" placeholder="0.00" /></div>
        </label>
        <label class="rb-field">
          <span>部门 <em>DEPARTMENT</em></span>
          <select id="rbDepartment" name="department" ${deptLocked ? 'disabled title="当前账号只可申请该部门"' : ''}>${deptOptions}</select>
        </label>
        <label class="rb-field">
          <span>报销分类 <em>CATEGORY</em></span>
          <select id="rbCategory" name="category">${catOptions}</select>
        </label>
        <label class="rb-field">
          <span>申请时间 <em>APPLIED AT</em></span>
          <input id="rbAppliedAt" name="appliedAt" type="datetime-local" value="${esc(String(d.appliedAt).slice(0, 16))}" />
        </label>
        <label class="rb-field">
          <span>是否有发票 <em>INVOICE</em></span>
          <div class="rb-toggle rb-toggle--invoice" role="group" aria-label="是否有发票">
            <button type="button" class="${d.hasInvoice ? 'is-active' : ''}" data-toggle-field="hasInvoice" data-toggle-value="true">有发票</button>
            <button type="button" class="${!d.hasInvoice ? 'is-active' : ''}" data-toggle-field="hasInvoice" data-toggle-value="false">无发票</button>
          </div>
        </label>
      </div>

      <div class="rb-section-label"><span>01</span><h4>报销内容 / DETAILS</h4></div>
      <label class="rb-field">
        <span>内容 <em>DESCRIPTION</em></span>
        <textarea id="rbContent" name="content" rows="3" placeholder="填写费用发生事由、供应商或对应项目……">${esc(d.content)}</textarea>
      </label>

      <div class="rb-section-label"><span>02</span><h4>状态与高额配件属性 / FLAGS</h4></div>
      <label class="rb-field">
        <span>当前状态 <em>STATUS</em></span>
        <select id="rbStatus" name="status" ${authLocked ? 'disabled' : ''}>${statusOptions}</select>
        ${authLocked ? '<small class="rb-field-hint">审批模式下状态由管理员操作，不能手动修改。</small>' : ''}
      </label>
      <div class="rb-high-panel" id="rbHighPanel">
        <div class="rb-high-head">
          <div>
            <span class="rb-high-kicker">HIGH-VALUE PART</span>
            <h5>高额配件成本属性</h5>
            <p>当报销分类为「配件」且金额 ≥ ¥3,000 时填写。</p>
          </div>
          <span class="rb-high-badge">自动识别</span>
        </div>
        <div class="rb-high-grid">
          <div class="rb-toggle-group">
            <span>是否跨月</span>
            <div class="rb-toggle">
              <button type="button" class="${d.crossMonth === true ? 'is-active' : ''}" data-toggle-field="crossMonth" data-toggle-value="true">是</button>
              <button type="button" class="${d.crossMonth === false ? 'is-active' : ''}" data-toggle-field="crossMonth" data-toggle-value="false">否</button>
            </div>
          </div>
          <div class="rb-toggle-group">
            <span>备货成本</span>
            <div class="rb-toggle">
              <button type="button" class="${d.stockingCost === true ? 'is-active' : ''}" data-toggle-field="stockingCost" data-toggle-value="true">是</button>
              <button type="button" class="${d.stockingCost === false ? 'is-active' : ''}" data-toggle-field="stockingCost" data-toggle-value="false">否</button>
            </div>
          </div>
        </div>
      </div>

      <div class="rb-section-label"><span>03</span><h4>附件 / VOUCHERS</h4></div>
      <div class="rb-drop-wrap" id="rbDropWrap">
        <input type="file" id="rbFileInput" class="rb-file-input" aria-label="上传报销附件" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv" multiple />
        <div class="rb-drop" data-rb="add-files">
          <span class="rb-drop-icon">${ICON.drop}</span>
          <div><b>点击上传图片或文档</b><span id="rbFileHint">支持 PNG、JPG、WEBP、PDF、DOC、XLS、TXT，可一次选择多张</span></div>
          <em>${ICON.paperclip}</em>
        </div>
      </div>
      ${/MicroMessenger/i.test(navigator.userAgent) ? '<div class="rb-folder-note">若微信内点击无反应，请点右上角「···」选择“在浏览器中打开”后再上传。</div>' : ''}
      <div class="rb-attachment-list" id="rbAttachList"></div>
      <div class="rb-folder-note" id="rbFolderNote">附件会保存在本机；绑定 D:\\${VOUCHER_FOLDER} 后自动写入。</div>

      <div class="rb-form-error" id="rbFormError"></div>
    `;
  }

  onFormChange(e) {
    const t = e.target;
    if (t.id === 'rbDepartment') {
      this.draft.department = t.value;
      const authUser = window.__AUTH_USER__;
      const allowedDepts = allowedDepartmentsFor(authUser);
      const original = this.editingId ? this.tasks.find((x) => x.id === this.editingId) : null;
      const historical = !!(original && t.value === original.department && !allowedDepts.includes(t.value));
      let cats = historical ? [original.category] : allowedCategoriesFor(authUser, t.value);
      if (!cats.length) cats = categoriesFor(t.value);
      this.draft.category = cats[0];
      const cat = $('#rbCategory', this.el.form);
      if (cat) cat.innerHTML = cats.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
      this.updateHighValueSection();
    } else if (t.id === 'rbCategory') {
      this.draft.category = t.value;
      this.updateHighValueSection();
    } else if (t.id === 'rbStatus') {
      this.draft.status = t.value;
    }
  }

  onFormInput(e) {
    const t = e.target;
    if (t.id === 'rbApplicant') this.draft.applicant = t.value;
    else if (t.id === 'rbAmount') {
      this.draft.amount = t.value;
      this.updateHighValueSection();
    } else if (t.id === 'rbAppliedAt') this.draft.appliedAt = t.value;
    else if (t.id === 'rbContent') this.draft.content = t.value;
  }

  setDraftToggle(field, value) {
    if (!this.draft) return;
    if (field === 'hasInvoice') this.draft.hasInvoice = value;
    else if (field === 'crossMonth') this.draft.crossMonth = value;
    else if (field === 'stockingCost') this.draft.stockingCost = value;
    $$(`[data-toggle-field="${field}"]`, this.el.form).forEach((btn) => {
      btn.classList.toggle('is-active', String(btn.dataset.toggleValue) === String(value));
    });
    if (field === 'crossMonth' || field === 'stockingCost') this.updateHighValueSection();
  }

  isDraftHighValue() {
    return isHighValuePart(this.draft?.category, this.draft?.amount);
  }

  updateHighValueSection() {
    const panel = $('#rbHighPanel', this.el.form);
    if (!panel) return;
    const active = this.isDraftHighValue();
    panel.classList.toggle('is-active', active);
    panel.classList.toggle('is-inactive', !active);
    if (!active) {
      this.draft.highValuePart = false;
      this.draft.crossMonth = null;
      this.draft.stockingCost = null;
      $$('[data-toggle-field="crossMonth"], [data-toggle-field="stockingCost"]', panel).forEach((btn) => btn.classList.remove('is-active'));
    } else {
      this.draft.highValuePart = true;
    }
  }

  onFilePickStart() {
    const hint = $('#rbFileHint', this.el.form);
    if (hint) {
      hint.textContent = '正在打开文件选择…（如无反应，请用手机浏览器打开本页）';
      clearTimeout(this._fileHintTimer);
      this._fileHintTimer = setTimeout(() => {
        hint.textContent = '支持 PNG、JPG、WEBP、PDF、DOC、XLS、TXT，可一次选择多张';
      }, 6000);
    }
    this.toast('正在打开文件选择…', '如果没有弹出选择框，请点右上角「···」用浏览器打开本页。');
  }

  addFiles(fileList) {
    if (!fileList?.length) return;
    const files = [...fileList];
    let added = 0;
    for (const file of files) {
      if (!isAllowedFile(file)) {
        this.toast('不支持的文件类型', `${file.name} 不是支持的图片或文档格式。`);
        continue;
      }
      if (file.size > 50 * 1024 * 1024) {
        this.toast('文件过大', `${file.name} 超过 50 MB，请压缩后再上传。`);
        continue;
      }
      this.draftNewFiles.push({
        tempId: uid('rb-file'),
        file,
        preview: isImageFile(file) ? URL.createObjectURL(file) : '',
      });
      added++;
    }
    if (added) {
      this.renderDrawerAttachments();
      const lastName = files[files.length - 1]?.name || '';
      this.toast('已添加附件', added === 1 ? lastName : `${added} 个文件`, 'ok');
    }
  }

  renderDrawerAttachments() {
    const list = $('#rbAttachList', this.el.form);
    if (!list) return;
    const existing = this.draftExisting.filter((a) => !this.draftRemoved.has(a.id));
    const rows = [
      ...existing.map((a) => `
        <div class="rb-attach-row" data-existing-id="${esc(a.id)}">
          <span class="rb-attach-icon">${isImageFile({ name: a.name, type: a.type }) ? ICON.image : ICON.file}</span>
          <div class="rb-attach-copy"><b>${esc(a.name)}</b><span>${formatBytes(a.size)} · ${a.written ? '已写入凭证文件夹' : '本地暂存'}</span></div>
          <button type="button" class="rb-attach-download" data-download-attach="${esc(a.id)}" aria-label="下载附件">${ICON.download}</button>
          <button type="button" class="rb-attach-remove" data-remove-attach="${esc(a.id)}" data-origin="existing" aria-label="移除附件">${ICON.close}</button>
        </div>
      `),
      ...this.draftNewFiles.map((f) => `
        <div class="rb-attach-row" data-new-id="${esc(f.tempId)}">
          <span class="rb-attach-icon">${f.preview ? `<img src="${f.preview}" alt="" />` : (isImageFile(f.file) ? ICON.image : ICON.file)}</span>
          <div class="rb-attach-copy"><b>${esc(f.file.name)}</b><span>${formatBytes(f.file.size)} · 待保存</span></div>
          <button type="button" class="rb-attach-remove" data-remove-attach="${esc(f.tempId)}" data-origin="new" aria-label="移除附件">${ICON.close}</button>
        </div>
      `),
    ];
    list.innerHTML = rows.length ? rows.join('') : '<div class="rb-attach-empty">尚未添加附件</div>';
    const note = $('#rbFolderNote', this.el.form);
    if (note) {
      note.innerHTML = this.folderStatus === 'connected'
        ? '已连接凭证文件夹：保存时会自动写入 D:\\' + VOUCHER_FOLDER + '。'
        : '附件会保存在本机；绑定 D:\\' + VOUCHER_FOLDER + ' 后自动写入。';
    }
  }

  removeDraftAttachment(id, origin) {
    if (origin === 'existing') {
      this.draftRemoved.add(id);
      this.draftExisting = this.draftExisting.filter((a) => a.id !== id);
    } else {
      const idx = this.draftNewFiles.findIndex((f) => f.tempId === id);
      if (idx >= 0) {
        if (this.draftNewFiles[idx].preview) URL.revokeObjectURL(this.draftNewFiles[idx].preview);
        this.draftNewFiles.splice(idx, 1);
      }
    }
    this.renderDrawerAttachments();
  }

  revokeDraftPreviews() {
    this.draftNewFiles?.forEach((f) => { if (f.preview) URL.revokeObjectURL(f.preview); });
  }

  async saveDrawer() {
    if (this.draftLoading) return;
    const d = this.draft;
    const err = $('#rbFormError', this.el.form);
    const fail = (msg) => {
      if (err) {
        err.textContent = msg;
        err.classList.add('is-on');
        err.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      this.el.form.querySelector('.rb-form-error')?.focus?.();
    };
    if (err) err.classList.remove('is-on');
    const applicant = String(d.applicant || '').trim();
    const amount = Number(d.amount);
    const content = String(d.content || '').trim();
    if (!applicant) return fail('请填写报销人员。');
    if (!Number.isFinite(amount) || amount <= 0) return fail('请输入大于 0 的报销金额。');
    if (!d.department || !d.category) return fail('请选择部门和报销分类。');
    const authUser = window.__AUTH_USER__;
    if (applyLimitFor(authUser)) {
      const originalTask = this.editingId ? this.tasks.find((x) => x.id === this.editingId) : null;
      const unchangedHistorical = !!(originalTask
        && originalTask.department === d.department
        && originalTask.category === d.category);
      if (!unchangedHistorical) {
        const okDept = allowedDepartmentsFor(authUser).includes(d.department);
        const okCat = allowedCategoriesFor(authUser, d.department).includes(d.category);
        if (!okDept || !okCat) return fail(applyLimitHint(authUser));
      }
    }
    if (!d.appliedAt) return fail('请选择申请时间。');
    if (content.length < 2) return fail('请填写报销内容。');
    if (this.isDraftHighValue() && (d.crossMonth === null || d.stockingCost === null)) {
      return fail('高额配件需要选择是否跨月及备货成本。');
    }
    this.draftLoading = true;
    this.el.saveBtn.disabled = true;
    this.el.saveBtn.textContent = '保存中…';
    try {
      const now = new Date().toISOString();
      const isEditing = this.drawerMode === 'edit';
      const original = isEditing ? this.tasks.find((t) => t.id === this.editingId) : null;
      const highValue = this.isDraftHighValue();
      const task = {
        id: isEditing ? this.editingId : uid('GW-RB'),
        applicant,
        amount: Math.round(amount * 100) / 100,
        department: d.department,
        category: d.category,
        appliedAt: d.appliedAt,
        hasInvoice: !!d.hasInvoice,
        content,
        status: STATUS_MAP[d.status] ? d.status : 'pending',
        serverStatus: original ? original.serverStatus : undefined,
        highValuePart: highValue,
        crossMonth: highValue ? !!d.crossMonth : null,
        stockingCost: highValue ? !!d.stockingCost : null,
        attachments: [],
        collapsed: original ? !!original.collapsed : false,
        invoiceReceived: original ? !!original.invoiceReceived : false,
        invoiceReceivedAt: original?.invoiceReceivedAt || null,
        reimbursedAt: (STATUS_MAP[d.status] ? d.status : 'pending') === 'reimbursed'
          ? (original?.reimbursedAt || now)
          : null,
        reimbursedFrom: (STATUS_MAP[d.status] ? d.status : 'pending') === 'reimbursed'
          ? (original?.reimbursedFrom || 'pending')
          : null,
        order: original ? original.order : this.nextOrder(d.status),
        createdAt: original?.createdAt || now,
        updatedAt: now,
      };
      const attachments = [];
      for (const a of this.draftExisting.filter((x) => !this.draftRemoved.has(x.id))) {
        attachments.push({ ...a });
      }
      for (const f of this.draftNewFiles) {
        const attachId = uid('att');
        await storeAttachmentBlob(attachId, f.file);
        const meta = {
          id: attachId,
          name: f.file.name,
          size: f.file.size,
          type: f.file.type || '',
          written: false,
          voucherName: '',
          cloudFileId: '',
        };
        attachments.push(meta);
      }
      task.attachments = attachments;
      let writeFailures = 0;
      if (this.folderStatus === 'connected') {
        for (let i = 0; i < task.attachments.length; i++) {
          const meta = task.attachments[i];
          if (meta.written) continue;
          const blob = await this.ensureAttachmentBlob(meta);
          if (!blob) continue;
          try {
            const fileName = await this.writeVoucherFile(task, blob, meta.name, i);
            meta.written = true;
            meta.voucherName = fileName;
          } catch (writeErr) {
            writeFailures++;
            console.warn('凭证写入失败', writeErr);
          }
        }
      }
      // 删除被移除的附件缓存
      for (const id of this.draftRemoved) await deleteAttachmentBlob(id);
      if (isEditing) {
        const idx = this.tasks.findIndex((t) => t.id === this.editingId);
        if (idx >= 0) this.tasks[idx] = task;
        else this.tasks.push(task);
      } else {
        this.tasks.unshift(task);
        // 标记为“待创建”：只有这类记录在云端暂时缺失时才允许保留/重建，
        // 避免管理员在别处删除后，本地旧记录又被合并回来或被重新创建
        if (window.__AUTH_USER__ && this.cloud?.markPendingCreate) this.cloud.markPendingCreate(task.id);
      }
      this.syncProcessed(task, original ? original.status : null);
      this.persistTasks();
      // 🔧 保存后强制立即上云，不等 debounce
      let pushError = null;
      try {
        const pushed = await this.cloud?.pushNow({ force: true, silent: true });
        console.log('[reimburse] pushNow 结果:', pushed ? '✅ 已上云' : '⏳ 排队重试');
      } catch (pushErr) {
        pushError = pushErr;
        console.warn('[reimburse] pushNow 异常（本地已保存，稍后自动重试）:', pushErr?.message);
      }
      this.viewDate = dateKeyOf(task.appliedAt);
      this.filterStart = this.viewDate;
      this.filterEnd = this.viewDate;
      this.closeDrawer(true);
      this.renderAll();
      this.cardRects = new Map();
      // pushNow 内已完成附件上传；不再重复 syncTaskAttachments，避免服务端生成重复附件记录
      // 提交后在本机识别附件金额并生成风险标记（不阻塞提交）
      if (!pushError && window.__AUTH_USER__ && this.cloud?.saveRiskCheck && task.attachments.length) {
        // 等界面空闲后再启动 OCR，避免与抽屉关闭、列表重绘抢主线程
        const startRisk = () => this.runRiskCheck(task.id);
        if (window.requestIdleCallback) window.requestIdleCallback(startRisk, { timeout: 4000 });
        else setTimeout(startRisk, 1200);
      }
      const localOnly = task.attachments.length > 0 && this.folderStatus !== 'connected';
      const statusText = (!isEditing && window.__AUTH_USER__) ? '待审批' : STATUS_LABEL[task.status];
      this.toast(
        isEditing ? '报销申请已更新' : '报销申请已创建',
        localOnly
          ? '附件已本地暂存；绑定凭证文件夹后可自动写入 D 盘。'
          : writeFailures
            ? `${applicant} · ¥${money(task.amount)}，${writeFailures} 个附件写入 D 盘失败，已保留本地缓存。`
            : `${applicant} · ¥${money(task.amount)} · ${statusText}`,
        'ok'
      );
      if (pushError) {
        this.toast('云端提交未完成', `记录已保存在本机，将自动重试：${pushError.message || pushError}`, 'warn');
      }
    } catch (err2) {
      console.error(err2);
      this.toast('保存失败', err2?.message || '浏览器本地存储不可用。');
    } finally {
      this.draftLoading = false;
      this.el.saveBtn.disabled = false;
      this.el.saveBtn.textContent = '保存报销';
    }
  }

  async runRiskCheck(taskId) {
    if (!taskId || this.riskRunning.has(taskId)) return;
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const images = (task.attachments || []).filter(isImageAttachment);
    if (!images.length) return;
    this.riskRunning.add(taskId);
    try {
      const result = await checkTaskAttachments({
        task,
        getBlob: async (id) => {
          let local = null;
          try { local = await readAttachmentBlob(id); } catch { local = null; }
          if (local) return local;
          // 云端返回的附件 ID 与本机暂存 ID 可能不同：按服务端 ID 回退下载并缓存
          const meta = (task.attachments || []).find((a) => a.id === id);
          return meta ? this.ensureAttachmentBlob(meta) : null;
        },
        onProgress: (p) => {
          if (p.stage === 'attachment') {
            console.log(`[risk] 识别附件 ${p.index + 1}/${p.total}：${p.name}`);
          }
        },
      });
      if (result.skipped) return;
      const latest = this.tasks.find((t) => t.id === taskId);
      if (latest) {
        latest.riskFlag = result.flagged;
        latest.riskLevel = result.level;
        latest.riskAmount = result.amount;
        latest.riskReason = result.reason;
        latest.riskSource = 'auto';
        latest.riskReview = 'pending';
        latest.riskCheckedAt = new Date().toISOString();
        latest.ocrItems = result.items.map(({ rawText, ...rest }) => ({ ...rest }));
        // 风险字段由 saveRiskCheck 负责上云，这里只更新本机缓存与单张卡片
        this.persistTasks({ silent: true });
        this.refreshCard(taskId);
      }
      try {
        await this.cloud.saveRiskCheck(taskId, result.items);
        await this.cloud.pullNow({ silent: true });
      } catch (saveErr) {
        console.warn('[risk] 风险结果保存失败', saveErr);
        this.toast('金额核对未保存', saveErr.message || '本地已标记，可稍后重试。');
        try { await this.cloud.pullNow({ silent: true }); } catch { /* 以云端状态为准 */ }
        return;
      }
      const label = RISK_META[result.level]?.label || '已完成';
      this.toast(
        '附件金额核对完成',
        `${label}${result.amount != null ? ` · 识别合计 ¥${money(result.amount)}` : ''}`,
        result.level === 'risk' ? 'error' : 'ok'
      );
    } catch (err) {
      console.warn('[risk] 附件金额识别失败', err);
      this.toast('附件金额识别失败', err.message || '可稍后人工核对。');
    } finally {
      this.riskRunning.delete(taskId);
    }
  }

  nextOrder(status) {
    const same = this.tasks.filter((t) => t.status === status);
    if (!same.length) return Date.now();
    return Math.min(...same.map((t) => t.order)) - 10;
  }

  /* ---------------- 批量审批 / 批量报销 ---------------- */

  eligibleBatchTasks() {
    if (!(window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin')) return [];
    return this.dayTasks().filter(
      (t) => t.status === 'pending' && ['submitted', 'approved'].includes(t.serverStatus)
    );
  }

  renderBatchBar() {
    if (!this.el?.batchBar) return;
    const isAdmin = !!(window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin');
    if (!isAdmin) {
      this.el.batchBar.hidden = true;
      return;
    }
    const eligible = this.eligibleBatchTasks();
    const alive = new Map(eligible.map((t) => [t.id, t]));
    for (const id of [...this.selectedTaskIds]) {
      if (!alive.has(id)) this.selectedTaskIds.delete(id);
    }
    const selected = [...this.selectedTaskIds].map((id) => alive.get(id)).filter(Boolean);
    const approve = selected.filter((t) => t.serverStatus === 'submitted');
    const reimburse = selected.filter((t) => t.serverStatus === 'approved');
    this.el.batchBar.hidden = eligible.length === 0;
    if (this.el.batchBar.hidden) return;
    const sum = selected.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    this.el.batchCount.textContent = selected.length
      ? `已选 ${selected.length} 笔 · ¥${money(sum)}`
      : '勾选卡片进行批量操作';
    this.el.batchApprove.disabled = approve.length === 0 || this.batchBusy;
    this.el.batchReimburse.disabled = reimburse.length === 0 || this.batchBusy;
    this.el.batchApprove.querySelector('em').textContent = approve.length ? String(approve.length) : '';
    this.el.batchReimburse.querySelector('em').textContent = reimburse.length ? String(reimburse.length) : '';
    const allChecked = eligible.length > 0 && eligible.every((t) => this.selectedTaskIds.has(t.id));
    this.el.batchAll.checked = allChecked;
    this.el.batchAll.indeterminate = !allChecked && selected.length > 0;
  }

  selectAllEligible(checked) {
    const eligible = this.eligibleBatchTasks();
    if (checked) this.selectedTaskIds = new Set(eligible.map((t) => t.id));
    else this.selectedTaskIds.clear();
    this.renderAll({ animate: false });
  }

  clearSelection() {
    this.selectedTaskIds.clear();
    this.renderAll({ animate: false });
  }

  async batchApproveSelected() {
    const tasks = this.eligibleBatchTasks().filter(
      (t) => this.selectedTaskIds.has(t.id) && t.serverStatus === 'submitted'
    );
    if (!tasks.length) {
      this.toast('没有可审批的记录', '请先勾选待审批的报销。');
      return;
    }
    if (!this.cloud?.batchApproveTasks) {
      this.toast('需要管理员登录', '批量审批需要云端连接。');
      return;
    }
    if (this.batchBusy) return;
    if (!confirm(`确认批量通过 ${tasks.length} 笔待审批报销？`)) return;
    this.batchBusy = true;
    this.renderBatchBar();
    this.toast('正在批量审批', `共 ${tasks.length} 笔，请稍候…`);
    try {
      const res = await this.cloud.batchApproveTasks(tasks.map((t) => t.id));
      const approved = res.approved || [];
      this.selectedTaskIds = new Set(approved);
      this.renderAll({ animate: false });
      this.toast(
        '批量审批完成',
        `已通过 ${approved.length} 笔${res.skipped?.length ? `，跳过 ${res.skipped.length} 笔（状态已变化）` : ''}`,
        'ok'
      );
    } catch (e) {
      this.toast('批量审批失败', e.message || '请稍后重试', 'error');
    } finally {
      this.batchBusy = false;
      this.renderBatchBar();
    }
  }

  async batchReimburseSelected() {
    const tasks = this.eligibleBatchTasks().filter(
      (t) => this.selectedTaskIds.has(t.id) && t.serverStatus === 'approved'
    );
    if (!tasks.length) {
      this.toast('没有可标记的记录', '请先勾选待报销的报销。');
      return;
    }
    if (!this.cloud?.batchReimburseTasks) {
      this.toast('需要管理员登录', '批量标记已报销需要云端连接。');
      return;
    }
    if (this.batchBusy) return;
    const total = tasks.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    if (!confirm(`确认将 ${tasks.length} 笔（合计 ¥${money(total)}）标记为已报销？`)) return;
    this.batchBusy = true;
    this.renderBatchBar();
    this.toast('正在批量标记', `共 ${tasks.length} 笔，请稍候…`);
    try {
      const res = await this.cloud.batchReimburseTasks(tasks.map((t) => t.id));
      const reimbursed = res.reimbursed || [];
      this.selectedTaskIds.clear();
      this.renderAll({ animate: false });
      this.toast(
        '批量标记完成',
        `已报销 ${reimbursed.length} 笔${res.skipped?.length ? `，跳过 ${res.skipped.length} 笔（状态已变化）` : ''}`,
        'ok'
      );
    } catch (e) {
      this.toast('批量标记失败', e.message || '请稍后重试', 'error');
    } finally {
      this.batchBusy = false;
      this.renderBatchBar();
    }
  }

  /* ---------------- 删除 ---------------- */

  async authAction(id, act) {
    if (!this.cloud) return;
    try {
      if (act === 'approve') await this.cloud.reviewTask(id, 'approve', '');
      else if (act === 'reject') {
        const note = prompt('驳回原因（可留空）：') || '';
        await this.cloud.reviewTask(id, 'reject', note);
      } else if (act === 'reimburse') {
        if (!confirm('确认这笔已经完成报销？')) return;
        await this.cloud.reimburseTask(id);
      } else if (act === 'cancel') {
        if (!confirm('确认撤销这笔待审批申请？')) return;
        await this.cloud.cancelTask(id);
      } else if (act === 'reassign') {
        const username = prompt('输入要归属的用户名：');
        if (!username) return;
        await this.cloud.reassignTask(id, username);
      }
      this.toast('已更新', '云端状态已同步', 'ok');
    } catch (e) {
      this.toast('操作失败', e.message || '请稍后重试', 'error');
    }
  }

  async confirmRisk(id) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return;
    if (!this.cloud?.reviewRisk) {
      this.toast('需要登录', '风险核对需要云端连接。');
      return;
    }
    if (!confirm(`确认 ${task.applicant} 的附件金额已核对无误？`)) return;
    try {
      await this.cloud.reviewRisk(id, 'confirm');
      this.toast('已确认', '金额核对已标记为确认。', 'ok');
    } catch (e) {
      this.toast('操作失败', e.message || '请稍后重试', 'error');
    }
  }

  async ignoreRisk(id) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return;
    if (!this.cloud?.reviewRisk) {
      this.toast('需要登录', '风险核对需要云端连接。');
      return;
    }
    if (!confirm(`忽略 ${task.applicant} 的金额核对风险？`)) return;
    try {
      await this.cloud.reviewRisk(id, 'ignore');
      this.toast('已忽略', '该笔的金额风险不再提示。', 'ok');
    } catch (e) {
      this.toast('操作失败', e.message || '请稍后重试', 'error');
    }
  }

  async manualRisk(id) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return;
    if (!this.cloud?.reviewRisk) {
      this.toast('需要登录', '风险核对需要云端连接。');
      return;
    }
    const input = prompt(
      `请输入附件凭证的实际金额合计（元）\n申报金额：¥${money(task.amount)}`,
      task.riskAmount != null ? String(task.riskAmount) : ''
    );
    if (input == null) return;
    const amount = Number(String(input).replace(/[¥￥,\s]/g, ''));
    if (!Number.isFinite(amount) || amount < 0 || amount > 100000) {
      this.toast('金额无效', '请输入 0 到 100000 之间的数字。');
      return;
    }
    try {
      await this.cloud.reviewRisk(id, 'manual', { manualAmount: amount });
      this.toast('已补录', `凭证金额 ¥${money(amount)} 已保存并重新比对。`, 'ok');
    } catch (e) {
      this.toast('操作失败', e.message || '请稍后重试', 'error');
    }
  }

  openDeleteConfirm(id) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return;
    const authUser = window.__AUTH_USER__;
    if (authUser && authUser.role !== 'admin' && !this.isOwnTask(task)) {
      this.toast('不能删除', '只能删除自己的报销申请。', 'error');
      return;
    }
    this.confirmId = id;
    const isAdmin = !!(window.__AUTH_USER__ && window.__AUTH_USER__.role === 'admin');
    this.el.confirmText.innerHTML = isAdmin
      ? `将永久删除 <b>${esc(task.applicant)}</b> · ${esc(task.department)} · <b>¥${money(task.amount)}</b> 的报销记录：云端数据与附件登记会一并删除，不可恢复。`
      : `将删除 <b>${esc(task.applicant)}</b> · ${esc(task.department)} · <b>¥${money(task.amount)}</b> 的本地记录。已写入 D 盘凭证文件夹的文件不会被自动删除。`;
    this.el.confirm.classList.add('is-open');
    this.el.confirm.setAttribute('aria-hidden', 'false');
  }

  closeConfirm(immediate = false) {
    this.el.confirm.classList.remove('is-open');
    this.el.confirm.setAttribute('aria-hidden', 'true');
    if (!immediate) this.confirmId = null;
  }

  async confirmDelete() {
    const id = this.confirmId;
    if (!id) return;
    const task = this.tasks.find((t) => t.id === id);
    if (task && window.__AUTH_USER__) {
      const isAdmin = window.__AUTH_USER__.role === 'admin';
      if (!isAdmin && !this.isOwnTask(task)) {
        this.toast('不能删除', '只能删除自己的报销申请。', 'error');
        this.closeConfirm(true);
        return;
      }
      try {
        if (isAdmin) {
          await this.cloud.deleteTask(id);
          const beforeProc = this.processedEvents.length;
          this.processedEvents = this.processedEvents.filter((e) => e.taskId !== id);
          if (this.processedEvents.length !== beforeProc) this.persistProcessed();
          this.closeConfirm(true);
          this.renderAll({ animate: false });
          this.toast('已删除', `${task.applicant} · ¥${money(task.amount)} 已从云端删除`, 'ok');
        } else if (task.serverStatus === 'draft') {
          await this.cloud.removeDraft(id);
        } else if (task.serverStatus === 'submitted') {
          await this.cloud.cancelTask(id);
        } else {
          this.toast('不能删除', '已审批或已报销的记录不能删除。', 'error');
          this.closeConfirm(true);
          return;
        }
        this.closeConfirm(true);
        this.renderAll({ animate: false });
      } catch (e) {
        this.toast('删除失败', e.message || '', 'error');
      }
      return;
    }
    const before = this.captureCardRects();
    if (task) {
      for (const a of task.attachments) await deleteAttachmentBlob(a.id);
      this.tasks = this.tasks.filter((t) => t.id !== id);
      this.persistTasks();
      // 🔧 同步移除该笔在「当日已处理待报销」中的记录，金额栏不再计入
      const beforeProc = this.processedEvents.length;
      this.processedEvents = this.processedEvents.filter((e) => e.taskId !== id);
      if (this.processedEvents.length !== beforeProc) this.persistProcessed();
      // 🔧 同步删除到云端（含墓碑与已处理记录），防止被其他设备或轮询重新拉回来
      try { await this.cloud?.recordDeletion(id); }
      catch (e) { console.warn('[reimburse] 云端删除失败:', e?.message); }
    }
    this.closeConfirm(true);
    this.renderAll({ fromRects: before });
    this.toast('报销记录已删除', '本地记录与附件缓存已移除。');
  }

  /* ---------------- 拖拽 ---------------- */

  onCardPointerDown(e) {
    if (!this.openFlag || this.drawerOpen || this.reportOpen) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('button, a, input, textarea, select, .rb-drag-handle')) {
      if (!e.target.closest('.rb-drag-handle')) return;
    } else if (e.pointerType !== 'mouse') {
      return;
    }
    const card = e.target.closest('.rb-card');
    if (!card) return;
    const id = card.dataset.id;
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return;
    const rect = card.getBoundingClientRect();
    const drag = {
      id,
      card,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
      ghost: null,
      targetStatus: task.status,
      targetIndex: -1,
      pointerId: e.pointerId,
      beforeTask: task,
    };
    this.drag = drag;
    const move = (ev) => this.onCardPointerMove(ev);
    const up = (ev) => this.onCardPointerUp(ev);
    drag.moveHandler = move;
    drag.upHandler = up;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  onCardPointerMove(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
      d.moved = true;
      this.suppressClick = true;
      d.card.classList.add('is-source');
      this.startGhost(d, e);
      document.body.classList.add('is-reimburse-drag');
    }
    if (!d.moved) return;
    e.preventDefault();
    d.ghost.style.left = `${e.clientX - d.offsetX}px`;
    d.ghost.style.top = `${e.clientY - d.offsetY}px`;
    const col = this.columnAtPoint(e.clientX, e.clientY);
    $$('.rb-col', this.root).forEach((c) => c.classList.toggle('is-drop-target', c === col));
    if (!col) {
      d.targetStatus = d.beforeTask.status;
      d.targetIndex = -1;
      this.clearDropMarks();
      return;
    }
    d.targetStatus = col.dataset.status;
    const cardsWrap = $('.rb-cards', col);
    const cards = $$('.rb-card', cardsWrap).filter((c) => c !== d.card);
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { index = i; break; }
    }
    d.targetIndex = index;
    this.clearDropMarks();
    if (cards[index]) cards[index].classList.add('drop-before');
    else if (cards[index - 1]) cards[index - 1].classList.add('drop-after');
    else cardsWrap.classList.add('drop-empty');
    // 滚动边缘
    const scroll = $('.rb-col-scroll', col);
    const sr = scroll.getBoundingClientRect();
    if (e.clientY < sr.top + 48) scroll.scrollTop -= 8;
    else if (e.clientY > sr.bottom - 48) scroll.scrollTop += 8;
  }

  startGhost(d, e) {
    const ghost = d.card.cloneNode(true);
    ghost.classList.add('rb-ghost');
    ghost.removeAttribute('tabindex');
    ghost.style.width = `${d.width}px`;
    ghost.style.height = `${d.height}px`;
    ghost.style.left = `${e.clientX - d.offsetX}px`;
    ghost.style.top = `${e.clientY - d.offsetY}px`;
    ghost.style.transform = 'rotate(1.4deg) scale(1.015)';
    document.body.appendChild(ghost);
    d.ghost = ghost;
    d.card.style.opacity = '0.22';
  }

  columnAtPoint(x, y) {
    const cols = $$('.rb-col', this.root);
    for (const c of cols) {
      const r = c.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top - 40 && y <= r.bottom) return c;
    }
    // 横向最近列
    let best = null;
    let bestDist = Infinity;
    for (const c of cols) {
      const r = c.getBoundingClientRect();
      if (y < r.top || y > r.bottom) continue;
      const dist = Math.abs((r.left + r.right) / 2 - x);
      if (dist < bestDist) { best = c; bestDist = dist; }
    }
    return best;
  }

  clearDropMarks() {
    $$('.rb-card.drop-before, .rb-card.drop-after', this.root).forEach((c) => c.classList.remove('drop-before', 'drop-after'));
    $$('.rb-cards.drop-empty', this.root).forEach((c) => c.classList.remove('drop-empty'));
  }

  onCardPointerUp() {
    const d = this.drag;
    if (!d) return;
    if (window.__AUTH_USER__) {
      this.cleanupDrag();
      this.toast('审批模式下不能拖拽改状态', '请使用卡片上的审批按钮。', 'warn');
      return;
    }
    const moved = d.moved;
    const task = this.tasks.find((t) => t.id === d.id);
    const targetStatus = d.targetStatus;
    const targetIndex = d.targetIndex;
    this.cleanupDrag();
    if (!moved || !task || targetIndex < 0 || !STATUS_MAP[targetStatus]) return;
    const before = this.captureCardRects();
    const targetList = this.tasksByStatus(targetStatus).filter((t) => t.id !== task.id);
    const insertAt = targetIndex >= 0 ? Math.min(targetIndex, targetList.length) : targetList.length;
    const prev = targetList[insertAt - 1];
    const next = targetList[insertAt];
    let newOrder;
    if (prev && next) newOrder = (prev.order + next.order) / 2;
    else if (prev) newOrder = prev.order + 10;
    else if (next) newOrder = next.order - 10;
    else newOrder = this.nextOrder(targetStatus);
    const statusChanged = task.status !== targetStatus;
    const fromStatus = task.status;
    task.status = targetStatus;
    task.order = newOrder;
    task.updatedAt = new Date().toISOString();
    this.syncProcessed(task, fromStatus);
    this.persistTasks();
    this.renderAll({ fromRects: before });
    if (statusChanged) {
      this.toast('状态已更新', `${task.applicant} · ¥${money(task.amount)} → ${STATUS_LABEL[targetStatus]}${targetStatus === 'reimbursed' ? '，已计入当日已处理待报销' : ''}`, 'ok');
    }
  }

  cleanupDrag() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    d.ghost?.remove();
    d.card?.classList.remove('is-source');
    if (d.card) d.card.style.opacity = '';
    window.removeEventListener('pointermove', d.moveHandler);
    window.removeEventListener('pointerup', d.upHandler);
    window.removeEventListener('pointercancel', d.upHandler);
    document.body.classList.remove('is-reimburse-drag');
    $$('.rb-col.is-drop-target', this.root).forEach((c) => c.classList.remove('is-drop-target'));
    this.clearDropMarks();
    setTimeout(() => { this.suppressClick = false; }, 0);
  }

  cancelDrag() {
    if (!this.drag) return;
    this.cleanupDrag();
  }

  /* ---------------- 附件下载 ---------------- */

  async downloadAttachment(id) {
    const meta = this.findAttachmentMeta(id);
    const rec = meta ? await this.ensureAttachmentBlob(meta) : await readAttachmentBlob(id);
    if (!rec) { this.toast('附件不存在', '本地缓存或云端中未找到该文件。'); return; }
    const url = URL.createObjectURL(rec);
    const a = document.createElement('a');
    a.href = url;
    a.download = rec.name || meta?.name || '附件';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* ---------------- D 盘凭证文件夹 ---------------- */

  async initFolder() {
    this.folderSupported = typeof window.showDirectoryPicker === 'function';
    if (!this.folderSupported) {
      this.folderStatus = 'unsupported';
      this.renderFolderStatus();
      return;
    }
    try {
      const rec = await dbGet('meta', 'voucherDir');
      if (rec?.value) {
        this.folderHandle = rec.value;
        const perm = await this.queryPermission(this.folderHandle);
        this.folderStatus = perm === 'granted' ? 'connected' : perm === 'prompt' ? 'prompt' : 'denied';
      } else {
        this.folderStatus = 'unbound';
      }
    } catch (err) {
      console.warn('凭证文件夹读取失败', err);
      this.folderStatus = 'unbound';
    }
    this.renderFolderStatus();
  }

  async queryPermission(handle) {
    if (!handle?.queryPermission) return 'granted';
    try { return await handle.queryPermission({ mode: 'readwrite' }); } catch { return 'denied'; }
  }

  async ensureFolderPermission(interactive = false) {
    if (!this.folderHandle) return false;
    let perm = await this.queryPermission(this.folderHandle);
    if (perm === 'prompt' && interactive && this.folderHandle.requestPermission) {
      try { perm = await this.folderHandle.requestPermission({ mode: 'readwrite' }); } catch { perm = 'denied'; }
    }
    if (perm === 'granted') { this.folderStatus = 'connected'; this.renderFolderStatus(); return true; }
    this.folderStatus = perm === 'prompt' ? 'prompt' : 'denied';
    this.renderFolderStatus();
    return false;
  }

  async folderAction() {
    if (this.folderBusy) return;
    if (this.folderStatus === 'connected') {
      await this.syncAllAttachments(false);
      return;
    }
    if (this.folderStatus === 'prompt') {
      this.folderBusy = true;
      this.renderFolderStatus();
      const ok = await this.ensureFolderPermission(true);
      this.folderBusy = false;
      this.renderFolderStatus();
      if (ok) await this.syncAllAttachments(false);
      else this.toast('文件夹授权未恢复', '请重新绑定 D:\\' + VOUCHER_FOLDER + '。');
      return;
    }
    if (this.folderStatus === 'unsupported') {
      this.toast('当前浏览器无法直写文件夹', '附件仍保存在本机，可在编辑中单独下载。建议使用 Chrome / Edge。');
      return;
    }
    await this.bindVoucherFolder();
  }

  async bindVoucherFolder() {
    if (this.folderBusy) return;
    if (this.folderStatus === 'unsupported') {
      this.toast('当前浏览器不支持文件夹直写', '请使用 Chrome / Edge，或单独下载附件。');
      return;
    }
    this.folderBusy = true;
    this.renderFolderStatus();
    try {
      const picked = await window.showDirectoryPicker({ id: 'goodwork-voucher', mode: 'readwrite' });
      let target = picked;
      if (picked.name !== VOUCHER_FOLDER) {
        target = await picked.getDirectoryHandle(VOUCHER_FOLDER, { create: true });
      }
      let perm = await this.queryPermission(target);
      if (perm !== 'granted' && target.requestPermission) perm = await target.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') throw new Error('未获得文件夹写入权限');
      this.folderHandle = target;
      this.folderStatus = 'connected';
      await dbPut('meta', { key: 'voucherDir', value: target, name: target.name });
      this.toast('凭证文件夹已连接', '附件保存时会自动写入「车房凭证」文件夹。', 'ok');
      this.renderFolderStatus();
      await this.syncAllAttachments(false);
    } catch (err) {
      if (err?.name === 'AbortError') {
        this.folderStatus = this.folderHandle ? 'connected' : 'unbound';
      } else {
        console.warn('绑定凭证文件夹失败', err);
        this.folderStatus = this.folderHandle ? 'prompt' : 'unbound';
        this.toast('文件夹绑定失败', err?.message || '请在浏览器弹窗中选择 D 盘或车房凭证文件夹。');
      }
      this.renderFolderStatus();
    } finally {
      this.folderBusy = false;
      this.renderFolderStatus();
    }
  }

  async syncAllAttachments(silent = false) {
    if (this.syncing) return;
    if (!this.folderHandle) return;
    const ok = await this.ensureFolderPermission(true);
    if (!ok) { this.toast('需要文件夹写入权限', '请点击「恢复授权」后重试。'); return; }
    this.syncing = true;
    this.folderBusy = true;
    this.renderFolderStatus();
    let count = 0;
    let failed = 0;
    try {
      for (const task of this.tasks) {
        for (let i = 0; i < task.attachments.length; i++) {
          const meta = task.attachments[i];
          if (meta.written) continue;
          const blob = await this.ensureAttachmentBlob(meta);
          if (!blob) continue;
          try {
            const fileName = await this.writeVoucherFile(task, blob, meta.name, i);
            meta.written = true;
            meta.voucherName = fileName;
            count++;
          } catch (err) {
            failed++;
            console.warn('凭证写入失败', task.id, meta.name, err);
          }
        }
      }
      if (count) this.persistTasks();
      this.renderAll({ animate: false });
      if (!silent || count || failed) {
        if (count) this.toast('附件已写入凭证文件夹', `成功写入 ${count} 个文件${failed ? `，${failed} 个失败` : ''}。`, 'ok');
        else if (failed) this.toast('附件写入失败', '请检查文件夹权限后重试。');
        else this.toast('没有需要同步的附件', '当前所有附件都已写入或尚未上传。');
      }
    } finally {
      this.syncing = false;
      this.folderBusy = false;
      this.renderFolderStatus();
    }
  }

  voucherFileName(task, originalName, index) {
    const date = dateKeyOf(task.appliedAt);
    const person = sanitizeNamePart(task.applicant);
    const amount = money(task.amount).replace(/,/g, '');
    const dept = sanitizeNamePart(task.department);
    const ext = fileExtension(originalName);
    const suffix = index > 0 ? `_${index + 1}` : '';
    return `${date}_${person}_${amount}_${dept}${suffix}${ext}`;
  }

  async writeVoucherFile(task, blob, originalName, index) {
    if (!this.folderHandle) throw new Error('未绑定凭证文件夹');
    const fileName = this.voucherFileName(task, originalName, index);
    const fh = await this.folderHandle.getFileHandle(fileName, { create: true });
    const writable = await fh.createWritable();
    await writable.write(blob);
    await writable.close();
    return fileName;
  }

  renderFolderStatus() {
    if (!this.el.folderStatus || !this.el.folderBtn) return;
    const map = {
      checking: ['正在检查凭证文件夹…', '检查中', 'is-muted'],
      unbound: ['未绑定 · 首次需授权', '绑定', ''],
      connected: ['已连接 · 自动写入 D:\\' + VOUCHER_FOLDER, this.folderBusy ? '同步中…' : '同步', 'is-ok'],
      prompt: ['写入授权已过期 · 请恢复', '恢复授权', 'is-warn'],
      denied: ['没有写入授权', '重新绑定', 'is-warn'],
      unsupported: ['当前浏览器不支持直写文件夹', '使用 Chrome / Edge', 'is-muted'],
    };
    const [text, btnText, cls] = map[this.folderStatus] || map.unbound;
    this.el.folderStatus.textContent = text;
    this.el.folderStatus.className = cls;
    this.el.folderBtn.textContent = this.folderBusy ? '请稍候…' : btnText;
    this.el.folderBtn.title = this.folderStatus === 'unbound'
      ? '绑定 D:\\' + VOUCHER_FOLDER + '（首次需要手动授权一次）'
      : this.folderStatus === 'connected'
        ? '将尚未写入的附件同步到 D:\\' + VOUCHER_FOLDER
        : btnText;
    this.el.folderBtn.disabled = this.folderBusy || this.folderStatus === 'unsupported';
    this.el.folderBtn.classList.toggle('is-ok', this.folderStatus === 'connected');
    const note = $('#rbFolderNote', this.el.form);
    if (note) {
      note.innerHTML = this.folderStatus === 'connected'
        ? '已连接「车房凭证」文件夹，保存时附件会自动写入 D 盘。'
        : '附件会保存在本机；绑定 D:\\' + VOUCHER_FOLDER + ' 后自动写入。';
    }
  }

  /* ---------------- 统计 ---------------- */

  computeStats(tasks) {
    const sum = (arr, fn = (t) => t.amount) => arr.reduce((s, t) => s + (Number(fn(t)) || 0), 0);
    const statusCounts = Object.fromEntries(STATUS_LIST.map((s) => [s.id, tasks.filter((t) => t.status === s.id).length]));
    const statusAmounts = Object.fromEntries(STATUS_LIST.map((s) => [s.id, sum(tasks.filter((t) => t.status === s.id))]));
    const invoiceCount = tasks.filter((t) => t.hasInvoice).length;
    const highValueTasks = tasks.filter((t) => t.highValuePart);
    const fileCount = tasks.reduce((s, t) => s + (t.attachments?.length || 0), 0);
    const deptMap = new Map();
    for (const t of tasks) {
      if (!deptMap.has(t.department)) deptMap.set(t.department, []);
      deptMap.get(t.department).push(t);
    }
    const depts = DEPARTMENTS.filter((d) => deptMap.has(d)).map((department) => {
      const arr = deptMap.get(department);
      const catMap = new Map();
      for (const t of arr) {
        if (!catMap.has(t.category)) catMap.set(t.category, []);
        catMap.get(t.category).push(t);
      }
      const categories = [...catMap.entries()].map(([category, list]) => ({
        category,
        count: list.length,
        amount: sum(list),
        pending: sum(list.filter((t) => t.status === 'pending')),
        reimbursed: sum(list.filter((t) => t.status === 'reimbursed')),
        supplemented: sum(list.filter((t) => t.status === 'supplemented')),
        invoice: list.filter((t) => t.hasInvoice).length,
        highValue: list.filter((t) => t.highValuePart).length,
      })).sort((a, b) => b.amount - a.amount);
      return {
        department,
        count: arr.length,
        amount: sum(arr),
        pending: sum(arr.filter((t) => t.status === 'pending')),
        reimbursed: sum(arr.filter((t) => t.status === 'reimbursed')),
        supplemented: sum(arr.filter((t) => t.status === 'supplemented')),
        invoice: arr.filter((t) => t.hasInvoice).length,
        highValue: arr.filter((t) => t.highValuePart).length,
        files: arr.reduce((s, t) => s + (t.attachments?.length || 0), 0),
        categories,
      };
    }).sort((a, b) => DEPARTMENTS.indexOf(a.department) - DEPARTMENTS.indexOf(b.department));
    const empMap = new Map();
    for (const t of tasks) {
      if (!empMap.has(t.applicant)) empMap.set(t.applicant, []);
      empMap.get(t.applicant).push(t);
    }
    const employees = [...empMap.entries()].map(([name, arr]) => ({
      name,
      count: arr.length,
      amount: sum(arr),
      pending: sum(arr.filter((t) => t.status === 'pending')),
      reimbursed: sum(arr.filter((t) => t.status === 'reimbursed')),
      supplemented: sum(arr.filter((t) => t.status === 'supplemented')),
      noInvoice: arr.filter((t) => !t.hasInvoice).length,
      highValue: arr.filter((t) => t.highValuePart).length,
      files: arr.reduce((s, t) => s + (t.attachments?.length || 0), 0),
    })).sort((a, b) => b.amount - a.amount);
    return {
      count: tasks.length,
      amount: sum(tasks),
      statusCounts,
      statusAmounts,
      invoiceCount,
      invoiceRate: tasks.length ? invoiceCount / tasks.length : 0,
      highValueCount: highValueTasks.length,
      highValueAmount: sum(highValueTasks),
      fileCount,
      departments: depts,
      employees,
      tasks,
    };
  }

  reportHtml(stats) {
    if (!stats.count) {
      return `<div class="rb-report-empty"><span>RANGE EMPTY</span><h3>该时间范围内没有报销记录</h3><p>调整顶部导出时间范围，或回到看板创建一个新的报销申请。</p></div>`;
    }
    const topDept = stats.departments.slice().sort((a, b) => b.amount - a.amount)[0];
    const topEmployee = stats.employees[0];
    const topCategory = stats.departments.flatMap((d) => d.categories.map((c) => ({ department: d.department, ...c }))).sort((a, b) => b.amount - a.amount)[0];
    const deptRows = stats.departments.flatMap((d) => [
      ...d.categories.map((c) => `
        <tr>
          <td class="rb-report-dept">${esc(d.department)}</td>
          <td>${esc(c.category)}</td>
          <td class="num">${c.count}</td>
          <td class="num strong">¥${money(c.amount)}</td>
          <td class="num">¥${money(c.pending)}</td>
          <td class="num">¥${money(c.reimbursed)}</td>
          <td class="num">¥${money(c.supplemented)}</td>
          <td class="num">${c.invoice}</td>
          <td class="num">${c.highValue}</td>
        </tr>
      `),
      `<tr class="rb-report-subtotal">
        <td class="rb-report-dept">${esc(d.department)} · 小计</td>
        <td>全部分类</td>
        <td class="num">${d.count}</td>
        <td class="num strong">¥${money(d.amount)}</td>
        <td class="num">¥${money(d.pending)}</td>
        <td class="num">¥${money(d.reimbursed)}</td>
        <td class="num">¥${money(d.supplemented)}</td>
        <td class="num">${d.invoice}</td>
        <td class="num">${d.highValue}</td>
      </tr>`,
    ]).join('');
    const empRows = stats.employees.map((e) => `
      <tr>
        <td class="rb-report-dept">${esc(e.name)}</td>
        <td class="num">${e.count}</td>
        <td class="num strong">¥${money(e.amount)}</td>
        <td class="num">¥${money(e.pending)}</td>
        <td class="num">¥${money(e.reimbursed)}</td>
        <td class="num">${e.noInvoice}</td>
        <td class="num">${e.highValue}</td>
      </tr>
    `).join('');
    const attachments = stats.tasks.flatMap((t) => (t.attachments || []).map((a) => ({
      date: dateKeyOf(t.appliedAt), applicant: t.applicant, department: t.department,
      amount: t.amount, name: a.name, size: a.size, written: a.written,
    })));
    const attachmentRows = attachments.length
      ? attachments.map((a) => `
        <tr>
          <td>${esc(a.date)}</td><td>${esc(a.applicant)}</td><td>${esc(a.department)}</td>
          <td class="num">¥${money(a.amount)}</td><td>${esc(a.name)}</td><td class="num">${formatBytes(a.size)}</td>
          <td>${a.written ? '已写入 D 盘' : '本地暂存'}</td>
        </tr>`).join('')
      : '<tr><td colspan="7" class="rb-report-none">该范围内没有附件</td></tr>';
    return `
      <div class="rb-report-metrics">
        <div class="rb-report-metric hero"><span>报销总额</span><b>¥${money(stats.amount)}</b><small>${stats.count} 笔申请</small></div>
        <div class="rb-report-metric"><span>待报销</span><b>¥${money(stats.statusAmounts.pending)}</b><small>${stats.statusCounts.pending} 笔</small></div>
        <div class="rb-report-metric"><span>已报销</span><b>¥${money(stats.statusAmounts.reimbursed)}</b><small>${stats.statusCounts.reimbursed} 笔</small></div>
        <div class="rb-report-metric"><span>已补充附件</span><b>¥${money(stats.statusAmounts.supplemented)}</b><small>${stats.statusCounts.supplemented} 笔</small></div>
        <div class="rb-report-metric"><span>有发票比例</span><b>${Math.round(stats.invoiceRate * 100)}%</b><small>${stats.invoiceCount} / ${stats.count}</small></div>
        <div class="rb-report-metric"><span>高额配件成本</span><b>¥${money(stats.highValueAmount)}</b><small>${stats.highValueCount} 笔 · ${stats.fileCount} 个附件</small></div>
      </div>
      <div class="rb-report-highlights">
        <div><span>金额最高部门</span><b>${esc(topDept?.department || '—')}</b><em>¥${money(topDept?.amount || 0)}</em></div>
        <div><span>金额最高员工</span><b>${esc(topEmployee?.name || '—')}</b><em>¥${money(topEmployee?.amount || 0)}</em></div>
        <div><span>金额最高分类</span><b>${esc(topCategory ? `${topCategory.department} / ${topCategory.category}` : '—')}</b><em>¥${money(topCategory?.amount || 0)}</em></div>
      </div>
      <section class="rb-report-section">
        <div class="rb-report-section-head"><div><span>DEPARTMENT × CATEGORY</span><h3>部门 · 报销分类统计</h3></div><p>按部门拆分到每个报销分类，并附小计。</p></div>
        <div class="rb-report-table-wrap">
          <table class="rb-report-table">
            <thead><tr><th>部门</th><th>报销分类</th><th>笔数</th><th>合计金额</th><th>待报销</th><th>已报销</th><th>已补充</th><th>有发票</th><th>高额配件</th></tr></thead>
            <tbody>${deptRows}</tbody>
          </table>
        </div>
      </section>
      <section class="rb-report-section">
        <div class="rb-report-section-head"><div><span>EMPLOYEE SUMMARY</span><h3>员工报销金额统计</h3></div><p>按申请人员汇总金额、状态与无发票笔数。</p></div>
        <div class="rb-report-table-wrap">
          <table class="rb-report-table">
            <thead><tr><th>报销人员</th><th>笔数</th><th>合计金额</th><th>待报销</th><th>已报销</th><th>无发票</th><th>高额配件</th></tr></thead>
            <tbody>${empRows}</tbody>
          </table>
        </div>
      </section>
      <section class="rb-report-section">
        <div class="rb-report-section-head"><div><span>VOUCHER FILES</span><h3>附件与凭证清单</h3></div><p>导出 Excel 时附件名称会一并写入明细表。</p></div>
        <div class="rb-report-table-wrap">
          <table class="rb-report-table">
            <thead><tr><th>日期</th><th>报销人员</th><th>部门</th><th>金额</th><th>附件</th><th>大小</th><th>写入状态</th></tr></thead>
            <tbody>${attachmentRows}</tbody>
          </table>
        </div>
      </section>
      <div class="rb-report-foot">统计范围：${esc(this.exportStart)} 至 ${esc(this.exportEnd)} · 生成于 ${localTimestamp()} · GOODWORK FINANCE OS</div>
    `;
  }

  openReport() {
    if (!this.ensureValidRange()) return;
    const stats = this.computeStats(this.rangeTasks());
    this.el.reportRange.textContent = `${this.exportStart} 至 ${this.exportEnd} · ${stats.count} 笔 · ¥${money(stats.amount)}`;
    this.el.reportBody.innerHTML = this.reportHtml(stats);
    this.reportOpen = true;
    this.el.report.classList.add('is-open');
    this.el.report.setAttribute('aria-hidden', 'false');
    this.syncModalBodyClass();
  }

  closeReport(immediate = false) {
    this.reportOpen = false;
    this.el.report.classList.remove('is-open');
    this.el.report.setAttribute('aria-hidden', 'true');
    this.syncModalBodyClass();
  }

  syncModalBodyClass() {
    document.body.classList.toggle(
      'is-reimburse-modal',
      this.reportOpen || this.invoiceOpen || this.statementOpen || this.cloudOpen || this.summaryOpen
        || this.el.preview.classList.contains('is-open')
    );
  }

  /* ---------------- 发票追踪 ---------------- */

  openInvoice() {
    this.invoiceOpen = true;
    this.el.invoice.classList.add('is-open');
    this.el.invoice.setAttribute('aria-hidden', 'false');
    this.syncModalBodyClass();
    this.renderInvoice();
  }

  closeInvoice(immediate = false) {
    this.invoiceOpen = false;
    this.el.invoice.classList.remove('is-open');
    this.el.invoice.setAttribute('aria-hidden', 'true');
    this.syncModalBodyClass();
  }

  invoiceFilteredTasks(tab) {
    const base = (tab === 'received' ? this.invoiceReceivedTasks() : this.invoicePendingTasks())
      .filter((t) => this.invoiceFilterApplicant === 'all' || t.applicant === this.invoiceFilterApplicant);
    return base
      .filter((t) => {
        const key = dateKeyOf(t.appliedAt);
        if (this.invoiceFilterStart && key < this.invoiceFilterStart) return false;
        if (this.invoiceFilterEnd && key > this.invoiceFilterEnd) return false;
        return true;
      })
      .sort((a, b) => String(b.appliedAt).localeCompare(String(a.appliedAt)));
  }

  renderInvoice() {
    const pending = this.invoicePendingTasks();
    const received = this.invoiceReceivedTasks();
    this.el.invoicePendingCount.textContent = String(pending.length);
    this.el.invoiceReceivedCount.textContent = String(received.length);
    const pendingAmount = pending.reduce((s, t) => s + t.amount, 0);
    this.el.invoiceMeta.textContent = `自动抓取「已报销 + 有发票」记录 · 未取得 ${pending.length} 笔 · 待收发票金额 ¥${money(pendingAmount)}`;

    const allInvoiceTasks = [...pending, ...received];
    const names = [...new Set(allInvoiceTasks.map((t) => t.applicant).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    if (this.invoiceFilterApplicant !== 'all' && !names.includes(this.invoiceFilterApplicant)) {
      this.invoiceFilterApplicant = 'all';
    }
    this.el.invoiceApplicantEl.innerHTML = [
      '<option value="all">全部申请人</option>',
      ...names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`),
    ].join('');
    this.el.invoiceApplicantEl.value = this.invoiceFilterApplicant;
    this.el.invoiceStartEl.value = this.invoiceFilterStart;
    this.el.invoiceEndEl.value = this.invoiceFilterEnd;

    $$('.rb-invoice-tab', this.root).forEach((b) => b.classList.toggle('is-active', b.dataset.tab === this.invoiceTab));

    const tasks = this.invoiceFilteredTasks(this.invoiceTab);
    if (!tasks.length) {
      this.el.invoiceBody.innerHTML = `
        <div class="rb-invoice-empty">
          <span>NO RECORDS</span>
          <h3>${this.invoiceTab === 'pending' ? '没有未取得发票的记录' : '还没有已取得发票的记录'}</h3>
          <p>${this.invoiceTab === 'pending'
            ? '当「已报销」列中出现有发票的申请时，会自动生成待取得发票记录。'
            : '在「未取得发票」中点击「已取得发票」后，记录会归档到这里。'}</p>
        </div>`;
      return;
    }
    this.el.invoiceBody.innerHTML = tasks.map((t) => {
      const vouchers = t.attachments?.length
        ? t.attachments.map((a) => `
            <button type="button" class="rb-inv-voucher" data-download-attach="${esc(a.id)}" title="下载凭证附件">
              ${isImageFile({ name: a.name, type: a.type }) ? ICON.image : ICON.file}
              <span>${esc(a.voucherName || a.name)}</span>
            </button>`).join('')
        : '<span class="rb-inv-novoucher">无凭证附件</span>';
      return `
        <article class="rb-inv-row">
          <div class="rb-inv-main">
            <div class="rb-inv-line">
              <span class="rb-inv-avatar">${esc(t.applicant.slice(0, 1) || '?')}</span>
              <b>${esc(t.applicant)}</b>
              <em>${formatDateTime(t.appliedAt)}</em>
              <span class="rb-badge">${esc(t.department)} · ${esc(t.category)}</span>
              <span class="rb-badge rb-badge--ok">有发票</span>
            </div>
            <p class="rb-inv-content">${esc(t.content) || '未填写报销内容'}</p>
            <div class="rb-inv-vouchers">${vouchers}</div>
          </div>
          <div class="rb-inv-side">
            <b class="rb-inv-amount">¥${money(t.amount)}</b>
            ${this.invoiceTab === 'pending'
              ? `<button type="button" class="rb-btn primary" data-rb="invoice-mark" data-id="${esc(t.id)}">${ICON.check}<span>已取得发票</span></button>`
              : `<span class="rb-inv-done">${ICON.check} 已取得 · ${formatDateTime(t.invoiceReceivedAt)}</span>`}
          </div>
        </article>`;
    }).join('');
  }

  markInvoiceReceived(id) {
    const task = this.tasks.find((t) => t.id === id && t.status === 'reimbursed' && t.hasInvoice);
    if (!task || task.invoiceReceived) return;
    task.invoiceReceived = true;
    task.invoiceReceivedAt = new Date().toISOString();
    task.updatedAt = new Date().toISOString();
    this.persistTasks();
    this.renderInvoiceBadge();
    this.renderInvoice();
    this.toast('已标记取得发票', `${task.applicant} · ¥${money(task.amount)} 已移入「已取得发票」。`, 'ok');
  }

  /* ---------------- 月度财务报表 ---------------- */

  openStatement() {
    this.statementOpen = true;
    this.statementMonth = this.statementMonth || currentMonthValue();
    this.el.statementMonthEl.value = this.statementMonth;
    this.el.statement.classList.add('is-open');
    this.el.statement.setAttribute('aria-hidden', 'false');
    this.syncModalBodyClass();
    this.renderStatement();
  }

  closeStatement(immediate = false) {
    this.statementOpen = false;
    this.el.statement.classList.remove('is-open');
    this.el.statement.setAttribute('aria-hidden', 'true');
    this.syncModalBodyClass();
  }

  /* ---------------- 腾讯云开发同步 ---------------- */

  getCloudState() {
    return {
      workspace: 'GOODWORK 古德車房',
      schemaVersion: 1,
      tasks: this.tasks.map((t) => ({ ...t })),
      processedEvents: this.processedEvents.map((e) => ({ ...e })),
    };
  }

  applyCloudState(state, meta = {}) {
    if (!state || !Array.isArray(state.tasks)) return;
    this.applyingCloud = true;
    try {
      const localWritten = new Map();
      for (const task of this.tasks) {
        for (const att of task.attachments || []) {
          if (att.written) localWritten.set(att.id, { written: true, voucherName: att.voucherName || '' });
        }
      }
      const rawIncoming = state.tasks
        .filter((t) => t?.status !== 'cancelled' && t?.serverStatus !== 'cancelled')
        .map((t) => this.normalizeTask(t));
      // 🔧 云端若残留内置示例任务，过滤掉并顺手删除，避免再次回到界面
      const sampleIds = new Set(rawIncoming.filter((t) => isSampleTask(t)).map((t) => t.id));
      // 已撤销申请不再展示，也不进入本地缓存（服务端可能仍返回历史 cancelled 记录）
      const incoming = rawIncoming.filter((t) => !sampleIds.has(t.id) && t.serverStatus !== 'cancelled');
      for (const task of incoming) {
        for (const att of task.attachments || []) {
          const local = localWritten.get(att.id);
          if (local) {
            att.written = local.written;
            att.voucherName = local.voucherName;
          }
        }
      }
      // 🔧 内容没有实际变化时跳过重渲染，避免轮询每 3 秒刷新一次导致界面闪烁
      const sigOf = (tasks) => tasks.map((t) => [
        t.id, t.status, t.serverStatus, t.legacyUnclaimed ? 1 : 0,
        t.amount, t.applicant, t.department, t.category, t.appliedAt,
        t.order, t.updatedAt, t.hasInvoice, t.invoiceReceived, t.invoiceReceivedAt,
        t.reimbursedAt, t.reimbursedFrom, t.content,
        t.riskFlag ? 1 : 0, t.riskLevel, t.riskAmount, t.riskReason, t.riskSource,
        t.riskReview, t.riskCheckedAt,
        (t.ocrItems || []).map((o) => `${o.attachmentId}:${o.status}:${o.amount}`).join(','),
        (t.attachments || []).map((a) => a.id + ':' + (a.written ? 1 : 0) + ':' + String(a.cloudFileId || '').slice(0, 16)).join('|'),
      ].join('~')).join('\n');
      const nextProc = this.withProcessedBackfill(
        incoming,
        (Array.isArray(state.processedEvents) ? state.processedEvents : [])
          .filter((e) => !sampleIds.has(e.taskId))
      );
      const sameTasks = sigOf(incoming) === sigOf(this.tasks || []);
      const sameProc = JSON.stringify(nextProc) === JSON.stringify(this.processedEvents || []);
      if (sameTasks && sameProc) return;
      this.tasks = incoming;
      this.processedEvents = nextProc;
      try {
        localStorage.setItem(TASKS_KEY, JSON.stringify(this.tasks));
        localStorage.setItem(PROCESSED_KEY, JSON.stringify(this.processedEvents));
      } catch (err) {
        console.warn('云端数据写入本地失败', err);
      }
      this.renderAll({ animate: false });
      // 云端残留的示例任务：异步清除（写入墓碑，避免其它设备再同步回来）
      if (sampleIds.size) {
        for (const id of sampleIds) {
          try {
            Promise.resolve(this.cloud?.recordDeletion(id)).catch(() => {});
          } catch { /* noop */ }
        }
      }
      if (!meta.silent) {
        this.toast(
          '云端数据已同步',
          `${this.tasks.length} 笔记录 · ${this.processedEvents.length} 条已处理${meta.updatedAt ? ` · ${localDateTimeFromIso(meta.updatedAt)}` : ''}`,
          'ok'
        );
      }
    } finally {
      this.applyingCloud = false;
    }
  }

  onCloudStatus(status, detail = {}) {
    if (!this.el.cloudBtn) return;
    const labels = {
      disabled: '云同步',
      'need-login': '需登录',
      connecting: '连接中',
      syncing: '同步中',
      connected: '已连接',
      error: '同步异常',
      offline: '离线',
    };
    const label = labels[status] || '云同步';
    this.el.cloudLabel.textContent = label;
    this.el.cloudBtn.dataset.status = status;
    this.el.cloudBtn.classList.toggle('is-connected', status === 'connected');
    this.el.cloudBtn.classList.toggle('is-syncing', status === 'connecting' || status === 'syncing');
    this.el.cloudBtn.classList.toggle('is-error', status === 'error');
    this.el.cloudBtn.classList.toggle('is-warn', status === 'need-login');
    this.el.cloudBtn.title = detail.message
      ? `云同步：${detail.message}`
      : `腾讯云开发 · ${label}`;
    if (this.el.moreCloud) this.el.moreCloud.textContent = label;
    if (this.cloudOpen) this.renderCloudSettings();
  }

  /* ---------------- 系统自检 ---------------- */
  scheduleDailyCheck() {
    if (!window.__AUTH_USER__ || window.__AUTH_USER__.role !== 'admin') return;
    clearTimeout(this._dailyCheckTimer);
    this._dailyCheckTimer = setTimeout(async () => {
      if (!this.cloud || !this.cloud.isConnected || !this.cloud.isConnected()) {
        this.scheduleDailyCheck();
        return;
      }
      const logs = loadLogs();
      if (logs[0] && logs[0].date === todayKey()) {
        this._selfCheckLog = logs[0];
        this.updateSelfCheckDot();
        return;
      }
      try { await this.runSelfCheck(true); } catch (e) { console.warn('每日自检失败', e); }
    }, 4000);
  }

  async runSelfCheck(save = true) {
    const btn = this.el.selfCheckModal?.querySelector('[data-rb="selfcheck-run"]');
    if (btn) { btn.disabled = true; btn.textContent = '体检中…'; }
    try {
      const log = await runChecks({ cloud: this.cloud, tasks: this.tasks, user: window.__AUTH_USER__ });
      this._selfCheckLog = log;
      if (save) saveLog(log);
      this.updateSelfCheckDot();
      this.renderSelfCheck();
      return log;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '重新体检'; }
    }
  }

  updateSelfCheckDot() {
    const dot = this.el.selfCheckDot;
    if (!dot) return;
    const log = this._selfCheckLog || (loadLogs()[0] || null);
    dot.className = 'rb-selfcheck-dot'
      + (log ? (log.overall === 'ok' ? ' ok' : (log.overall === 'fail' ? ' fail' : ' warn')) : '');
    dot.title = log
      ? `${log.date} 自检：${log.overall === 'ok' ? '通过' : (log.overall === 'fail' ? '有异常' : '有提醒')}`
      : '尚未自检';
  }

  openSelfCheck() {
    const modal = this.el.selfCheckModal;
    if (!modal) return;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    const logs = loadLogs();
    this._selfCheckLog = this._selfCheckLog || logs[0] || null;
    this.renderSelfCheck();
    if (!this._selfCheckLog || this._selfCheckLog.date !== todayKey()) {
      this.runSelfCheck(true).catch((e) => console.warn('自检失败', e));
    }
  }

  renderSelfCheck() {
    const log = this._selfCheckLog || (loadLogs()[0] || null);
    const s = this.el.selfCheckSummary;
    const l = this.el.selfCheckList;
    const h = this.el.selfCheckHistory;
    if (!s || !l || !h) return;
    if (!log) {
      s.className = 'rb-sc-summary';
      s.innerHTML = '<p class="rb-sc-empty">还没有自检记录，点“重新体检”开始。</p>';
      l.innerHTML = '';
      h.innerHTML = '';
      return;
    }
    const label = log.overall === 'ok' ? '通过' : (log.overall === 'fail' ? '发现异常' : '有提醒');
    s.className = 'rb-sc-summary ' + log.overall;
    s.innerHTML = `<div><b>${esc(log.date)} ${esc(log.time)}</b><span>${esc(log.version || '')} · ${esc(log.user || '')} · 耗时 ${log.ms || 0} ms</span></div><strong>${label}</strong>`;
    l.innerHTML = (log.checks || []).map((c) => `
      <div class="rb-sc-item ${c.status}">
        <i>${c.status === 'ok' ? '✓' : (c.status === 'warn' ? '!' : '×')}</i>
        <div><b>${esc(c.name)}</b><span>${esc(c.detail)}</span></div>
        <em>${c.ms} ms</em>
      </div>`).join('');
    const logs = loadLogs().slice(0, 14);
    h.innerHTML = logs.map((x) => {
      const fails = (x.checks || []).filter((c) => c.status === 'fail').length;
      const warns = (x.checks || []).filter((c) => c.status === 'warn').length;
      const tag = x.overall === 'ok' ? '通过' : (x.overall === 'fail' ? `${fails} 项异常` : `${warns} 项提醒`);
      return `<button type="button" class="rb-sc-log ${x.date === log.date ? 'active' : ''}" data-sc-date="${esc(x.date)}"><b>${esc(x.date)}</b><span>${tag}</span></button>`;
    }).join('') || '<span class="rb-sc-empty">暂无历史日志</span>';
    h.querySelectorAll('[data-sc-date]').forEach((btn) => {
      btn.onclick = () => {
        const d = btn.getAttribute('data-sc-date');
        const x = loadLogs().find((v) => v.date === d);
        if (x) { this._selfCheckLog = x; this.renderSelfCheck(); }
      };
    });
  }

  openCloudModal() {
    this.cloudOpen = true;
    this.el.cloud.classList.add('is-open');
    this.el.cloud.setAttribute('aria-hidden', 'false');
    this.syncModalBodyClass();
    this.renderCloudSettings(true);
  }

  closeCloudModal(immediate = false) {
    this.cloudOpen = false;
    this.el.cloud.classList.remove('is-open');
    this.el.cloud.setAttribute('aria-hidden', 'true');
    this.syncModalBodyClass();
  }

  renderCloudSettings(populate = false) {
    if (!this.cloud || !this.el.cloudEnv) return;
    const cs = this.cloud;
    if (populate) {
      this.el.cloudEnv.value = cs.envId;
    }
    this.el.cloudAuto.checked = cs.autoSync;
    this.el.cloudDomain.textContent = location.host || location.origin;
    const statusLabels = {
      disabled: '未配置',
      'need-login': '未连接',
      connecting: '连接中',
      syncing: '同步中',
      connected: '已连接',
      error: '同步异常',
      offline: '离线',
    };
    this.el.cloudStatus.textContent = statusLabels[cs.status] || '未配置';
    this.el.cloudStatus.className = `rb-cloud-status is-${cs.status}`;
    this.el.cloudMeta.textContent = cs.isConnected()
      ? `匿名设备 · ${cs.deviceId}`
      : (cs.envId ? '已填写环境，点击连接开始同步' : '填写环境 ID 后连接云开发即可同步');
    this.el.cloudLast.textContent = cs.lastSyncAt
      ? `最近同步 ${localDateTimeFromIso(cs.lastSyncAt)}`
      : '尚未同步';
    this.el.cloudMessage.textContent = cs.errorDetail || '';
    this.el.cloudMessage.classList.toggle('is-error', !!cs.errorDetail);
    this.el.cloudConnectBtn.disabled = this.cloudBusy || cs.isConnected();
    this.el.cloudDisconnectBtn.disabled = this.cloudBusy || !cs.isConnected();
    const connectLabel = this.el.cloudConnectBtn.querySelector('span');
    if (connectLabel) connectLabel.textContent = this.cloudBusy ? '连接中…' : '连接云开发';
  }

  setCloudBusy(busy) {
    this.cloudBusy = busy;
    this.renderCloudSettings();
  }

  showCloudError(message) {
    if (this.cloud) this.cloud.errorDetail = message;
    if (this.el.cloudMessage) {
      this.el.cloudMessage.textContent = message;
      this.el.cloudMessage.classList.add('is-error');
    }
    this.toast('云同步失败', message);
  }

  clearCloudError() {
    if (this.cloud) this.cloud.errorDetail = '';
    if (this.el.cloudMessage) {
      this.el.cloudMessage.textContent = '';
      this.el.cloudMessage.classList.remove('is-error');
    }
  }

  async cloudConnect() {
    if (this.cloudBusy || !this.cloud) return;
    const envId = this.el.cloudEnv.value.trim();
    if (!envId) {
      this.showCloudError('请先填写云开发环境 ID。');
      return;
    }
    this.clearCloudError();
    this.setCloudBusy(true);
    try {
      await this.cloud.connect({ envId, autoSync: this.el.cloudAuto.checked });
      this.renderCloudSettings();
    } catch (err) {
      this.showCloudError(err.message || '连接云开发失败');
    } finally {
      this.setCloudBusy(false);
    }
  }

  async cloudDisconnect() {
    if (this.cloudBusy || !this.cloud) return;
    this.setCloudBusy(true);
    try {
      await this.cloud.disconnect();
      this.renderCloudSettings();
      this.toast('已断开云开发', '本机数据仍保留，可随时重新连接。');
    } finally {
      this.setCloudBusy(false);
    }
  }

  async cloudUpload() {
    if (!this.cloud?.isConnected()) {
      this.showCloudError('请先连接云开发。');
      return;
    }
    await this.cloud.pushNow({ force: true, override: true });
    this.renderCloudSettings();
  }

  async cloudDownload() {
    if (!this.cloud?.isConnected()) {
      this.showCloudError('请先连接云开发。');
      return;
    }
    try {
      await this.cloud.pullNow();
      this.renderCloudSettings();
    } catch (err) {
      this.showCloudError(err.message || '从云端拉取失败');
    }
  }

  async cloudSyncAttachments() {
    if (!this.cloud?.isConnected()) {
      this.showCloudError('请先连接云开发。');
      return;
    }
    await this.cloud.syncAllAttachments();
    this.renderCloudSettings();
  }

  findAttachmentMeta(id) {
    for (const task of this.tasks) {
      for (const meta of task.attachments || []) {
        if (meta.id === id) return meta;
      }
    }
    return null;
  }

  async ensureAttachmentBlob(meta) {
    if (!meta) return null;
    let blob = null;
    try { blob = await readAttachmentBlob(meta.id); } catch { blob = null; }
    if (blob) return blob;
    if (!meta.cloudFileId || !this.cloud) return null;
    try {
      if (!this.cloud.isConnected()) await this.cloud.init();
      if (!this.cloud.isConnected()) return null;
      const downloaded = await Promise.race([
        this.cloud.downloadAttachment(meta.cloudFileId),
        new Promise((_, reject) => setTimeout(() => reject(new Error('附件下载超时')), 30000)),
      ]);
      if (!downloaded) return null;
      const file = new File([downloaded], meta.name || '附件', {
        type: meta.type || downloaded.type || 'application/octet-stream',
      });
      await storeAttachmentBlob(meta.id, file);
      return file;
    } catch (err) {
      console.warn('云端附件下载失败', meta.name, err?.message || err);
      return null;
    }
  }

  statementTasks(month) {
    const { start, end } = monthRange(month);
    return this.tasks.filter((t) => {
      const key = dateKeyOf(t.appliedAt);
      return key >= start && key <= end && (t.status === 'reimbursed' || t.status === 'supplemented');
    });
  }

  buildStatement(month) {
    const { start, end, year, month: monthNumber, last } = monthRange(month);
    const tasks = this.statementTasks(month);
    const cells = new Map();
    let recognized = 0;
    for (const t of tasks) {
      const { unit, costRow, amount } = mapCostToStatement(t);
      const key = `${costRow}|${unit}`;
      cells.set(key, (cells.get(key) || 0) + amount);
      recognized += amount;
    }
    const rows = MONTHLY_COST_ROWS.map((label, i) => {
      const unitAmounts = {};
      let total = 0;
      for (const u of BUSINESS_UNITS) {
        const value = cells.get(`${label}|${u.key}`) || 0;
        unitAmounts[u.key] = value;
        total += value;
      }
      return { code: i + 2, label, unitAmounts, total };
    });
    const unitTotals = {};
    for (const u of BUSINESS_UNITS) {
      unitTotals[u.key] = rows.reduce((s, r) => s + (r.unitAmounts[u.key] || 0), 0);
    }
    const grand = rows.reduce((s, r) => s + r.total, 0);
    return {
      month, start, end, year, monthNumber, last,
      label: `${year}.${pad(monthNumber)}`,
      tasks, count: tasks.length, recognized, rows, unitTotals, grand,
      generatedAt: localTimestamp(),
    };
  }

  statementHtml(data) {
    const unit = (v) => (v > 0 ? money(v) : '');
    const unitHeads = BUSINESS_UNITS.map((u) => `<th>${u.label}</th>`).join('');
    const rows = data.rows.map((r, i) => `
      <tr>
        <td class="is-code">${r.code}</td>
        ${i === 0 ? `<td rowspan="${data.rows.length}" class="is-groupcell">运营支出</td>` : ''}
        <td class="is-item">${r.label}</td>
        ${BUSINESS_UNITS.map((u) => `<td class="is-money">${unit(r.unitAmounts[u.key])}</td>`).join('')}
        <td class="is-money is-total">${unit(r.total)}</td>
      </tr>`).join('');
    return `
      <div class="rb-fin-paper">
        <div class="rb-fin-head">
          <div class="rb-fin-meta">
            <span>编制对象：GOOD WORK</span>
            <span>编制人：财务部</span>
            <span>统计口径：当月已报销成本（含已补充附件）</span>
          </div>
          <div class="rb-fin-title-wrap">
            <h3>GOODWORK 车房现金流量表</h3>
            <span>CASH FLOW STATEMENT · ${data.label}</span>
          </div>
          <div class="rb-fin-meta is-right">
            <span>编制月份：${data.label}</span>
            <span>账期：${data.start} 至 ${data.end}</span>
            <span>文件编号：1000 Y008</span>
          </div>
        </div>
        ${data.count === 0 ? '<div class="rb-fin-empty-note">本月暂无已报销成本，表格按标准模板展示；将待报销记录拖入「已报销」后即可自动填入。</div>' : ''}
        <div class="rb-fin-table-wrap">
          <table class="rb-fin-table">
            <colgroup>
              <col class="col-code" />
              <col class="col-group" />
              <col class="col-item" />
              ${BUSINESS_UNITS.map(() => '<col class="col-unit" />').join('')}
              <col class="col-total" />
            </colgroup>
            <thead>
              <tr>
                <th class="is-code">行次</th>
                <th colspan="2">项目</th>
                ${unitHeads}
                <th class="is-total">总额</th>
              </tr>
            </thead>
            <tbody>
              <tr class="is-group">
                <td class="is-code">1</td>
                <td colspan="2" class="is-center">实际收入</td>
                ${BUSINESS_UNITS.map(() => '<td></td>').join('')}
                <td class="is-total"></td>
              </tr>
              ${rows}
              <tr class="is-subtotal">
                <td class="is-code">32</td>
                <td colspan="2" class="is-center">小计</td>
                ${BUSINESS_UNITS.map((u) => `<td class="is-money">${money(data.unitTotals[u.key] || 0)}</td>`).join('')}
                <td class="is-money is-total">${money(data.grand)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="rb-fin-foot">
          <span>共 ${data.count} 笔已报销成本 · 已识别金额 ¥${money(data.recognized)}</span>
          <span>生成于 ${data.generatedAt} · 成本分类自动映射</span>
        </div>
      </div>`;
  }

  renderStatement() {
    const data = this.buildStatement(this.statementMonth);
    this.el.statementMonthEl.value = this.statementMonth;
    this.el.statementMeta.textContent = `${data.label} · 账期 ${data.start} 至 ${data.end} · ${data.count} 笔已报销成本 · ¥${money(data.grand)}`;
    this.el.statementBody.innerHTML = this.statementHtml(data);
    this._statementData = data;
  }

  /** 月度现金流量表（ExcelJS 版）：成本明细的附件列直接嵌入缩略图 */
  buildStatementWorkbookExcelJS(ExcelJS, data, attachmentData = { byTask: new Map() }) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'GOODWORK FINANCE OS';
    wb.created = new Date();
    const units = BUSINESS_UNITS;
    const thin = { style: 'thin', color: { argb: 'FF7F7F7F' } };
    const border = { top: thin, bottom: thin, left: thin, right: thin };
    const bodyFont = { name: '宋体', size: 10, color: { argb: 'FF1F1F1F' } };
    const headFont = { name: '宋体', size: 10, bold: true, color: { argb: 'FF1F1F1F' } };
    const linkFont = { name: '宋体', size: 10, color: { argb: 'FF1F5FA8' }, underline: true };
    const grayFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7E6E6' } };
    const goldFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F0DE' } };
    const moneyFmt = '#,##0.00';
    const links = [];
    const previewLinks = [];

    // 先规划「成本明细」分组所在行号，供报表数字跳转
    const buckets = new Map();
    for (const t of data.tasks) {
      const { unit, costRow, amount } = mapCostToStatement(t);
      const key = `${costRow}|${unit}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ t, amount });
    }
    const groups = [];
    let cursor = 5; // 标题 1 + 信息 2~4 + 表头 4，首组从第 5 行开始
    for (const r of data.rows) {
      for (const u of units) {
        const list = buckets.get(`${r.label}|${u.key}`);
        if (!list || !list.length) continue;
        list.sort((a, b) => String(a.t.appliedAt).localeCompare(String(b.t.appliedAt)));
        const sum = list.reduce((s, x) => s + x.amount, 0);
        groups.push({ label: r.label, unit: u, list, sum, headerRow: cursor });
        cursor += 1 + list.length;
      }
    }
    const groupByKey = new Map(groups.map((g) => [`${g.label}|${g.unit.key}`, g]));
    const firstGroupByRow = new Map();
    for (const g of groups) if (!firstGroupByRow.has(g.label)) firstGroupByRow.set(g.label, g);

    /* ---------- 月度现金流量表 ---------- */
    const ws = wb.addWorksheet('月度现金流量表');
    ws.columns = [
      { width: 6 }, { width: 10 }, { width: 27 },
      ...units.map(() => ({ width: 14 })), { width: 16 },
    ];
    const addRow = (values, height) => {
      const row = ws.addRow(values);
      if (height) row.height = height;
      return row;
    };
    const title = addRow(['GOODWORK 车房现金流量表'], 30);
    ws.mergeCells(`A${title.number}:K${title.number}`);
    title.getCell(1).font = { name: '宋体', size: 16, bold: true, color: { argb: 'FF111111' } };
    title.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

    const addMeta = (left, right) => {
      const row = addRow([left, '', '', '', '', '', '', '', right, '', ''], 17);
      ws.mergeCells(`A${row.number}:C${row.number}`);
      ws.mergeCells(`I${row.number}:K${row.number}`);
      const font = { name: '宋体', size: 9, color: { argb: 'FF444444' } };
      row.getCell(1).font = font;
      row.getCell(9).font = font;
      return row;
    };
    addMeta('编制对象：GOOD WORK', `编制月份：${data.label}`);
    addMeta('编制人：财务部', `账期：${data.start} 至 ${data.end}`);
    addMeta('统计口径：当月已报销成本（含已补充附件）', '文件编号：1000 Y008');

    const header = addRow(['行次', '项目', '', ...units.map((u) => u.label), '总额'], 25);
    ws.mergeCells(`B${header.number}:C${header.number}`);
    for (let c = 1; c <= 11; c++) {
      const cell = header.getCell(c);
      cell.font = headFont;
      cell.fill = grayFill;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = border;
    }

    const income = addRow(['1', '实际收入', '', '', '', '', '', '', '', '', ''], 18);
    ws.mergeCells(`B${income.number}:C${income.number}`);
    for (let c = 1; c <= 11; c++) {
      const cell = income.getCell(c);
      cell.font = bodyFont;
      cell.fill = grayFill;
      cell.border = border;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }

    const firstDataRow = 7;
    data.rows.forEach((r, i) => {
      const values = [
        r.code,
        i === 0 ? '运营支出' : '',
        r.label,
        ...units.map((u) => (r.unitAmounts[u.key] > 0 ? r.unitAmounts[u.key] : '')),
        r.total > 0 ? r.total : '',
      ];
      const row = addRow(values, 18);
      for (let c = 1; c <= 11; c++) {
        const cell = row.getCell(c);
        cell.font = bodyFont;
        cell.border = border;
        cell.alignment = {
          horizontal: c === 3 ? 'left' : (c >= 4 ? 'right' : 'center'),
          vertical: 'middle',
          indent: c === 3 ? 1 : 0,
        };
        if (c >= 4) cell.numFmt = moneyFmt;
      }
    });
    if (data.rows.length) {
      ws.mergeCells(`B${firstDataRow}:B${firstDataRow + data.rows.length - 1}`);
      ws.getCell(firstDataRow, 2).alignment = { horizontal: 'center', vertical: 'middle' };
    }

    const subtotal = addRow(['32', '小计', '', ...units.map((u) => data.unitTotals[u.key] || 0), data.grand], 20);
    ws.mergeCells(`B${subtotal.number}:C${subtotal.number}`);
    for (let c = 1; c <= 11; c++) {
      const cell = subtotal.getCell(c);
      cell.font = headFont;
      cell.fill = grayFill;
      cell.border = border;
      cell.alignment = { horizontal: c >= 4 ? 'right' : 'center', vertical: 'middle' };
      if (c >= 4) cell.numFmt = moneyFmt;
    }

    addRow([], 10);
    const note = addRow(['说明：点击表内金额可跳转至「成本明细」对应分类；成本按报销分类自动映射，待报销记录不计入本表。'], 24);
    ws.mergeCells(`A${note.number}:K${note.number}`);
    note.getCell(1).font = { name: '宋体', size: 9, italic: true, color: { argb: 'FF666666' } };
    note.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    const addLink = (rowNumber, colNumber, location, tooltip) => {
      const cell = ws.getCell(rowNumber, colNumber);
      cell.font = linkFont;
      links.push({
        ref: cell.address,
        location: `'成本明细'!${location}`,
        display: String(cell.value ?? ''),
        tooltip,
      });
    };
    data.rows.forEach((r, i) => {
      const rowNumber = firstDataRow + i;
      units.forEach((u, ui) => {
        const value = r.unitAmounts[u.key] || 0;
        if (value <= 0) return;
        const hit = groupByKey.get(`${r.label}|${u.key}`);
        if (hit) addLink(rowNumber, 4 + ui, `A${hit.headerRow}`, `${r.label} · ${u.label} 明细（${hit.list.length} 笔）`);
      });
      if (r.total > 0) {
        const hit = firstGroupByRow.get(r.label);
        if (hit) addLink(rowNumber, 11, `A${hit.headerRow}`, `${r.label} 全部明细`);
      }
    });
    units.forEach((u, ui) => {
      if ((data.unitTotals[u.key] || 0) > 0) {
        addLink(subtotal.number, 4 + ui, 'A1', `${u.label} 相关明细（见「成本明细」页）`);
      }
    });
    if (data.grand > 0) addLink(subtotal.number, 11, 'A1', '查看全部成本明细');

    /* ---------- 成本明细（附件列嵌入缩略图） ---------- */
    const ds = wb.addWorksheet('成本明细');
    [8, 16, 13, 10, 10, 14, 12, 18, 12, 46, 44, 14].forEach((w, i) => { ds.getColumn(i + 1).width = w; });

    const dTitle = ds.addRow([`GOODWORK 车房 · 成本明细（${data.label}）`]);
    ds.mergeCells(`A${dTitle.number}:L${dTitle.number}`);
    dTitle.height = 26;
    dTitle.getCell(1).font = { name: '宋体', size: 14, bold: true, color: { argb: 'FF111111' } };
    dTitle.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    const dMeta = ds.addRow([`账期：${data.start} 至 ${data.end}`, '', '', '', `生成于 ${data.generatedAt}`]);
    dMeta.height = 16;
    dMeta.getCell(1).font = { name: '宋体', size: 9, color: { argb: 'FF666666' } };
    dMeta.getCell(5).font = { name: '宋体', size: 9, color: { argb: 'FF666666' } };
    ds.addRow([]);
    const dHead = ds.addRow(['明细号', '成本项目', '业务单元', '申请人', '部门', '报销类别', '金额', '申请日期', '状态', '说明', '附件', '附件预览']);
    dHead.height = 22;
    for (let c = 1; c <= 12; c++) {
      const cell = dHead.getCell(c);
      cell.font = headFont;
      cell.fill = grayFill;
      cell.border = border;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    }

    let seq = 0;
    let embeddedRows = 0;
    for (const g of groups) {
      const gRow = ds.addRow([`【${g.label} · ${g.unit.label}】 共 ${g.list.length} 笔 · 合计 ¥${money(g.sum)}`]);
      ds.mergeCells(`A${gRow.number}:L${gRow.number}`);
      gRow.height = 22;
      for (let c = 1; c <= 12; c++) {
        const cell = gRow.getCell(c);
        cell.fill = goldFill;
        cell.border = border;
        cell.font = { name: '宋体', size: 10, bold: true, color: { argb: 'FF7A5B1E' } };
      }
      gRow.getCell(1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      for (const { t: task, amount } of g.list) {
        seq += 1;
        const row = ds.addRow([
          seq,
          g.label,
          g.unit.label,
          task.applicant || '',
          task.department || '',
          task.category || '',
          amount,
          formatDateTime(task.appliedAt),
          STATUS_LABEL[task.status] || task.status,
          String(task.content || ''),
          '',
          '',
        ]);
        row.height = 20;
        for (let c = 1; c <= 12; c++) {
          const cell = row.getCell(c);
          cell.font = bodyFont;
          cell.border = border;
          cell.alignment = {
            horizontal: c === 10 ? 'left' : (c === 7 || c === 8 ? 'right' : 'center'),
            vertical: 'middle',
            wrapText: c === 10,
            indent: c === 10 ? 1 : 0,
          };
          if (c === 7) cell.numFmt = moneyFmt;
        }
        const section = attachmentData.byTask?.get(task.id);
        const cell = row.getCell(11);
        const linkCell = row.getCell(12);
        if (section && section.items.length) {
          if (section.strip) {
            cell.value = '';
            try {
              const imageId = wb.addImage({ base64: section.strip, extension: 'png' });
              ds.addImage(imageId, {
                tl: { col: 10.02, row: row.number - 1 + 0.03 },
                ext: { width: 300, height: 150 },
                editAs: 'oneCell',
              });
              row.height = 122;
              embeddedRows += 1;
            } catch (err) {
              console.warn('成本明细附件缩略图嵌入失败', err);
              cell.value = `${section.items.length} 个附件`;
            }
          } else {
            cell.value = `${section.items.length} 个附件`;
          }
          cell.font = { name: '宋体', size: 9, color: { argb: 'FF6B5330' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          linkCell.value = '查看大图';
          linkCell.font = { name: '宋体', size: 9, color: { argb: 'FF1F5FA8' }, underline: true };
          linkCell.alignment = { horizontal: 'center', vertical: 'middle' };
          previewLinks.push({
            ref: `L${row.number}`,
            location: `'附件预览'!A${section.sectionRow || 4}`,
            display: '查看大图',
            tooltip: `查看该笔 ${section.items.length} 个附件大图`,
          });
        } else {
          cell.value = '—';
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          linkCell.value = '—';
          linkCell.alignment = { horizontal: 'center', vertical: 'middle' };
        }
      }
    }
    ds.addRow([]);
    const totalRow = ds.addRow(['合计', '', '', '', '', '', data.recognized, '', '', '', '', '']);
    totalRow.height = 20;
    for (let c = 1; c <= 12; c++) {
      const cell = totalRow.getCell(c);
      cell.fill = goldFill;
      cell.border = border;
      cell.font = headFont;
      cell.alignment = { horizontal: c === 7 ? 'right' : 'center', vertical: 'middle' };
      if (c === 7) cell.numFmt = moneyFmt;
    }

    /* ---------- 附件预览（大图） ---------- */
    if (attachmentData.previewTasks && attachmentData.previewTasks.length) {
      const pv = wb.addWorksheet('附件预览');
      pv.getColumn(1).width = 82;
      pv.getColumn(2).width = 32;
      pv.getColumn(3).width = 18;
      pv.mergeCells('A1:C1');
      pv.getCell('A1').value = `GOODWORK 车房 · 附件预览（${data.label}）`;
      pv.getCell('A1').font = { name: '宋体', size: 16, bold: true, color: { argb: 'FF1F2937' } };
      pv.getCell('A1').alignment = { horizontal: 'left', vertical: 'middle' };
      pv.getRow(1).height = 32;
      pv.mergeCells('A2:C2');
      pv.getCell('A2').value = `${data.count} 笔已报销成本 · ${attachmentData.total || 0} 个附件 · 图片与文档附件预览均嵌入表格，可直接查看`;
      pv.getCell('A2').font = { name: '宋体', size: 9, color: { argb: 'FF6B7280' } };
      pv.getRow(2).height = 22;
      pv.mergeCells('A3:C3');
      pv.getCell('A3').value = '在「成本明细」点击「查看大图」可跳转到本页；图片附件按原图直接嵌入，PDF / Word / Excel 文档嵌入类型示意图。';
      pv.getCell('A3').font = { name: '宋体', size: 8, color: { argb: 'FF8A8A8A' } };
      pv.getCell('A3').alignment = { vertical: 'middle', wrapText: true };
      pv.getRow(3).height = 30;

      for (const entry of attachmentData.previewTasks) {
        const t = entry.task;
        pv.getRow(entry.sectionRow).height = 26;
        pv.mergeCells(`A${entry.sectionRow}:C${entry.sectionRow}`);
        const sectionCell = pv.getCell(`A${entry.sectionRow}`);
        sectionCell.value = `【${t.applicant}】${formatDateTime(t.appliedAt)} · ${t.department} / ${t.category} · ¥${money(t.amount)} · ${entry.items.length} 个附件`;
        sectionCell.fill = goldFill;
        sectionCell.font = { name: '宋体', size: 10, bold: true, color: { argb: 'FF4B3A20' } };
        sectionCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

        for (const item of entry.items) {
          if (item.image) {
            pv.getRow(item.previewRow).height = Math.max(80, Math.ceil(item.previewHeight / 1.333) + 8);
            try {
              const imageId = wb.addImage({ base64: item.image.base64, extension: item.image.extension || 'png' });
              pv.addImage(imageId, {
                tl: { col: 0.03, row: item.previewRow - 1 + 0.04 },
                ext: { width: item.previewWidth, height: item.previewHeight },
                editAs: 'oneCell',
              });
            } catch (err) {
              console.warn('附件预览图写入失败', err);
            }
            pv.mergeCells(`B${item.previewRow}:C${item.previewRow}`);
            const metaCell = pv.getCell(`B${item.previewRow}`);
            metaCell.value = `${item.name}\n${formatBytes(item.size)} · 图片凭证`;
            metaCell.font = { name: '宋体', size: 9, color: { argb: 'FF374151' } };
            metaCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
          } else if (item.docImage) {
            pv.getRow(item.previewRow).height = Math.max(80, Math.ceil(item.previewHeight / 1.333) + 8);
            try {
              const imageId = wb.addImage({ base64: item.docImage.base64, extension: 'png' });
              pv.addImage(imageId, {
                tl: { col: 0.03, row: item.previewRow - 1 + 0.04 },
                ext: { width: item.previewWidth, height: item.previewHeight },
                editAs: 'oneCell',
              });
            } catch (err) {
              console.warn('附件预览图写入失败', err);
            }
            pv.mergeCells(`B${item.previewRow}:C${item.previewRow}`);
            const metaCell = pv.getCell(`B${item.previewRow}`);
            metaCell.value = `${item.name}\n${formatBytes(item.size)} · ${item.isImage ? '图片凭证' : '文档附件'}${item.tileUsed ? '（示意图）' : ''}`;
            metaCell.font = { name: '宋体', size: 9, color: { argb: 'FF374151' } };
            metaCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
          } else {
            pv.getRow(item.previewRow).height = 40;
            pv.mergeCells(`A${item.previewRow}:C${item.previewRow}`);
            const docCell = pv.getCell(`A${item.previewRow}`);
            docCell.value = item.missing
              ? `附件未取回：${item.name}（${formatBytes(item.size)}）· 该附件未成功上传到云端，请让提交人重新添加后再导出`
              : `${item.isImage ? '图片凭证' : '文档附件'}：${item.name}（${formatBytes(item.size)}）· 预览生成失败`;
            docCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9F6EF' } };
            docCell.font = { name: '宋体', size: 9, color: { argb: 'FF6B5330' } };
            docCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
            docCell.border = border;
          }
        }
        pv.getRow(entry.sectionRow + entry.items.length + 1).height = 10;
      }
    }

    wb.__goodworkLinks = { detail: links, preview: previewLinks, embeddedRows, seq };
    return wb;
  }

  /** 月度报表「成本明细」工作表：按成本项目 × 业务单元分组，供报表数字点击跳转 */
  buildStatementDetailSheet(XLSX, data) {
    const aoa = [
      [`GOODWORK 车房 · 成本明细（${data.label}）`],
      [`账期：${data.start} 至 ${data.end}`, '', '', '', `生成于 ${data.generatedAt}`],
      [],
      ['明细号', '成本项目', '业务单元', '申请人', '部门', '报销类别', '金额', '申请日期', '状态', '说明', '附件数'],
    ];
    const anchors = new Map();
    const rowAnchors = new Map();
    const groupHeaderRows = [];
    const detailRows = [];
    const buckets = new Map();
    for (const t of data.tasks) {
      const { unit, costRow, amount } = mapCostToStatement(t);
      const key = `${costRow}|${unit}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ t, amount });
    }
    let seq = 0;
    for (const r of data.rows) {
      for (const u of BUSINESS_UNITS) {
        const list = buckets.get(`${r.label}|${u.key}`);
        if (!list || !list.length) continue;
        list.sort((a, b) => String(a.t.appliedAt).localeCompare(String(b.t.appliedAt)));
        const sum = list.reduce((s, x) => s + x.amount, 0);
        const headerRow = aoa.length + 1;
        aoa.push([`【${r.label} · ${u.label}】 共 ${list.length} 笔 · 合计 ¥${money(sum)}`]);
        groupHeaderRows.push(headerRow - 1);
        const entry = { addr: `A${headerRow}`, count: list.length };
        anchors.set(`${r.label}|${u.key}`, entry);
        if (!rowAnchors.has(r.label)) rowAnchors.set(r.label, entry);
        for (const { t, amount } of list) {
          seq += 1;
          detailRows.push(aoa.length);
          aoa.push([
            seq,
            r.label,
            u.label,
            t.applicant || '',
            t.department || '',
            t.category || '',
            amount,
            formatDateTime(t.appliedAt),
            STATUS_LABEL[t.status] || t.status,
            String(t.content || ''),
            (t.attachments || []).length,
          ]);
        }
      }
    }
    let totalRow = -1;
    if (seq === 0) {
      aoa.push(['本月暂无已报销成本，无明细可展示。']);
    } else {
      aoa.push([]);
      totalRow = aoa.length;
      aoa.push(['合计', '', '', '', '', '', data.recognized, '', '', '', '']);
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
      ...groupHeaderRows.map((r) => ({ s: { r, c: 0 }, e: { r, c: 10 } })),
    ];
    ws['!cols'] = [
      { wch: 8 }, { wch: 16 }, { wch: 12 }, { wch: 10 }, { wch: 10 },
      { wch: 14 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 46 }, { wch: 8 },
    ];
    ws['!rows'] = [{ hpt: 26 }, { hpt: 16 }, { hpt: 8 }, { hpt: 22 }];

    const border = {
      top: { style: 'thin', color: { rgb: 'FFBFBFBF' } },
      bottom: { style: 'thin', color: { rgb: 'FFBFBFBF' } },
      left: { style: 'thin', color: { rgb: 'FFBFBFBF' } },
      right: { style: 'thin', color: { rgb: 'FFBFBFBF' } },
    };
    const cellAt = (r, c) => {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!ws[addr]) ws[addr] = { t: 's', v: '' };
      return ws[addr];
    };
    cellAt(0, 0).s = {
      font: { name: '宋体', sz: 14, bold: true, color: { rgb: 'FF111111' } },
      alignment: { horizontal: 'center', vertical: 'center' },
    };
    cellAt(1, 0).s = {
      font: { name: '宋体', sz: 9, color: { rgb: 'FF666666' } },
      alignment: { horizontal: 'left', vertical: 'center' },
    };
    for (let c = 0; c <= 10; c++) {
      cellAt(3, c).s = {
        font: { name: '宋体', sz: 10, bold: true },
        fill: { fgColor: { rgb: 'FFE7E6E6' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border,
      };
    }
    for (const r of groupHeaderRows) {
      cellAt(r, 0).s = {
        font: { name: '宋体', sz: 10, bold: true, color: { rgb: 'FF7A5B1E' } },
        fill: { fgColor: { rgb: 'FFF7F0DE' } },
        alignment: { horizontal: 'left', vertical: 'center', indent: 1 },
        border,
      };
    }
    for (const r of detailRows) {
      for (let c = 0; c <= 10; c++) {
        const cell = cellAt(r, c);
        cell.s = {
          font: { name: '宋体', sz: 10, color: { rgb: 'FF1F1F1F' } },
          alignment: {
            horizontal: c === 9 ? 'left' : (c >= 6 && c <= 7 ? 'right' : 'center'),
            vertical: 'center',
            wrapText: c === 9,
            indent: c === 9 ? 1 : 0,
          },
          border,
        };
        if (c === 6) cell.s.numFmt = '#,##0.00';
      }
    }
    if (totalRow > 0) {
      for (let c = 0; c <= 10; c++) {
        const cell = cellAt(totalRow, c);
        cell.s = {
          font: { name: '宋体', sz: 10, bold: true },
          fill: { fgColor: { rgb: 'FFF7F0DE' } },
          alignment: { horizontal: c === 6 ? 'right' : 'center', vertical: 'center' },
          border,
        };
        if (c === 6) cell.s.numFmt = '#,##0.00';
      }
    }
    return { ws, anchors, rowAnchors, seq };
  }

  buildStatementWorkbook(XLSX, data) {
    const wb = XLSX.utils.book_new();
    const blank = (n) => new Array(n).fill('');
    const aoa = [];
    aoa.push(['GOODWORK 车房现金流量表', ...blank(10)]);
    aoa.push(['编制对象：GOOD WORK', '', '', '', '', '', '', '', `编制月份：${data.label}`, '', '']);
    aoa.push(['编制人：财务部', '', '', '', '', '', '', '', `账期：${data.start} 至 ${data.end}`, '', '']);
    aoa.push(['统计口径：当月已报销成本（含已补充附件）', '', '', '', '', '', '', '', '文件编号：1000 Y008', '', '']);
    aoa.push(['行次', '项目', '', ...BUSINESS_UNITS.map((u) => u.label), '总额']);
    aoa.push(['1', '实际收入', '', ...blank(8)]);
    data.rows.forEach((r, i) => {
      aoa.push([
        r.code,
        i === 0 ? '运营支出' : '',
        r.label,
        ...BUSINESS_UNITS.map((u) => (r.unitAmounts[u.key] > 0 ? r.unitAmounts[u.key] : '')),
        r.total > 0 ? r.total : '',
      ]);
    });
    aoa.push(['32', '小计', '', ...BUSINESS_UNITS.map((u) => data.unitTotals[u.key] || 0), data.grand]);
    aoa.push(blank(11));
    aoa.push(['说明：点击表内金额可跳转至「成本明细」对应分类；成本按报销分类自动映射，待报销记录不计入本表。', ...blank(10)]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 2 } },
      { s: { r: 3, c: 0 }, e: { r: 3, c: 2 } },
      { s: { r: 1, c: 8 }, e: { r: 1, c: 10 } },
      { s: { r: 2, c: 8 }, e: { r: 2, c: 10 } },
      { s: { r: 3, c: 8 }, e: { r: 3, c: 10 } },
      { s: { r: 4, c: 1 }, e: { r: 4, c: 2 } },
      { s: { r: 5, c: 1 }, e: { r: 5, c: 2 } },
      { s: { r: 6, c: 1 }, e: { r: 6 + data.rows.length - 1, c: 1 } },
      { s: { r: 6 + data.rows.length, c: 1 }, e: { r: 6 + data.rows.length, c: 2 } },
      { s: { r: 6 + data.rows.length + 2, c: 0 }, e: { r: 6 + data.rows.length + 2, c: 10 } },
    ];
    ws['!cols'] = [
      { wch: 6 }, { wch: 10 }, { wch: 27 },
      ...BUSINESS_UNITS.map(() => ({ wch: 14 })),
      { wch: 16 },
    ];
    ws['!rows'] = [
      { hpt: 30 }, { hpt: 17 }, { hpt: 17 }, { hpt: 17 }, { hpt: 25 },
      ...Array(data.rows.length + 2).fill({ hpt: 18 }),
      { hpt: 10 }, { hpt: 24 },
    ];

    const border = {
      top: { style: 'thin', color: { rgb: 'FF7F7F7F' } },
      bottom: { style: 'thin', color: { rgb: 'FF7F7F7F' } },
      left: { style: 'thin', color: { rgb: 'FF7F7F7F' } },
      right: { style: 'thin', color: { rgb: 'FF7F7F7F' } },
    };
    const cellAt = (r, c) => {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!ws[addr]) ws[addr] = { t: 's', v: '' };
      return ws[addr];
    };
    for (let r = 4; r <= 6 + data.rows.length; r++) {
      for (let c = 0; c <= 10; c++) {
        const cell = cellAt(r, c);
        cell.s = {
          font: { name: '宋体', sz: 10, color: { rgb: 'FF1F1F1F' } },
          alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
          border,
        };
        if (c >= 3) {
          cell.s.alignment = { horizontal: 'right', vertical: 'center' };
          cell.s.numFmt = '#,##0.00';
        }
      }
    }
    // 标题
    cellAt(0, 0).s = {
      font: { name: '宋体', sz: 16, bold: true, color: { rgb: 'FF111111' } },
      alignment: { horizontal: 'center', vertical: 'center' },
    };
    // 表头上底色
    for (let c = 0; c <= 10; c++) {
      const cell = cellAt(4, c);
      cell.s.fill = { fgColor: { rgb: 'FFE7E6E6' } };
      cell.s.font = { name: '宋体', sz: 10, bold: true };
      cell.s.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
    }
    // 实际收入 / 小计 / 分组列
    for (let c = 0; c <= 10; c++) {
      cellAt(5, c).s.fill = { fgColor: { rgb: 'FFE7E6E6' } };
      cellAt(6 + data.rows.length, c).s.fill = { fgColor: { rgb: 'FFE7E6E6' } };
      cellAt(6 + data.rows.length, c).s.font = { name: '宋体', sz: 10, bold: true };
    }
    cellAt(6, 1).s.alignment = { horizontal: 'center', vertical: 'center', textRotation: 0 };
    // 项目列左对齐
    for (let r = 6; r < 6 + data.rows.length; r++) {
      cellAt(r, 2).s.alignment = { horizontal: 'left', vertical: 'center', indent: 1 };
    }
    cellAt(6 + data.rows.length, 2).s.alignment = { horizontal: 'center', vertical: 'center' };
    // 说明
    cellAt(6 + data.rows.length + 2, 0).s = {
      font: { name: '宋体', sz: 9, italic: true, color: { rgb: 'FF666666' } },
      alignment: { horizontal: 'left', vertical: 'center' },
    };

    // 明细页 + 数字超链接：点击报表金额跳到该项目/业务单元的成本明细
    const detail = this.buildStatementDetailSheet(XLSX, data);
    const linkCell = (cell, addr, tip) => {
      if (!cell || !addr) return;
      cell.l = { Target: `#'成本明细'!${addr}`, Tooltip: tip };
      cell.s = cell.s || {};
      cell.s.font = { name: '宋体', sz: 10, color: { rgb: 'FF1F5FA8' }, underline: true };
    };
    data.rows.forEach((row, i) => {
      const rIdx = 6 + i;
      BUSINESS_UNITS.forEach((u, ui) => {
        if ((row.unitAmounts[u.key] || 0) <= 0) return;
        const hit = detail.anchors.get(`${row.label}|${u.key}`);
        if (hit) linkCell(cellAt(rIdx, 3 + ui), hit.addr, `${row.label} · ${u.label} 明细（${hit.count} 笔）`);
      });
      if (row.total > 0) {
        const hit = detail.rowAnchors.get(row.label);
        if (hit) linkCell(cellAt(rIdx, 10), hit.addr, `${row.label} 全部明细`);
      }
    });
    const subtotalIdx = 6 + data.rows.length;
    BUSINESS_UNITS.forEach((u, ui) => {
      if ((data.unitTotals[u.key] || 0) > 0) {
        linkCell(cellAt(subtotalIdx, 3 + ui), 'A1', `${u.label} 相关明细（见「成本明细」页）`);
      }
    });
    if (data.grand > 0) linkCell(cellAt(subtotalIdx, 10), 'A1', '查看全部成本明细');

    XLSX.utils.book_append_sheet(wb, ws, '月度现金流量表');
    XLSX.utils.book_append_sheet(wb, detail.ws, '成本明细');
    return wb;
  }

  async exportStatement() {
    if (this.exporting) return;
    const data = this._statementData || this.buildStatement(this.statementMonth);
    this.exporting = true;
    const btn = $('[data-rb="statement-export"]', this.root);
    if (btn) btn.disabled = true;
    try {
      let blob;
      let embedNote = '';
      try {
        // 优先 ExcelJS：成本明细附件列可嵌入缩略图
        const ExcelJS = await this.loadExcelJS();
        const attachmentData = await this.prepareExcelAttachments(
          { tasks: data.tasks },
          { width: 300, height: 150, cellWidth: 136, cellHeight: 128 },
          { maxWidth: 560, maxHeight: 420 }
        );
        const wb = this.buildStatementWorkbookExcelJS(ExcelJS, data, attachmentData);
        const links = wb.__goodworkLinks || { detail: [], preview: [] };
        const buffer = await wb.xlsx.writeBuffer();
        let finalBuffer = buffer;
        const injectLinks = async (items, sheetName) => {
          if (!items || !items.length) return;
          try {
            const fflate = await this.loadFFlate();
            const patched = this.injectInternalHyperlinks(
              fflate,
              finalBuffer,
              { detail: items },
              { detail: sheetName }
            );
            if (patched) finalBuffer = patched;
          } catch (linkErr) {
            console.warn('月度报表内部链接写入失败', sheetName, linkErr);
          }
        };
        await injectLinks(links.detail, '月度现金流量表');
        await injectLinks(links.preview, '成本明细');
        blob = new Blob([finalBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        if (attachmentData.byTask.size) {
          const missingNote = attachmentData.missingCount ? `，${attachmentData.missingCount} 个未能取回` : '';
          const warnNote = this.previewWarnings?.length
            ? `，${this.previewWarnings.length} 个改用占位图（${this.previewWarnings[0]}）`
            : '';
          embedNote = ` · 附件预览已嵌入${missingNote}${warnNote}，可点「查看大图」`;
        }
      } catch (excelJsErr) {
        console.warn('月度报表附件嵌入失败，回退到普通 Excel', excelJsErr);
        const XLSX = await this.loadXLSX();
        const wb = this.buildStatementWorkbook(XLSX, data);
        const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array', cellStyles: true });
        blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      }
      const fileName = `GOODWORK_月度现金流量表_${data.month}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      if (this.folderStatus === 'connected' && await this.ensureFolderPermission(false)) {
        try {
          const fh = await this.folderHandle.getFileHandle(fileName, { create: true });
          const w = await fh.createWritable();
          await w.write(blob);
          await w.close();
        } catch (err) {
          console.warn('月度财务报表写入 D 盘失败', err);
        }
      }
      this.toast('月度财务报表已导出', `${data.label} · ${data.count} 笔已报销成本${embedNote}。`, 'ok');
    } catch (err) {
      console.error(err);
      this.toast('导出失败', err?.message || '请稍后重试。');
    } finally {
      this.exporting = false;
      if (btn) btn.disabled = false;
    }
  }

  /* ---------------- 当日已处理待报销 ---------------- */

  async exportProcessed() {
    if (this.exporting) return;
    const month = currentMonthValue();
    const { start, end, last } = monthRange(month);
    const events = this.processedEvents
      .filter((e) => e.eventDate >= start && e.eventDate <= end)
      .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
    if (!events.length) {
      this.toast('本月还没有已处理记录', '当「待报销」被流转为「已报销」时，会自动累计到本报表。');
      return;
    }
    this.exporting = true;
    if (this.el.processedExport) this.el.processedExport.disabled = true;
    try {
      const XLSX = await this.loadXLSX();
      const wb = XLSX.utils.book_new();
      const today = toDateKey();
      const dayLimit = month === currentMonthValue() ? Number(today.slice(8, 10)) : last;
      const dailyMap = new Map();
      for (const e of events) {
        const item = dailyMap.get(e.eventDate) || { count: 0, amount: 0 };
        item.count += 1;
        item.amount += Number(e.amount) || 0;
        dailyMap.set(e.eventDate, item);
      }
      const daily = [['日期', '处理笔数', '待报销处理金额']];
      for (let d = 1; d <= dayLimit; d++) {
        const key = `${month}-${pad(d)}`;
        const item = dailyMap.get(key) || { count: 0, amount: 0 };
        daily.push([key, item.count, item.amount]);
      }
      const totalCount = events.length;
      const totalAmount = events.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      daily.push(['合计', totalCount, totalAmount]);
      const wsDaily = XLSX.utils.aoa_to_sheet(daily);
      wsDaily['!cols'] = [{ wch: 14 }, { wch: 12 }, { wch: 20 }];
      for (let r = 2; r <= daily.length; r++) {
        const c = wsDaily[`C${r}`];
        if (c) c.z = '#,##0.00';
      }
      XLSX.utils.book_append_sheet(wb, wsDaily, '每日汇总');

      const detail = [['日期', '时间', '申请人', '部门', '报销分类', '报销金额', '是否有发票', '报销内容']];
      for (const e of events) {
        detail.push([
          e.eventDate, localTimeFromIso(e.timestamp), e.applicant, e.department,
          e.category, Number(e.amount) || 0, e.hasInvoice ? '是' : '否', e.content || '',
        ]);
      }
      const wsDetail = XLSX.utils.aoa_to_sheet(detail);
      wsDetail['!cols'] = [
        { wch: 12 }, { wch: 9 }, { wch: 11 }, { wch: 12 }, { wch: 15 },
        { wch: 14 }, { wch: 11 }, { wch: 40 },
      ];
      for (let r = 2; r <= detail.length; r++) {
        const c = wsDetail[`F${r}`];
        if (c) c.z = '#,##0.00';
      }
      XLSX.utils.book_append_sheet(wb, wsDetail, '处理明细');

      const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array', cellStyles: true });
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const fileName = `GOODWORK_已处理报销日报_${month}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      if (this.folderStatus === 'connected' && await this.ensureFolderPermission(false)) {
        try {
          const fh = await this.folderHandle.getFileHandle(fileName, { create: true });
          const w = await fh.createWritable();
          await w.write(blob);
          await w.close();
        } catch (err) {
          console.warn('已处理日报写入 D 盘失败', err);
        }
      }
      this.toast('本月已处理日报已导出', `${month} · ${totalCount} 笔 · ¥${money(totalAmount)} · 每日汇总 + 明细时间。`, 'ok');
    } catch (err) {
      console.error(err);
      this.toast('导出失败', err?.message || '请稍后重试。');
    } finally {
      this.exporting = false;
      if (this.el.processedExport) this.el.processedExport.disabled = false;
    }
  }

  /* ---------------- Excel ---------------- */

  async loadXLSX() {
    if (window.XLSX) return window.XLSX;
    const url = new URL('vendor/xlsx.full.min.js', document.baseURI).href;
    await new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-goodwork-xlsx]');
      if (existing) {
        if (window.XLSX) resolve();
        else existing.addEventListener('load', resolve, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = url;
      script.dataset.goodworkXlsx = '1';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Excel 组件加载失败'));
      document.head.appendChild(script);
    });
    if (!window.XLSX) throw new Error('Excel 组件未就绪');
    return window.XLSX;
  }

  async loadExcelJS() {
    if (window.ExcelJS) return window.ExcelJS;
    const url = new URL('vendor/exceljs.min.js', document.baseURI).href;
    await new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-goodwork-exceljs]');
      if (existing) {
        if (window.ExcelJS) resolve();
        else existing.addEventListener('load', resolve, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = url;
      script.dataset.goodworkExceljs = '1';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('ExcelJS 组件加载失败'));
      document.head.appendChild(script);
    });
    if (!window.ExcelJS) throw new Error('ExcelJS 组件未就绪');
    return window.ExcelJS;
  }

  async loadFFlate() {
    if (window.fflate) return window.fflate;
    const url = new URL('vendor/fflate.min.js', document.baseURI).href;
    await new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-goodwork-fflate]');
      if (existing) {
        if (window.fflate) resolve();
        else existing.addEventListener('load', resolve, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = url;
      script.dataset.goodworkFflate = '1';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('fflate 组件加载失败'));
      document.head.appendChild(script);
    });
    if (!window.fflate) throw new Error('fflate 组件未就绪');
    return window.fflate;
  }

  injectInternalHyperlinks(fflate, buffer, links, sheetNames = { detail: '报销明细', files: '附件清单' }) {
    const escAttr = (value) => String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
    let bytes;
    if (buffer instanceof Uint8Array) bytes = buffer;
    else if (buffer instanceof ArrayBuffer) bytes = new Uint8Array(buffer);
    else bytes = new Uint8Array(buffer.buffer, buffer.byteOffset || 0, buffer.byteLength);
    const zip = fflate.unzipSync(bytes);
    const read = (path) => (zip[path] ? fflate.strFromU8(zip[path]) : null);
    const workbookXml = read('xl/workbook.xml');
    const relsXml = read('xl/_rels/workbook.xml.rels');
    if (!workbookXml || !relsXml) return null;
    const sheetPath = (name) => {
      const sheetTag = [...workbookXml.matchAll(/<sheet\b[^>]*\/?>/g)]
        .map((m) => m[0])
        .find((tag) => tag.includes(`name="${name}"`));
      if (!sheetTag) return null;
      const rid = sheetTag.match(/r:id="([^"]+)"/)?.[1];
      if (!rid) return null;
      const relTag = [...relsXml.matchAll(/<Relationship\b[^>]*\/?>/g)]
        .map((m) => m[0])
        .find((tag) => tag.includes(`Id="${rid}"`));
      const target = relTag?.match(/Target="([^"]+)"/)?.[1];
      if (!target) return null;
      return target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    };
    const inject = (name, items) => {
      if (!items.length) return;
      const path = sheetPath(name);
      if (!path || !zip[path]) return;
      let xml = read(path);
      if (!xml || xml.includes('<hyperlinks')) return;
      const attrs = (item) => [
        `ref="${escAttr(item.ref)}"`,
        `location="${escAttr(item.location)}"`,
        item.display != null ? `display="${escAttr(item.display)}"` : '',
        item.tooltip ? `tooltip="${escAttr(item.tooltip)}"` : '',
      ].filter(Boolean).join(' ');
      const block = `<hyperlinks>${items.map((item) => `<hyperlink ${attrs(item)}/>`).join('')}</hyperlinks>`;
      let placed = false;
      for (const marker of ['<pageMargins', '<printOptions', '<pageSetup', '<headerFooter', '<drawing', '<legacyDrawing']) {
        if (xml.includes(marker)) {
          xml = xml.replace(marker, `${block}${marker}`);
          placed = true;
          break;
        }
      }
      if (!placed) xml = xml.replace('</worksheet>', `${block}</worksheet>`);
      zip[path] = fflate.strToU8(xml);
    };
    inject(sheetNames.detail, links.detail || []);
    if (sheetNames.files) inject(sheetNames.files, links.files || []);
    return fflate.zipSync(zip, { level: 6 });
  }

  loadImageFromUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片无法解码'));
      img.src = url;
    });
  }

  async blobToPreviewPng(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const img = await this.loadImageFromUrl(url);
      const nw = img.naturalWidth || img.width || 640;
      const nh = img.naturalHeight || img.height || 480;
      const scale = Math.min(1, 820 / Math.max(nw, nh));
      const width = Math.max(1, Math.round(nw * scale));
      const height = Math.max(1, Math.round(nh * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      return {
        base64: canvas.toDataURL('image/png').split(',')[1],
        width,
        height,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async blobToBase64String(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 32768) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
    }
    return btoa(binary);
  }

  async imageSourceForExcel(blob, meta) {
    const name = String(meta?.name || '').toLowerCase();
    const type = String(blob?.type || meta?.type || '').toLowerCase();
    let extension = '';
    if (type.includes('jpeg') || type.includes('jpg') || /\.(jpe?g)$/.test(name)) extension = 'jpeg';
    else if (type.includes('png') || /\.png$/.test(name)) extension = 'png';
    else if (type.includes('gif') || /\.gif$/.test(name)) extension = 'gif';
    if (!extension) return null;
    const base64 = await this.blobToBase64String(blob);
    const url = URL.createObjectURL(blob);
    try {
      const img = await this.loadImageFromUrl(url);
      return {
        base64,
        extension,
        width: img.naturalWidth || img.width || 640,
        height: img.naturalHeight || img.height || 480,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async makeDocumentPreviewPng(meta) {
    const W = 420;
    const H = 300;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前浏览器不支持画布渲染');
    const ext = ((String(meta.name || '').match(/\.([A-Za-z0-9]{1,6})$/) || [])[1] || 'DOC').toUpperCase();
    const badge = ext === 'PDF'
      ? '#c0504d'
      : /^(DOC|DOCX|WPS|RTF)$/.test(ext)
        ? '#2b579a'
        : /^(XLS|XLSX|CSV)$/.test(ext)
          ? '#217346'
          : '#b08d57';

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f6f3ec';
    ctx.fillRect(0, 0, W, 6);
    ctx.strokeStyle = '#d7d0c1';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

    // 左侧文档图标（纯图形绘制，不依赖画布文字能力）
    ctx.fillStyle = '#fbf8f1';
    ctx.fillRect(28, 34, 108, 108);
    ctx.strokeStyle = '#e2d6bf';
    ctx.strokeRect(28.5, 34.5, 107, 107);
    ctx.fillStyle = badge;
    ctx.fillRect(28, 34, 108, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(58, 54, 50, 66);
    ctx.strokeStyle = '#c9bfa9';
    ctx.strokeRect(58.5, 54.5, 49, 65);
    ctx.fillStyle = '#f0e8d8';
    ctx.beginPath();
    ctx.moveTo(94, 54);
    ctx.lineTo(108, 68);
    ctx.lineTo(94, 68);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = badge;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(66, 82, 34, 4);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#d6cfc0';
    ctx.fillRect(66, 94, 34, 3);
    ctx.fillRect(66, 102, 26, 3);
    ctx.fillRect(66, 110, 30, 3);

    // 右侧信息占位条
    ctx.fillStyle = badge;
    ctx.globalAlpha = 0.16;
    for (let i = 0; i < 5; i++) ctx.fillRect(156, 58 + i * 22, 224 - (i % 3) * 46, 7);
    ctx.globalAlpha = 1;

    // 底部提示区
    ctx.strokeStyle = '#ebe5d8';
    ctx.beginPath();
    ctx.moveTo(28, H - 48);
    ctx.lineTo(W - 28, H - 48);
    ctx.stroke();
    ctx.fillStyle = '#ded8ca';
    ctx.fillRect(28, H - 32, 246, 4);
    ctx.fillRect(28, H - 22, 180, 4);

    return { base64: canvas.toDataURL('image/png').split(',')[1], width: W, height: H };
  }

  documentTileImage() {
    return { base64: ATTACHMENT_TILE_PNG, width: 420, height: 300 };
  }

  async makeAttachmentStrip(items, opts = {}) {
    const W = opts.width || 186;
    const H = opts.height || 62;
    const cellW = opts.cellWidth || 56;
    const cellH = opts.cellHeight || 52;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#f6f3ec';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d7d0c1';
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    let x = 4;
    let shown = 0;
    const gap = 4;
    const maxShown = Math.max(1, Math.floor((W - 8 + gap) / (cellW + gap)));
    for (const item of items) {
      if (shown >= maxShown || x + cellW > W - 4) break;
      if (item.image) {
        try {
          const mime = item.image.extension === 'jpeg'
            ? 'image/jpeg'
            : item.image.extension === 'gif'
              ? 'image/gif'
              : 'image/png';
          const img = await this.loadImageFromUrl(`data:${mime};base64,${item.image.base64}`);
          const iw = img.naturalWidth || img.width || 1;
          const ih = img.naturalHeight || img.height || 1;
          const ratio = Math.max(cellW / iw, cellH / ih);
          const sw = cellW / ratio;
          const sh = cellH / ratio;
          const sx = (iw - sw) / 2;
          const sy = (ih - sh) / 2;
          ctx.drawImage(img, sx, sy, sw, sh, x, 5, cellW, cellH);
        } catch {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x, 5, cellW, cellH);
        }
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, 5, cellW, cellH);
        const ext = ((String(item.name).match(/\.([A-Za-z0-9]{1,5})$/) || [])[1] || 'DOC').toUpperCase();
        const tint = ext === 'PDF'
          ? '#c0504d'
          : /^(DOC|DOCX|WPS|RTF)$/.test(ext)
            ? '#2b579a'
            : /^(XLS|XLSX|CSV)$/.test(ext)
              ? '#217346'
              : '#b08d57';
        ctx.fillStyle = tint;
        ctx.fillRect(x + cellW * 0.18, 5 + cellH * 0.16, cellW * 0.64, cellH * 0.2);
        ctx.fillStyle = '#e6dfd1';
        ctx.fillRect(x + cellW * 0.18, 5 + cellH * 0.48, cellW * 0.64, 3);
        ctx.fillRect(x + cellW * 0.18, 5 + cellH * 0.6, cellW * 0.48, 3);
        ctx.fillRect(x + cellW * 0.18, 5 + cellH * 0.72, cellW * 0.56, 3);
      }
      ctx.strokeStyle = '#cfc7b6';
      ctx.strokeRect(x + 0.5, 5.5, cellW - 1, cellH - 1);
      shown++;
      x += cellW + gap;
    }
    if (items.length > shown) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(W - 40, 4, 36, 18);
      try {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`+${items.length - shown}`, W - 22, 17);
      } catch { /* 画布文字不可用时仅保留角标底色 */ }
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }

  async prepareExcelAttachments(stats, stripOpts = {}, previewOpts = {}) {
    if (this.cloud && !this.cloud.isConnected()) {
      try { await this.cloud.init(); } catch { /* 离线时仅导出本机缓存 */ }
    }
    if (this.cloud?.isConnected()) {
      // 导出前把本机尚未上传的附件补传到云端，避免其他设备取不到文件
      try {
        await Promise.race([
          this.cloud.syncAllAttachments({ silent: true }),
          new Promise((resolve) => setTimeout(resolve, 10000)),
        ]);
      } catch { /* 补传失败不影响本次导出 */ }
    }
    this.previewWarnings = [];
    const previewMaxW = previewOpts.maxWidth || 420;
    const previewMaxH = previewOpts.maxHeight || 300;
    const byTask = new Map();
    const previewTasks = [];
    let imageCount = 0;
    let docCount = 0;
    let missingCount = 0;
    for (const task of stats.tasks) {
      const items = [];
      for (const meta of task.attachments || []) {
        let blob = null;
        try { blob = await this.ensureAttachmentBlob(meta); } catch { blob = null; }
        const isImage = isImageFile({ name: meta.name, type: meta.type });
        let image = null;
        let previewError = '';
        let tileUsed = false;
        if (blob && isImage) {
          try {
            // 优先直接嵌入原图（PNG / JPEG / GIF），不重新编码
            image = await this.imageSourceForExcel(blob, meta);
          } catch (err) {
            console.warn('原图读取失败，尝试转换后嵌入', meta.name, err);
          }
          if (!image) {
            try {
              image = await this.blobToPreviewPng(blob);
              image.extension = 'png';
            } catch (err) {
              previewError = err?.message || '图片解析失败';
              console.warn('附件图片预览生成失败', meta.name, err);
            }
          }
        }
        let docImage = null;
        if (blob && !isImage) {
          try {
            docImage = await this.makeDocumentPreviewPng({
              name: meta.name || '附件',
              type: meta.type || '',
              size: Number(meta.size) || blob.size || 0,
            });
          } catch (err) {
            previewError = err?.message || '预览图绘制失败';
            console.warn('文档附件预览图生成失败', meta.name, err);
          }
        }
        if (blob && !image && !docImage) {
          docImage = this.documentTileImage();
          tileUsed = true;
          this.previewWarnings.push(`${meta.name || meta.id}（${previewError || '预览失败'}）`);
        }
        if (image) imageCount++;
        else if (isImage) missingCount++;
        else docCount++;
        items.push({
          id: meta.id,
          name: meta.name || '附件',
          size: Number(meta.size) || 0,
          type: meta.type || '',
          isImage,
          image,
          docImage,
          tileUsed,
          missing: !blob,
          previewRow: 0,
          previewWidth: 0,
          previewHeight: 0,
        });
      }
      if (items.length) {
        const entry = { task, items, strip: '', sectionRow: 0 };
        try {
          entry.strip = await this.makeAttachmentStrip(items, stripOpts);
        } catch (err) {
          console.warn('附件缩略图生成失败', err);
        }
        byTask.set(task.id, entry);
        previewTasks.push(entry);
      }
    }
    let row = 4;
    for (const entry of previewTasks) {
      entry.sectionRow = row;
      row += 1;
      for (const item of entry.items) {
        item.previewRow = row;
        const picture = item.image || item.docImage;
        if (picture) {
          const scale = Math.min(1, previewMaxW / picture.width, previewMaxH / picture.height);
          item.previewWidth = Math.max(1, Math.round(picture.width * scale));
          item.previewHeight = Math.max(1, Math.round(picture.height * scale));
        }
        row += 1;
      }
      row += 1;
    }
    return {
      byTask,
      previewTasks,
      imageCount,
      docCount,
      missingCount,
      total: imageCount + docCount + missingCount,
    };
  }

  buildStatsWorkbookExcelJS(ExcelJS, stats, start, end, attachmentData) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'GOODWORK FINANCE OS';
    wb.created = new Date();
    const statusLabel = (s) => STATUS_LABEL[s] || s;
    const thin = { style: 'thin', color: { argb: 'FFD9DEE7' } };
    const border = { top: thin, bottom: thin, left: thin, right: thin };
    const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111C2B' } };
    const headerFont = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFE9DFC9' } };
    const bodyFont = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF2A3442' } };
    const subFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4EDE0' } };
    const moneyFmt = '#,##0.00';
    const setWidths = (ws, widths) => widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    const headerRow = (ws, count) => {
      const row = ws.getRow(1);
      row.height = 28;
      for (let c = 1; c <= count; c++) {
        const cell = row.getCell(c);
        cell.font = headerFont;
        cell.fill = headerFill;
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = border;
      }
    };
    const bodyStyle = (row, count, options = {}) => {
      for (let c = 1; c <= count; c++) {
        const cell = row.getCell(c);
        cell.font = bodyFont;
        cell.border = border;
        cell.alignment = {
          vertical: 'middle',
          wrapText: true,
          horizontal: options.center?.includes(c) ? 'center' : 'left',
        };
      }
      for (const c of options.money || []) {
        const cell = row.getCell(c);
        cell.numFmt = moneyFmt;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    };
    const links = { detail: [], files: [] };

    const detail = wb.addWorksheet('报销明细', { views: [{ state: 'frozen', ySplit: 1 }] });
    setWidths(detail, [12, 16, 18, 12, 42, 14, 14, 11, 34, 32, 34]);
    detail.addRow(['部门', '报销分类', '时间', '申请人员', '内容', '报销状态', '报销金额', '是否有发票', '高额配件成本属性', '附件', '金额核对']);
    headerRow(detail, 11);
    stats.tasks.forEach((t) => {
      const section = attachmentData.byTask.get(t.id);
      const row = detail.addRow([
        t.department,
        t.category,
        formatDateTime(t.appliedAt),
        t.applicant,
        t.content,
        statusLabel(t.status),
        t.amount,
        t.hasInvoice ? '是' : '否',
        highValueText(t),
        '',
        riskText(t),
      ]);
      row.height = section ? 88 : 26;
      bodyStyle(row, 11, { center: [6, 8] });
      row.getCell(7).numFmt = moneyFmt;
      row.getCell(7).alignment = { vertical: 'middle', horizontal: 'right' };
      row.getCell(5).alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
      row.getCell(9).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      row.getCell(10).alignment = { vertical: 'bottom', horizontal: 'center', wrapText: true };
      if (section) {
        const label = `点击查看 ${section.items.length} 个附件`;
        row.getCell(10).value = label;
        row.getCell(10).font = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF1D4ED8' }, underline: true };
        links.detail.push({
          ref: `J${row.number}`,
          location: `'附件预览'!A${section.sectionRow}`,
          display: label,
        });
        if (section.strip) {
          try {
            const imageId = wb.addImage({ base64: section.strip, extension: 'png' });
            detail.addImage(imageId, {
              tl: { col: 9.03, row: row.number - 1 + 0.05 },
              ext: { width: 186, height: 62 },
              editAs: 'oneCell',
            });
          } catch (err) {
            console.warn('附件缩略图写入失败', err);
          }
        }
      } else {
        row.getCell(10).value = '—';
        row.getCell(10).alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
    detail.autoFilter = 'A1:K1';

    const dept = wb.addWorksheet('部门分类统计');
    setWidths(dept, [14, 18, 8, 14, 14, 14, 16, 12, 14]);
    dept.addRow(['部门', '报销分类', '笔数', '合计金额', '待报销金额', '已报销金额', '已补充附件金额', '有发票笔数', '高额配件笔数']);
    headerRow(dept, 9);
    for (const d of stats.departments) {
      for (const c of d.categories) {
        const row = dept.addRow([d.department, c.category, c.count, c.amount, c.pending, c.reimbursed, c.supplemented, c.invoice, c.highValue]);
        bodyStyle(row, 9, { center: [3, 8, 9], money: [4, 5, 6, 7] });
      }
      const row = dept.addRow([d.department, '小计', d.count, d.amount, d.pending, d.reimbursed, d.supplemented, d.invoice, d.highValue]);
      bodyStyle(row, 9, { center: [3, 8, 9], money: [4, 5, 6, 7] });
      row.height = 24;
      for (let c = 1; c <= 9; c++) {
        const cell = row.getCell(c);
        cell.fill = subFill;
        cell.font = { name: 'Microsoft YaHei', size: 9, bold: true, color: { argb: 'FF6B5330' } };
      }
    }

    const emp = wb.addWorksheet('员工报销统计');
    setWidths(emp, [14, 8, 14, 14, 14, 18, 12, 14, 10]);
    emp.addRow(['报销人员', '笔数', '合计金额', '待报销金额', '已报销金额', '已补充附件金额', '无发票笔数', '高额配件笔数', '附件数量']);
    headerRow(emp, 9);
    for (const e of stats.employees) {
      const row = emp.addRow([e.name, e.count, e.amount, e.pending, e.reimbursed, e.supplemented, e.noInvoice, e.highValue, e.files]);
      bodyStyle(row, 9, { center: [2, 7, 8, 9], money: [3, 4, 5, 6] });
    }

    const overview = wb.addWorksheet('总览报告');
    setWidths(overview, [24, 44]);
    overview.mergeCells('A1:B1');
    overview.getCell('A1').value = 'GOODWORK 古德車房 · 报销统计报告';
    overview.getCell('A1').font = { name: 'Microsoft YaHei', size: 16, bold: true, color: { argb: 'FF1F2937' } };
    overview.getCell('A1').alignment = { horizontal: 'left', vertical: 'middle' };
    overview.getRow(1).height = 34;
    const topCategoryAll = stats.departments.flatMap((d) => d.categories.map((c) => ({ d: d.department, c }))).sort((a, b) => b.c.amount - a.c.amount)[0];
    const overviewRows = [
      ['统计范围', `${start} 至 ${end}`],
      ['生成时间', localTimestamp()],
      [],
      ['总览指标', '数值'],
      ['申请总笔数', stats.count],
      ['报销总金额', stats.amount],
      ['待报销金额', stats.statusAmounts.pending],
      ['待报销笔数', stats.statusCounts.pending],
      ['已报销金额', stats.statusAmounts.reimbursed],
      ['已报销笔数', stats.statusCounts.reimbursed],
      ['已补充附件金额', stats.statusAmounts.supplemented],
      ['已补充附件笔数', stats.statusCounts.supplemented],
      ['有发票笔数', stats.invoiceCount],
      ['无发票笔数', stats.count - stats.invoiceCount],
      ['有发票比例', `${(stats.invoiceRate * 100).toFixed(1)}%`],
      ['高额配件笔数', stats.highValueCount],
      ['高额配件金额', stats.highValueAmount],
      ['附件总数', stats.fileCount],
      [],
      ['金额最高部门', stats.departments.slice().sort((a, b) => b.amount - a.amount)[0]?.department || '—'],
      ['金额最高员工', stats.employees[0]?.name || '—'],
      ['金额最高分类', topCategoryAll ? `${topCategoryAll.d} / ${topCategoryAll.c.category}` : '—'],
    ];
    overviewRows.forEach((data) => {
      const row = overview.addRow(data);
      row.height = 22;
      for (let c = 1; c <= 2; c++) {
        const cell = row.getCell(c);
        cell.font = bodyFont;
        cell.border = border;
        cell.alignment = { vertical: 'middle', wrapText: true };
      }
      row.getCell(1).font = { name: 'Microsoft YaHei', size: 9, bold: true, color: { argb: 'FF6B5330' } };
    });
    for (const c of [1, 2]) {
      overview.getRow(4).getCell(c).fill = headerFill;
      overview.getRow(4).getCell(c).font = headerFont;
      overview.getRow(4).getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
    }
    overview.getRow(4).height = 24;

    const files = wb.addWorksheet('附件清单');
    setWidths(files, [12, 12, 12, 12, 36, 12, 14, 10]);
    files.addRow(['日期', '报销人员', '部门', '金额', '附件名称', '文件大小', '写入状态', '预览']);
    headerRow(files, 8);
    let fileRows = 0;
    for (const t of stats.tasks) {
      for (const a of t.attachments || []) {
        const section = attachmentData.byTask.get(t.id);
        const item = section?.items.find((x) => x.id === a.id);
        const row = files.addRow([
          dateKeyOf(t.appliedAt), t.applicant, t.department, t.amount, a.name,
          a.size, a.written ? '已写入 D 盘' : '本地暂存', '',
        ]);
        bodyStyle(row, 8, { center: [1, 8], money: [4] });
        if (item) {
          row.getCell(8).value = '查看';
          row.getCell(8).font = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF1D4ED8' }, underline: true };
          row.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
          links.files.push({
            ref: `H${row.number}`,
            location: `'附件预览'!A${item.previewRow}`,
            display: '查看',
          });
        } else {
          row.getCell(8).value = '—';
        }
        fileRows++;
      }
    }
    if (!fileRows) {
      files.mergeCells('A2:H2');
      files.getCell('A2').value = '该范围内没有附件';
      files.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
      files.getCell('A2').font = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF8A8A8A' } };
    }

    if (attachmentData.previewTasks.length) {
      const preview = wb.addWorksheet('附件预览', { views: [{ state: 'frozen', ySplit: 3, showGridLines: false }] });
      setWidths(preview, [64, 30, 18]);
      preview.mergeCells('A1:C1');
      preview.getCell('A1').value = 'GOODWORK 报销附件预览';
      preview.getCell('A1').font = { name: 'Microsoft YaHei', size: 16, bold: true, color: { argb: 'FF1F2937' } };
      preview.getCell('A1').alignment = { horizontal: 'left', vertical: 'middle' };
      preview.getRow(1).height = 34;
      preview.mergeCells('A2:C2');
      preview.getCell('A2').value = `${stats.count} 笔报销 · ${attachmentData.total} 个附件 · 图片与文档附件预览均嵌入表格，可直接查看`;
      preview.getCell('A2').font = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF6B7280' } };
      preview.getRow(2).height = 22;
      preview.mergeCells('A3:C3');
      preview.getCell('A3').value = '点击报销明细附件列可跳转到本页。图片附件按原图直接嵌入单元格，PDF / Word / Excel 文档嵌入类型示意图。';
      preview.getCell('A3').font = { name: 'Microsoft YaHei', size: 8, color: { argb: 'FF8A8A8A' } };
      preview.getCell('A3').alignment = { vertical: 'middle', wrapText: true };
      preview.getRow(3).height = 30;

      for (const entry of attachmentData.previewTasks) {
        const t = entry.task;
        const sectionRow = preview.getRow(entry.sectionRow);
        sectionRow.height = 26;
        preview.mergeCells(`A${entry.sectionRow}:C${entry.sectionRow}`);
        const sectionCell = preview.getCell(`A${entry.sectionRow}`);
        sectionCell.value = `【${t.applicant}】${formatDateTime(t.appliedAt)} · ${t.department} / ${t.category} · ¥${money(t.amount)} · ${entry.items.length} 个附件`;
        sectionCell.fill = subFill;
        sectionCell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF4B3A20' } };
        sectionCell.alignment = { vertical: 'middle', horizontal: 'left' };

        for (const item of entry.items) {
          if (item.image) {
            preview.getRow(item.previewRow).height = Math.max(60, Math.ceil(item.previewHeight / 1.333) + 8);
            try {
              const imageId = wb.addImage({ base64: item.image.base64, extension: item.image.extension || 'png' });
              preview.addImage(imageId, {
                tl: { col: 0.03, row: item.previewRow - 1 + 0.04 },
                ext: { width: item.previewWidth, height: item.previewHeight },
                editAs: 'oneCell',
              });
            } catch (err) {
              console.warn('附件预览图写入失败', err);
            }
            preview.mergeCells(`B${item.previewRow}:C${item.previewRow}`);
            const metaCell = preview.getCell(`B${item.previewRow}`);
            metaCell.value = `${item.name}\n${formatBytes(item.size)} · 图片凭证`;
            metaCell.font = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF374151' } };
            metaCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
          } else if (item.docImage) {
            preview.getRow(item.previewRow).height = Math.max(60, Math.ceil(item.previewHeight / 1.333) + 8);
            try {
              const imageId = wb.addImage({ base64: item.docImage.base64, extension: 'png' });
              preview.addImage(imageId, {
                tl: { col: 0.03, row: item.previewRow - 1 + 0.04 },
                ext: { width: item.previewWidth, height: item.previewHeight },
                editAs: 'oneCell',
              });
            } catch (err) {
              console.warn('附件预览图写入失败', err);
            }
            preview.mergeCells(`B${item.previewRow}:C${item.previewRow}`);
            const metaCell = preview.getCell(`B${item.previewRow}`);
            metaCell.value = `${item.name}\n${formatBytes(item.size)} · ${item.isImage ? '图片凭证' : '文档附件'}${item.tileUsed ? '（示意图）' : ''}`;
            metaCell.font = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF374151' } };
            metaCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
          } else {
            preview.getRow(item.previewRow).height = 40;
            preview.mergeCells(`A${item.previewRow}:C${item.previewRow}`);
            const docCell = preview.getCell(`A${item.previewRow}`);
            docCell.value = item.missing
              ? `附件未取回：${item.name}（${formatBytes(item.size)}）· 该附件未成功上传到云端，请让提交人重新添加后再导出`
              : `${item.isImage ? '图片凭证' : '文档附件'}：${item.name}（${formatBytes(item.size)}）· 预览生成失败`;
            docCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9F6EF' } };
            docCell.font = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF6B5330' } };
            docCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
            docCell.border = border;
          }
        }
        preview.getRow(entry.sectionRow + entry.items.length + 1).height = 10;
      }
    }

    wb.__goodworkLinks = links;
    return wb;
  }

  buildWorkbook(XLSX, stats, start, end) {
    const wb = XLSX.utils.book_new();
    const statusLabel = (s) => STATUS_LABEL[s] || s;
    const attachmentsText = (t) => t.attachments?.map((a) => a.name).join('；') || '—';
    const detail = [
      ['部门', '报销分类', '时间', '申请人员', '内容', '报销状态', '报销金额', '是否有发票', '高额配件成本属性', '附件', '金额核对'],
      ...stats.tasks.map((t) => [
        t.department, t.category, formatDateTime(t.appliedAt), t.applicant, t.content,
        statusLabel(t.status), t.amount, t.hasInvoice ? '是' : '否', highValueText(t), attachmentsText(t),
        riskText(t),
      ]),
    ];
    const wsDetail = XLSX.utils.aoa_to_sheet(detail);
    wsDetail['!cols'] = [
      { wch: 12 }, { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 42 },
      { wch: 14 }, { wch: 14 }, { wch: 11 }, { wch: 36 }, { wch: 32 }, { wch: 34 },
    ];
    wsDetail['!autofilter'] = { ref: `A1:K${detail.length}` };
    for (let r = 2; r <= detail.length; r++) {
      const cell = wsDetail[`G${r}`];
      if (cell) cell.z = '#,##0.00';
    }
    XLSX.utils.book_append_sheet(wb, wsDetail, '报销明细');

    const deptRows = [[
      '部门', '报销分类', '笔数', '合计金额', '待报销金额', '已报销金额', '已补充附件金额', '有发票笔数', '高额配件笔数',
    ]];
    for (const d of stats.departments) {
      for (const c of d.categories) {
        deptRows.push([d.department, c.category, c.count, c.amount, c.pending, c.reimbursed, c.supplemented, c.invoice, c.highValue]);
      }
      deptRows.push([d.department, '小计', d.count, d.amount, d.pending, d.reimbursed, d.supplemented, d.invoice, d.highValue]);
    }
    const wsDept = XLSX.utils.aoa_to_sheet(deptRows);
    wsDept['!cols'] = [{ wch: 14 }, { wch: 18 }, { wch: 8 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 12 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsDept, '部门分类统计');

    const empRows = [['报销人员', '笔数', '合计金额', '待报销金额', '已报销金额', '已补充附件金额', '无发票笔数', '高额配件笔数', '附件数量']];
    for (const e of stats.employees) {
      empRows.push([e.name, e.count, e.amount, e.pending, e.reimbursed, e.supplemented, e.noInvoice, e.highValue, e.files]);
    }
    const wsEmp = XLSX.utils.aoa_to_sheet(empRows);
    wsEmp['!cols'] = [{ wch: 14 }, { wch: 8 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 12 }, { wch: 14 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, wsEmp, '员工报销统计');

    const overview = [
      ['GOODWORK 古德車房 · 报销统计报告'],
      ['统计范围', `${start} 至 ${end}`],
      ['生成时间', localTimestamp()],
      [],
      ['总览指标', '数值'],
      ['申请总笔数', stats.count],
      ['报销总金额', stats.amount],
      ['待报销金额', stats.statusAmounts.pending],
      ['待报销笔数', stats.statusCounts.pending],
      ['已报销金额', stats.statusAmounts.reimbursed],
      ['已报销笔数', stats.statusCounts.reimbursed],
      ['已补充附件金额', stats.statusAmounts.supplemented],
      ['已补充附件笔数', stats.statusCounts.supplemented],
      ['有发票笔数', stats.invoiceCount],
      ['无发票笔数', stats.count - stats.invoiceCount],
      ['有发票比例', `${(stats.invoiceRate * 100).toFixed(1)}%`],
      ['高额配件笔数', stats.highValueCount],
      ['高额配件金额', stats.highValueAmount],
      ['附件总数', stats.fileCount],
      [],
      ['金额最高部门', stats.departments.slice().sort((a, b) => b.amount - a.amount)[0]?.department || '—'],
      ['金额最高员工', stats.employees[0]?.name || '—'],
      ['金额最高分类', (() => {
        const all = stats.departments.flatMap((d) => d.categories.map((c) => ({ d: d.department, c })));
        const top = all.sort((a, b) => b.c.amount - a.c.amount)[0];
        return top ? `${top.d} / ${top.c.category}` : '—';
      })()],
    ];
    const wsOverview = XLSX.utils.aoa_to_sheet(overview);
    wsOverview['!cols'] = [{ wch: 22 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, wsOverview, '总览报告');

    const files = [['日期', '报销人员', '部门', '金额', '附件名称', '文件大小', '写入状态']];
    for (const t of stats.tasks) {
      for (const a of t.attachments || []) {
        files.push([dateKeyOf(t.appliedAt), t.applicant, t.department, t.amount, a.name, a.size, a.written ? '已写入 D 盘' : '本地暂存']);
      }
    }
    if (files.length === 1) files.push(['该范围内没有附件', '', '', '', '', '', '']);
    const wsFiles = XLSX.utils.aoa_to_sheet(files);
    wsFiles['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 35 }, { wch: 12 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsFiles, '附件清单');

    return wb;
  }

  async exportExcel(fromReport = false) {
    if (this.exporting) return;
    if (!this.ensureValidRange()) return;
    const stats = this.computeStats(this.rangeTasks());
    if (!stats.count) {
      this.toast('没有可导出的数据', '请调整导出时间范围后再试。');
      return;
    }
    this.exporting = true;
    const btns = $$('[data-rb="export"], [data-rb="report-export"]', this.root);
    btns.forEach((b) => { b.disabled = true; });
    try {
      let blob;
      let sheetCount = 5;
      let attachmentData = null;
      let embedded = false;
      try {
        const ExcelJS = await this.loadExcelJS();
        attachmentData = await this.prepareExcelAttachments(stats);
        const wb = this.buildStatsWorkbookExcelJS(ExcelJS, stats, this.exportStart, this.exportEnd, attachmentData);
        const links = wb.__goodworkLinks || { detail: [], files: [] };
        const buffer = await wb.xlsx.writeBuffer();
        let finalBuffer = buffer;
        if (links.detail.length || links.files.length) {
          try {
            const fflate = await this.loadFFlate();
            const patched = this.injectInternalHyperlinks(fflate, buffer, links);
            if (patched) finalBuffer = patched;
          } catch (linkErr) {
            console.warn('附件预览内部链接写入失败', linkErr);
          }
        }
        blob = new Blob([finalBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        sheetCount = 5 + (attachmentData.previewTasks.length ? 1 : 0);
        embedded = true;
      } catch (excelJsErr) {
        console.warn('带附件 Excel 生成失败，回退到普通 Excel', excelJsErr);
        const XLSX = await this.loadXLSX();
        const wb = this.buildWorkbook(XLSX, stats, this.exportStart, this.exportEnd);
        const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        sheetCount = 5;
      }
      const fileName = `GOODWORK报销统计_${this.exportStart}_至_${this.exportEnd}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      if (this.folderStatus === 'connected' && await this.ensureFolderPermission(false)) {
        try {
          const fh = await this.folderHandle.getFileHandle(`报销统计_${this.exportStart}_至_${this.exportEnd}.xlsx`, { create: true });
          const w = await fh.createWritable();
          await w.write(blob);
          await w.close();
        } catch (err) {
          console.warn('统计表写入 D 盘失败', err);
        }
      }
      const extra = embedded && attachmentData
        ? ` · ${attachmentData.imageCount} 张图片、${attachmentData.docCount} 个文档附件已嵌入${attachmentData.missingCount ? `，${attachmentData.missingCount} 个未能取回` : ''}`
        : '';
      const warnNote = this.previewWarnings?.length
        ? ` · ${this.previewWarnings.length} 个附件改用占位图（${this.previewWarnings[0]}）`
        : '';
      this.toast('Excel 已导出', `${stats.count} 笔 · ${sheetCount} 个工作表${extra}${warnNote}。`, 'ok');
      if (fromReport) this.closeReport();
    } catch (err) {
      console.error(err);
      this.toast('Excel 导出失败', err?.message || '请稍后重试。');
    } finally {
      this.exporting = false;
      btns.forEach((b) => { b.disabled = false; });
    }
  }

  /* ---------------- 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） ---------------- */

  summarySource() {
    const end = toDateKey();
    const start = addDays(end, -4);
    const flagTargets = ['门店运维', '其他', '投放充值款', '备货产品'];
    const matchesOf = (t) => [...new Set([t.department, t.category].filter((v) => flagTargets.includes(v)))];
    const list = this.tasks
      .filter((t) => {
        const key = dateKeyOf(t.appliedAt);
        return key >= start && key <= end && Number(t.amount) > 100;
      })
      .sort((a, b) => {
        const byName = String(a.applicant || '').localeCompare(String(b.applicant || ''), 'zh-CN');
        if (byName !== 0) return byName;
        return String(a.appliedAt).localeCompare(String(b.appliedAt));
      });
    const groups = new Map();
    list.forEach((t) => {
      const key = t.applicant || '未填写';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    });
    return { start, end, list, groups, matchesOf };
  }

  openSummary() {
    if (!this.canViewAll()) {
      this.toast('无查看权限', '仅管理员与指定查询账号可以查看报销小结。', 'error');
      return;
    }
    const data = this.summarySource();
    const total = data.list.reduce((s, t) => s + Number(t.amount || 0), 0);
    this.el.summaryMeta.textContent = data.list.length
      ? `${data.start} 至 ${data.end} · 金额 > ¥100 · ${data.list.length} 笔 · ¥${money(total)}`
      : `${data.start} 至 ${data.end} · 金额 > ¥100 · 暂无符合条件的数据`;
    this.el.summaryBody.innerHTML = this.summaryHtml(data);
    this.summaryOpen = true;
    this.el.summary.classList.add('is-open');
    this.el.summary.setAttribute('aria-hidden', 'false');
    this.syncModalBodyClass();
    this.el.summaryBody.scrollTop = 0;
    this.renderSummaryGroups(data);
  }

  closeSummary() {
    if (!this.summaryOpen) return;
    this.summaryOpen = false;
    this.summaryThumbToken += 1;
    this.summaryRenderToken = (this.summaryRenderToken || 0) + 1;
    this.el.summary.classList.remove('is-open');
    this.el.summary.setAttribute('aria-hidden', 'true');
    this.summaryPreviewUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch { /* noop */ } });
    this.summaryPreviewUrls = [];
    this.syncModalBodyClass();
  }

  summaryStatusLabel(s) {
    return {
      draft: '草稿', submitted: '待审批', approved: '待报销',
      reimbursed: '已报销', rejected: '已驳回', cancelled: '已撤销',
    }[s] || STATUS_LABEL[s] || s || '—';
  }

  summaryHtml(data) {
    const { start, end, list, groups, matchesOf } = data;
    if (!list.length) {
      return `<div class="rb-report-empty">
        <span>SUMMARY / 最近 5 天</span>
        <h3>暂无符合条件的报销</h3>
        <p>统计区间 ${start} 至 ${end}，未找到金额大于 ¥100 的报销申请。</p>
      </div>`;
    }
    const total = list.reduce((s, t) => s + Number(t.amount || 0), 0);
    const flagged = list.filter((t) => matchesOf(t).length > 0);
    const attachCount = list.reduce((s, t) => s + (t.attachments?.length || 0), 0);
    const personSum = [...groups.entries()].map(([name, items]) => ({
      name,
      count: items.length,
      amount: items.reduce((s, t) => s + Number(t.amount || 0), 0),
      flagCount: items.filter((t) => matchesOf(t).length > 0).length,
    }));

    const metrics = `<div class="rb-report-metrics rb-summary-metrics">
      <div class="rb-report-metric hero"><span>合计金额</span><b>¥${money(total)}</b><small>金额 > ¥100</small></div>
      <div class="rb-report-metric"><span>申请笔数</span><b>${list.length}</b><small>最近 5 天</small></div>
      <div class="rb-report-metric"><span>申请人</span><b>${groups.size}</b><small>按人汇总</small></div>
      <div class="rb-report-metric"><span>重点分类</span><b>${flagged.length}</b><small>橙色标出</small></div>
      <div class="rb-report-metric"><span>附件</span><b>${attachCount}</b><small>可直接查看</small></div>
    </div>`;

    const people = `<div class="rb-summary-people">
      ${personSum.map((p) => `<div class="rb-summary-person-card">
        <span class="rb-avatar">${esc(String(p.name).slice(0, 1) || '?')}</span>
        <div class="rb-summary-person-copy">
          <b>${esc(p.name)}</b>
          <span>${p.count} 笔${p.flagCount ? ` · <em>重点 ${p.flagCount} 笔</em>` : ''}</span>
        </div>
        <strong>¥${money(p.amount)}</strong>
      </div>`).join('')}
    </div>`;

    return `${metrics}
      <div class="rb-report-section">
        <div class="rb-report-section-head"><div><span>PEOPLE / 申请人</span><h3>申请人汇总</h3></div><p>${groups.size} 人 · ${list.length} 笔</p></div>
        ${people}
      </div>
      <div class="rb-report-section">
        <div class="rb-report-section-head"><div><span>DETAILS / 明细</span><h3>按申请人查看报销内容</h3></div><p>点击附件缩略图可直接查看原件</p></div>
        <div class="rb-summary-groups" id="rbSummaryGroups"></div>
      </div>
      <div class="rb-report-foot">统计口径：最近 5 天（${start} 至 ${end}）且金额 > ¥100；门店运维 / 其他 / 投放充值款 / 备货产品以橙色标出。</div>`;
  }

  summaryGroupHtml(name, items, matchesOf) {
    const sum = items.reduce((s, t) => s + Number(t.amount || 0), 0);
    const flagCount = items.filter((t) => matchesOf(t).length > 0).length;
    const rows = items.map((t) => {
      const matched = matchesOf(t);
      return `<article class="rb-summary-item ${matched.length ? 'is-flag' : ''}">
        <div class="rb-summary-item-main">
          <div class="rb-summary-item-top">
            <span class="rb-summary-date">${formatDateTime(t.appliedAt)}</span>
            <span class="rb-badge rb-badge--file">${esc(t.department || '—')} · ${esc(t.category || '—')}</span>
            ${matched.length ? '<span class="rb-summary-flag">重点提醒</span>' : ''}
            <span class="rb-badge ${t.hasInvoice ? 'rb-badge--ok' : 'rb-badge--warn'}">${t.hasInvoice ? '有发票' : '无发票'}</span>
            <span class="rb-badge rb-badge--warn">${this.summaryStatusLabel(t.serverStatus)}</span>
            <b class="rb-summary-amount">¥${money(t.amount)}</b>
          </div>
          <p class="rb-summary-content">${esc(t.content || '未填写报销内容')}</p>
        </div>
        ${this.summaryAttachmentsHtml(t)}
      </article>`;
    }).join('');
    return `<section class="rb-summary-group">
      <header class="rb-summary-group-head">
        <div class="rb-card-person">
          <span class="rb-avatar">${esc(String(name).slice(0, 1) || '?')}</span>
          <div><b>${esc(name)}</b><span>${items.length} 笔 · 重点 ${flagCount} 笔</span></div>
        </div>
        <strong>¥${money(sum)}</strong>
      </header>
      <div class="rb-summary-items">${rows}</div>
    </section>`;
  }

  // 分组明细按帧分批插入，避免上百条记录一次性阻塞主线程
  renderSummaryGroups(data) {
    const box = $('#rbSummaryGroups', this.el.summaryBody);
    if (!box) return;
    const entries = [...data.groups.entries()];
    const token = (this.summaryRenderToken || 0) + 1;
    this.summaryRenderToken = token;
    let index = 0;
    const step = () => {
      if (token !== this.summaryRenderToken || !this.summaryOpen) return;
      // 每帧插入两组，配合明细行的 content-visibility 降低重排成本
      const chunk = entries.slice(index, index + 2);
      index += 2;
      if (chunk.length) {
        box.insertAdjacentHTML('beforeend', chunk.map(([name, items]) => this.summaryGroupHtml(name, items, data.matchesOf)).join(''));
      }
      if (index < entries.length) requestAnimationFrame(step);
      else this.hydrateSummaryThumbs();
    };
    requestAnimationFrame(step);
  }

  summaryAttachmentsHtml(task) {
    const files = task.attachments || [];
    if (!files.length) return '<div class="rb-summary-files is-empty">无附件</div>';
    const shown = files.slice(0, 2);
    const rest = files.length - shown.length;
    const buttons = shown.map((a) => {
      const common = `data-summary-attach data-task-id="${esc(task.id)}" data-attach-id="${esc(a.id)}" title="查看附件 ${esc(a.name || '附件')}"`;
      if (isImageAttachment(a)) {
        return `<button type="button" class="rb-summary-thumb" ${common}>
          <img data-summary-img data-task-id="${esc(task.id)}" data-attach-id="${esc(a.id)}" alt="${esc(a.name || '附件')}" />
          <span class="rb-summary-thumb-loading">加载中</span>
        </button>`;
      }
      return `<button type="button" class="rb-summary-file" ${common}>
        <span class="rb-summary-file-icon">${ICON.file}</span><span>${esc(a.name || '附件')}</span>
      </button>`;
    }).join('');
    return `<div class="rb-summary-files">${buttons}${rest > 0 ? `<span class="rb-summary-more">+${rest}</span>` : ''}</div>`;
  }

  async hydrateSummaryThumbs() {
    const token = ++this.summaryThumbToken;
    const nodes = $$('[data-summary-img]', this.el.summaryBody);
    let cursor = 0;
    const loadOne = async () => {
      while (cursor < nodes.length) {
        const img = nodes[cursor];
        cursor += 1;
        if (token !== this.summaryThumbToken || !this.summaryOpen) return;
        if (img.dataset.summaryLoaded) continue;
        img.dataset.summaryLoaded = '1';
        const task = this.tasks.find((t) => t.id === img.dataset.taskId);
        const meta = task?.attachments?.find((a) => a.id === img.dataset.attachId);
        const wrap = img.closest('.rb-summary-thumb');
        const markMissing = () => {
          wrap?.classList.add('is-missing');
          const hint = wrap?.querySelector('.rb-summary-thumb-loading');
          if (hint) hint.textContent = '无法加载';
        };
        if (!meta) { markMissing(); continue; }
        try {
          const blob = await this.ensureAttachmentBlob(meta);
          if (token !== this.summaryThumbToken || !this.summaryOpen) return;
          if (!blob) { markMissing(); continue; }
          const url = URL.createObjectURL(blob);
          this.summaryPreviewUrls.push(url);
          img.src = url;
          wrap?.classList.add('is-ready');
        } catch {
          markMissing();
        }
        // 两路加载 + 每张让出一帧，缩略图再多也不阻塞滚动
        await new Promise((r) => setTimeout(r, 0));
      }
    };
    await Promise.all([loadOne(), loadOne()]);
  }

  /* ---------------- 预览 / 收尾 ---------------- */

  async openAttachmentPreview(taskId, attachmentId) {
    const task = this.tasks.find((t) => t.id === taskId);
    const meta = task?.attachments?.find((a) => a.id === attachmentId)
      || this.findAttachmentMeta(attachmentId);
    if (!meta) {
      this.toast('附件不存在', '未找到该附件记录。');
      return;
    }
    const requestId = (this.previewRequestId || 0) + 1;
    this.previewRequestId = requestId;
    if (this.previewUrl) { URL.revokeObjectURL(this.previewUrl); this.previewUrl = null; }
    this.el.previewContent.innerHTML = '<div class="rb-preview-loading">正在读取附件…</div>';
    this.el.preview.classList.add('is-open');
    this.el.preview.setAttribute('aria-hidden', 'false');
    this.syncModalBodyClass();
    try {
      const blob = await this.ensureAttachmentBlob(meta);
      if (this.previewRequestId !== requestId) return;
      if (!blob) throw new Error('本地与云端均未找到该附件');
      const name = meta.name || blob.name || '附件';
      const size = Number(blob.size) || Number(meta.size) || 0;
      const type = String(blob.type || meta.type || '').toLowerCase();
      const ext = fileExtension(name);
      const isImage = isImageAttachment({ ...meta, type }) || ext === '.svg';
      const isPdf = type === 'application/pdf' || ext === '.pdf';
      const bar = `<div class="rb-preview-bar"><span>${esc(name)} · ${formatBytes(size)}</span><button type="button" class="rb-btn ghost" data-download-attach="${esc(meta.id)}">下载附件</button></div>`;
      if (isImage) {
        this.previewUrl = URL.createObjectURL(blob);
        this.el.previewContent.innerHTML = `<div class="rb-preview-figure"><img src="${this.previewUrl}" alt="${esc(name)}" />${bar}</div>`;
      } else if (isPdf) {
        this.previewUrl = URL.createObjectURL(blob);
        this.el.previewContent.innerHTML = `<div class="rb-preview-pdf"><iframe src="${this.previewUrl}" title="${esc(name)}"></iframe>${bar}</div>`;
      } else {
        this.el.previewContent.innerHTML = `<div class="rb-preview-doc">
          <span class="rb-preview-doc-icon">${ICON.file}</span>
          <h3>${esc(name)}</h3>
          <p>${formatBytes(size)} · 该格式无法在页面内预览，请下载后查看。</p>
          <button type="button" class="rb-btn" data-download-attach="${esc(meta.id)}">下载附件</button>
        </div>`;
      }
    } catch (err) {
      if (this.previewRequestId !== requestId) return;
      this.el.previewContent.innerHTML = '';
      this.closePreview();
      this.toast('附件无法查看', err?.message || '请稍后重试。');
    }
  }

  closePreview() {
    this.previewRequestId = (this.previewRequestId || 0) + 1;
    this.el.preview.classList.remove('is-open');
    this.el.preview.setAttribute('aria-hidden', 'true');
    this.el.previewContent.innerHTML = '';
    if (this.previewUrl) { URL.revokeObjectURL(this.previewUrl); this.previewUrl = null; }
    this.syncModalBodyClass();
  }
}
