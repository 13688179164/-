/**
 * AuthCloudSync：账号登录 + 云函数数据层
 * 与 CloudSync 保持相同的外部接口，供 ReimburseBoard / main.js 直接替换。
 */
import cloudbase from '../../vendor/cloudbase-v3.esm.js';
import { resolveEnv } from './env.js?v=20261129v2';

const ENV = resolveEnv();
const LS_TASKS = 'goodwork.reimburse.tasks.v3';
const LS_PROCESSED = 'goodwork.reimburse.processed.v1';
const LS_PENDING = 'goodwork.reimburse.pendingCreate.v1';
const POLL_MS = 15000;

// datetime-local 的值没有时区，统一按门店本地时间 +08:00 提交，
// 兼容尚未升级时区解析的云函数版本
function withStoreOffset(value) {
  const v = String(value == null ? '' : value).trim();
  if (!v) return v;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(v)) return v;
  return /T\d{2}:\d{2}$/.test(v) ? `${v}:00+08:00` : `${v}+08:00`;
}

const app = cloudbase.init({ env: ENV });
const auth = app.auth();

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

function isSample(t) {
  return String(t?.id || '').startsWith('GW-RB-SAMPLE');
}

function extOf(name, type) {
  const m = String(name || '').match(/\.([A-Za-z0-9]{1,6})$/);
  if (m) return m[1].toLowerCase();
  const sub = String(type || '').split('/')[1] || 'bin';
  return sub.replace(/[^a-z0-9]/gi, '').slice(0, 6) || 'bin';
}

function fileSafe(name) {
  return String(name || 'file').replace(/[^\w.\-\u4e00-\u9fa5]/g, '_').slice(-80);
}

const MAX_UPLOAD_PX = 1600;
const JPEG_QUALITY = 0.82;
// 小图直接上传：几十 KB 的截图压缩收益很低，却能省掉数百毫秒解码时间
const SKIP_COMPRESS_BYTES = 900 * 1024;

let imageWorker = null;
let imageJobSeq = 0;
const imageJobs = new Map();

function getImageWorker() {
  if (imageWorker) return imageWorker;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
  try {
    imageWorker = new Worker(new URL('./imageWorker.js', import.meta.url));
    imageWorker.onmessage = (event) => {
      const job = imageJobs.get(event.data && event.data.id);
      if (!job) return;
      imageJobs.delete(event.data.id);
      if (event.data.ok) job.resolve(event.data.blob);
      else job.reject(new Error(event.data.error || '图片压缩失败'));
    };
    imageWorker.onerror = () => {
      imageJobs.forEach((job) => job.reject(new Error('图片压缩线程异常')));
      imageJobs.clear();
      try { imageWorker.terminate(); } catch { /* noop */ }
      imageWorker = null;
    };
    return imageWorker;
  } catch {
    imageWorker = null;
    return null;
  }
}

function compressInWorker(blob) {
  const worker = getImageWorker();
  if (!worker) return Promise.reject(new Error('后台压缩不可用'));
  return new Promise((resolve, reject) => {
    const id = ++imageJobSeq;
    const timer = setTimeout(() => {
      if (!imageJobs.has(id)) return;
      imageJobs.delete(id);
      reject(new Error('图片压缩超时'));
    }, 15000);
    imageJobs.set(id, {
      resolve: (out) => { clearTimeout(timer); resolve(out); },
      reject: (err) => { clearTimeout(timer); reject(err); },
    });
    worker.postMessage({ id, blob, max: MAX_UPLOAD_PX, quality: JPEG_QUALITY });
  });
}

function compressOnMain(blob) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_UPLOAD_PX / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((out) => resolve(out || blob), 'image/jpeg', JPEG_QUALITY);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(blob); };
    img.src = url;
  });
}

async function compressImage(blob) {
  if (!blob || !String(blob.type || '').startsWith('image/')) return blob;
  if (blob.size <= SKIP_COMPRESS_BYTES) return blob;
  try {
    return await compressInWorker(blob);
  } catch (err) {
    console.warn('[cloud] 后台图片压缩不可用，回退主线程', err?.message || err);
    return compressOnMain(blob);
  }
}

export class AuthCloudSync {
  constructor({ getState, applyState, getAttachmentBlob, putAttachmentBlob, onAttachmentsUploaded, onStatus, onToast }) {
    this.getState = () => {
      const tasks = (readJson(LS_TASKS, []) || []).filter((t) => !isSample(t));
      const processedEvents = (readJson(LS_PROCESSED, []) || []).filter((e) => !isSample({ id: e.taskId }));
      return { tasks, processedEvents };
    };
    this.applyState = applyState || (() => {});
    this.getAttachmentBlob = getAttachmentBlob || (async () => null);
    this.putAttachmentBlob = putAttachmentBlob || (async () => {});
    this.onAttachmentsUploaded = onAttachmentsUploaded || (() => {});
    this.onStatus = onStatus || (() => {});
    this.onToast = onToast || (() => {});

    this.status = 'idle';
    this.connected = false;
    this.syncing = false;
    this.applying = false;
    this.errorDetail = '';
    this.user = null;
    this.users = [];
    this._remote = new Map();
    this._pushTimer = null;
    this._pollTimer = null;
    this._pushing = false;
    this._pushQueued = false;
    this._visBound = false;
    this._initialized = false;
    // 仅保护“本地已新建、尚未被云端确认”的记录；其余云端缺失的记录视为已被删除
    this._pendingCreates = new Set(readJson(LS_PENDING, []));
  }

  isConnected() { return this.connected; }

  getStatus() {
    return {
      connected: this.connected,
      syncing: this.syncing,
      status: this.status,
      user: this.user,
      taskCount: this._remote.size,
      error: this.errorDetail,
      lastSyncAt: this.lastSyncAt || '',
    };
  }

  async api(action, data = {}) {
    const res = await app.callFunction({ name: 'api', data: { action, ...data } });
    const out = res && res.result;
    if (!out) throw new Error('云函数没有返回结果');
    if (!out.ok) throw new Error(out.message || '操作失败');
    return out;
  }

  async init() {
    if (this._initialized && this.connected) return;
    this.status = 'connecting';
    this.onStatus('connecting', { message: '正在登录云开发…' });
    try {
      const state = await auth.getLoginState();
      if (!state) throw new Error('请先登录');
      const profile = await this.api('profile');
      this.user = profile.user;
      window.__AUTH_USER__ = profile.user;
      this.connected = true;
      this.status = 'connected';
      this._initialized = true;
      this.onStatus('connected', { message: '云已连接' });
      await this.pullNow({ silent: true });
      this.startPoll();
      if (!this._visBound) {
        this._visBound = true;
        // 页面从后台切回前台时立即补拉一次，避免管理员长时间看不到成员新提交
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) this.pullNow({ silent: true }).catch(() => {});
        });
      }
    } catch (e) {
      this.connected = false;
      this.status = 'error';
      this.errorDetail = e.message || String(e);
      this.onStatus('error', { message: this.errorDetail });
      throw e;
    }
  }

  async connect() { return this.init(); }

  disconnect() {
    this.stopPoll();
    this.connected = false;
    this.status = 'disconnected';
    this.onStatus('disconnected', { message: '已断开' });
  }

  startPoll() {
    this.stopPoll();
    this._pollTimer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      this.pullNow({ silent: true }).catch(() => {});
    }, POLL_MS);
  }

  stopPoll() {
    if (this._pollTimer) clearInterval(this._pollTimer);
    this._pollTimer = null;
  }

  mapTask(t, atts, ocrs) {
    const s = t.status;
    const uiStatus = s === 'reimbursed' ? 'reimbursed' : (s === 'supplemented' ? 'supplemented' : 'pending');
    return {
      id: t.id,
      applicant: t.applicant || '',
      applicantUid: t.applicant_uid || '',
      amount: Number(t.amount) || 0,
      department: t.department || '其他',
      category: t.category || '其他',
      appliedAt: t.applied_at,
      content: t.content || '',
      status: uiStatus,
      serverStatus: s,
      hasInvoice: !!t.has_invoice,
      invoiceReceived: !!t.invoice_received,
      invoiceReceivedAt: t.invoice_received_at || null,
      reimbursedAt: t.reimbursed_at || null,
      reimbursedFrom: null,
      highValuePart: !!t.high_value_part,
      crossMonth: t.cross_month,
      stockingCost: t.stocking_cost,
      legacyUnclaimed: !!t.legacy_unclaimed,
      attachments: (atts || []).map((a) => ({
        id: a.id,
        name: a.name || '附件',
        size: Number(a.size) || 0,
        type: a.mime_type || '',
        cloudFileId: a.cloud_file_id || '',
      })),
      riskFlag: !!t.risk_flag,
      riskLevel: t.risk_level || '',
      riskAmount: t.risk_amount == null ? null : Number(t.risk_amount),
      riskReason: t.risk_reason || '',
      riskSource: t.risk_source || '',
      riskReview: t.risk_review || '',
      riskCheckedAt: t.risk_checked_at || null,
      ocrItems: (ocrs || []).map((o) => ({
        id: o.id,
        attachmentId: o.attachment_id || '',
        name: o.attachment_name || '',
        amount: o.recognized_amount == null ? null : Number(o.recognized_amount),
        status: o.status || '',
        reason: o.reason || '',
        confidence: Number(o.confidence) || 0,
      })),
      createdAt: t.applied_at,
      updatedAt: t.updated_at,
      order: Date.parse(t.applied_at) || Date.now(),
    };
  }

  async pullNow({ silent = true } = {}) {
    if (this.applying || !this.connected) return false;
    const out = await this.api('list', {});
    // 管理员可见账号列表：报销人员下拉用真实账号姓名，避免输入不一致导致归属丢失
    if (Array.isArray(out.users)) this.users = out.users;
    const byTask = new Map();
    for (const a of out.attachments || []) {
      if (!byTask.has(a.task_id)) byTask.set(a.task_id, []);
      byTask.get(a.task_id).push(a);
    }
    const ocrByTask = new Map();
    for (const o of out.ocr || []) {
      if (!ocrByTask.has(o.task_id)) ocrByTask.set(o.task_id, []);
      ocrByTask.get(o.task_id).push(o);
    }
    const serverTasks = out.tasks || [];
    const serverIds = new Set(serverTasks.map((t) => t.id));
    // 云端已出现该 ID = 创建已被确认，移出“待创建”集合
    for (const id of [...this._pendingCreates]) {
      if (serverIds.has(id)) this.clearPendingCreate(id);
    }
    // 只保护本地新建、云端尚未确认的记录；
    // 其余“云端缺失”的记录说明已在别的设备被删除，必须从本地移除，否则会一直残留
    const localOnly = this.getState().tasks.filter(
      (t) => !serverIds.has(t.id) && this._pendingCreates.has(t.id)
    );
    const tasks = [
      ...localOnly,
      ...serverTasks
        .filter((t) => t.status !== 'cancelled')
        .map((t) => this.mapTask(t, byTask.get(t.id), ocrByTask.get(t.id))),
    ].sort((a, b) => (Number(b.order) || 0) - (Number(a.order) || 0));
    this._remote = new Map(serverTasks.map((t) => [t.id, t]));
    this.applying = true;
    try {
      this.applyState({ tasks, processedEvents: this.getState().processedEvents }, { source: 'cloud', silent });
    } finally {
      this.applying = false;
    }
    this.lastSyncAt = new Date().toISOString();
    this.onStatus('connected', { message: '已同步' });
    return true;
  }

  markLocalChange() {
    if (this._pushTimer) clearTimeout(this._pushTimer);
    this._pushTimer = setTimeout(() => {
      this.pushNow({ silent: true }).catch((e) => {
        this.errorDetail = e.message;
        this.onStatus('error', { message: e.message });
      });
    }, 700);
  }

  markPendingCreate(id) {
    if (!id) return;
    this._pendingCreates.add(id);
    this._persistPendingCreates();
  }

  clearPendingCreate(id) {
    if (this._pendingCreates.delete(id)) this._persistPendingCreates();
  }

  _persistPendingCreates() {
    try { localStorage.setItem(LS_PENDING, JSON.stringify([...this._pendingCreates])); } catch {}
  }

  async uploadAttachment(taskId, att) {
    if (!att || att.cloudFileId) return att;
    let blob = null;
    try { blob = await this.getAttachmentBlob(att.id); } catch { blob = null; }
    if (!blob) return att;
    const compressed = await compressImage(blob);
    const path = `attachments/${this.user.username}/${taskId}/${att.id}-${Date.now()}.${extOf(att.name, compressed.type)}`;
    const upRes = await app.storage.from('tasks').upload(path, compressed);
    if (upRes && upRes.error) {
      throw new Error(`附件上传失败：${upRes.error.message || upRes.error}`);
    }
    const fileID = `cos:tasks/${path}`;
    att.cloudFileId = fileID;
    const attachRes = await this.api('attach', {
      taskId,
      name: att.name,
      size: compressed.size,
      mime: compressed.type || att.type || 'application/octet-stream',
      fileID,
    });
    // 服务端会生成自己的附件 ID；把本机原图同时挂到该 ID 下，
    // 这样提交后 pullNow 拿到服务端附件 ID 时，OCR 仍能直接读到本机图片，无需重新下载。
    const serverAttachmentId = attachRes?.attachment?.id;
    if (serverAttachmentId && serverAttachmentId !== att.id) {
      try {
        await this.putAttachmentBlob(serverAttachmentId, blob, att);
      } catch (err) {
        console.warn('[cloud] 附件本机缓存映射失败', err?.message || err);
      }
    }
    return att;
  }

  async uploadTaskAttachments(task) {
    const pending = (task.attachments || []).filter((a) => !a.cloudFileId);
    if (!pending.length) return;
    // 两路上传并发：多图提交明显更快，同时避免把手机网络占满
    const concurrency = Math.min(2, pending.length);
    let cursor = 0;
    const run = async () => {
      while (cursor < pending.length) {
        const att = pending[cursor];
        cursor += 1;
        await this.uploadAttachment(task.id, att);
        // 每个附件处理完主动让出主线程，保证上传期间界面仍可点击/滚动
        await new Promise((r) => setTimeout(r, 0));
      }
    };
    await Promise.all(Array.from({ length: concurrency }, run));
  }

  // 系统自检：验证云存储桶可写
  // 用 1x1 PNG（兼容 MIME 限制），按天使用不同路径，上传前清理同日旧文件
  async testStorage() {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], 'last-check.png', { type: 'image/png' });
    const tryRemove = async (p) => {
      try { await app.storage.from('tasks').remove([`cos:tasks/${p}`]); } catch {}
    };
    // 清理历史遗留的固定文件，避免“已存在”报错
    await tryRemove('selfcheck/last-check.png');
    let path = `selfcheck/${day}.png`;
    await tryRemove(path);
    const t0 = performance.now();
    let up = await app.storage.from('tasks').upload(path, file);
    if (up && up.error && /already exists|ALREADY_EXISTS/i.test(up.error.message || up.error || '')) {
      // 删除接口不可用时，改用带时间戳的路径，保证能真实写入
      path = `selfcheck/${day}-${Date.now()}.png`;
      up = await app.storage.from('tasks').upload(path, file);
    }
    if (up && up.error) throw new Error(`上传失败：${up.error.message || up.error}`);
    const ms = Math.round(performance.now() - t0);
    await tryRemove(path);
    return `上传成功 · ${ms} ms`;
  }

  async pushNow({ force = false, silent = true } = {}) {
    if (!this.connected) return false;
    // 🔧 正在推送或正在应用云端状态时不要直接丢弃本次变更，排队等当前任务结束后重试
    if (this._pushing || this.applying) {
      this._pushQueued = true;
      return false;
    }
    this._pushing = true;
    const state = this.getState();
    const local = state.tasks || [];
    const localIds = new Set(local.map((t) => t.id));
    try {
      for (const t of local) {
        const remote = this._remote.get(t.id);
        if (!remote) {
          // 只创建“本地新建、尚未上云”的记录；
          // 其余云端不存在但本地残留的记录是被删除的，不能再次创建（否则会“复活”）
          if (!this._pendingCreates.has(t.id)) continue;
          try {
            await this.api('create', {
              clientId: t.id,
              applicant: t.applicant,
              amount: t.amount,
              department: t.department,
              category: t.category,
              appliedAt: withStoreOffset(t.appliedAt),
              content: t.content,
              hasInvoice: t.hasInvoice,
            });
          } catch (createErr) {
            // 上一次推送已创建成功（例如提交阶段失败后重试），不重复报错
            if (!/duplicate|已存在|23505/i.test(createErr?.message || '')) throw createErr;
          }
          this.clearPendingCreate(t.id);
          await this.uploadTaskAttachments(t);
          try {
            await this.api('submit', { taskId: t.id });
          } catch (submitErr) {
            // 已经提交过（并发重试），视为成功
            if (!/状态|INVALID_STATE/i.test(submitErr?.message || '')) throw submitErr;
          }
          continue;
        }
        const rs = remote.status;
        if (t.status === 'reimbursed') {
          if (rs === 'submitted' && this.user.role === 'admin') {
            await this.api('review', { taskId: t.id, decision: 'approve', note: '' });
            await this.api('reimburse', { taskId: t.id });
          } else if (rs === 'approved') {
            await this.api('reimburse', { taskId: t.id });
          }
          continue;
        }
        // 字段修改：仅草稿/待审批允许
        if (['draft', 'submitted'].includes(rs)) {
          const changed = Number(remote.amount) !== Number(t.amount)
            || (remote.applicant || '') !== (t.applicant || '')
            || remote.department !== t.department
            || remote.category !== t.category
            || (remote.content || '') !== (t.content || '')
            || !!remote.has_invoice !== !!t.hasInvoice
            || String(remote.applied_at || '').slice(0, 16) !== String(t.appliedAt || '').slice(0, 16);
          if (changed) {
            await this.api('update', {
              taskId: t.id, applicant: t.applicant, amount: t.amount, department: t.department,
              category: t.category, appliedAt: withStoreOffset(t.appliedAt), content: t.content,
              hasInvoice: t.hasInvoice,
            });
          }
          await this.uploadTaskAttachments(t);
          // 之前提交失败的记录会停留在 draft，这里补交一次
          if (rs === 'draft') {
            try {
              await this.api('submit', { taskId: t.id });
            } catch (submitErr) {
              if (!/状态|INVALID_STATE/i.test(submitErr?.message || '')) throw submitErr;
            }
          }
        }
      }
      // 本地删除 → 云端撤销/删除草稿
      for (const [id, remote] of this._remote) {
        if (localIds.has(id)) continue;
        if (remote.status === 'draft') await this.api('remove', { taskId: id });
        else if (remote.status === 'submitted') await this.api('cancel', { taskId: id });
      }
      await this.pullNow({ silent });
      return true;
    } catch (e) {
      this.errorDetail = e.message || String(e);
      this.onStatus('error', { message: this.errorDetail });
      if (!silent) this.onToast('同步失败', this.errorDetail, 'error');
      throw e;
    } finally {
      this._pushing = false;
      if (this._pushQueued) {
        this._pushQueued = false;
        setTimeout(() => { this.pushNow({ silent: true }).catch(() => {}); }, 300);
      }
    }
  }

  async reviewTask(taskId, decision, note = '') {
    await this.api('review', { taskId, decision, note });
    await this.pullNow({ silent: false });
  }

  async reimburseTask(taskId) {
    await this.api('reimburse', { taskId });
    await this.pullNow({ silent: false });
  }

  // 批量操作复用单笔 action，逐笔调用以兼容已部署的云函数；单笔状态不合法时跳过
  async batchApproveTasks(taskIds) {
    const approved = [];
    const skipped = [];
    for (const id of taskIds) {
      try {
        await this.api('review', { taskId: id, decision: 'approve', note: '' });
        approved.push(id);
      } catch {
        skipped.push(id);
      }
    }
    await this.pullNow({ silent: false });
    return { ok: true, approved, skipped };
  }

  async batchReimburseTasks(taskIds) {
    const reimbursed = [];
    const skipped = [];
    for (const id of taskIds) {
      try {
        await this.api('reimburse', { taskId: id });
        reimbursed.push(id);
      } catch {
        skipped.push(id);
      }
    }
    await this.pullNow({ silent: false });
    return { ok: true, reimbursed, skipped };
  }

  async reassignTask(taskId, username) {
    await this.api('reassign', { taskId, username });
    await this.pullNow({ silent: false });
  }

  async saveRiskCheck(taskId, items) {
    return this.api('risk-save', { taskId, items: items || [] });
  }

  async reviewRisk(taskId, decision, extra = {}) {
    await this.api('risk-review', { taskId, decision, ...extra });
    await this.pullNow({ silent: false });
  }

  async recordDeletion(taskId) {
    const remote = this._remote.get(taskId);
    if (!remote) return;
    if (remote.status === 'draft') await this.removeDraft(taskId);
    else if (remote.status === 'submitted') await this.cancelTask(taskId);
  }

  async cancelTask(taskId) {
    await this.api('cancel', { taskId });
    this.clearPendingCreate(taskId);
    await this.pullNow({ silent: false });
  }

  async removeDraft(taskId) {
    await this.api('remove', { taskId });
    this.clearPendingCreate(taskId);
    await this.pullNow({ silent: false });
  }

  // 管理员删除任意状态的报销记录（成员走 removeDraft / cancelTask）
  async deleteTask(taskId) {
    await this.api('remove', { taskId });
    this.clearPendingCreate(taskId);
    await this.pullNow({ silent: false });
  }

  async syncTaskAttachments(task) {
    if (!this.connected || !this._remote.has(task.id)) return;
    await this.uploadTaskAttachments(task);
  }

  async syncAllAttachments() {
    if (!this.connected) return;
    for (const t of this.getState().tasks) {
      if (this._remote.has(t.id)) await this.uploadTaskAttachments(t);
    }
  }

  async downloadAttachment(fileID) {
    const raw = String(fileID || '');
    let bucket = 'tasks';
    let path = raw;
    if (raw.startsWith('cos:')) {
      const rest = raw.slice(4);
      const slash = rest.indexOf('/');
      bucket = slash > 0 ? rest.slice(0, slash) : 'tasks';
      path = slash > 0 ? rest.slice(slash + 1) : rest;
    } else if (raw.startsWith('pg:')) {
      path = raw.slice(3);
    }
    const res = await app.storage.from(bucket).download(path);
    if (res?.error) throw res.error;
    const data = res?.data ?? res;
    if (data instanceof Blob) return data;
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) return new Blob([data]);
    if (typeof data === 'string') return new Blob([data]);
    throw new Error('附件下载返回格式无效');
  }

  async pullFullState() { return this.pullNow({ silent: true }); }
}
