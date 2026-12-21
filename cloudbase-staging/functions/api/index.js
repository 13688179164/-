const cloud = require('@cloudbase/node-sdk');
const app = cloud.init({ env: cloud.SYMBOL_CURRENT_ENV });

const ENDPOINT = process.env.PG_ENDPOINT;
const API_KEY = process.env.TCB_API_KEY;

async function q(sql, parameters = []) {
  const r = await fetch(`${ENDPOINT}/v1/rdb/exec-pgsql`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, parameters, role: 'cloudbase_postgres' }),
  });
  const text = await r.text();
  if (!r.ok) {
    const err = new Error(text.slice(0, 300));
    err.status = r.status;
    throw err;
  }
  return JSON.parse(text);
}

async function currentUser() {
  const info = await app.auth().getUserInfo();
  const uid = info && info.uid;
  if (!uid) return null;
  const rows = await q(
    'select username, auth_uid, name, role, status from goodwork_users where auth_uid = $1',
    [uid]
  );
  if (!rows.length) return null;
  const u = rows[0];
  if (u.status !== 'active') return null;
  return u;
}

function fail(code, message) {
  return { ok: false, code, message };
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function text(v, max = 500) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// 与前端 receiptOcr.assessRisk 保持同一套阈值：
// ≤0.01 一致；>2 且 >5% 风险；其余待核对；全部未识别 → 未识别
// 员工申请范围限制：与前端 src/core/reimburseConfig.js 的 EMPLOYEE_APPLY_LIMITS 保持一致。
// 打车费/停车费/福利费/客户退款/货运物流（运费）按部门限制；
// 门店运维只开放“工具、耗材”两个分类；橘子只开放洗美部门。
const STORE_OPS_LIMIT = {
  departments: ['打车费', '停车费', '货运物流', '福利费', '客户退款', '门店运维'],
  categories: {
    打车费: ['打车费'],
    停车费: ['停车费'],
    货运物流: ['货运物流'],
    客户退款: ['客户退款'],
    门店运维: ['工具', '耗材'],
  },
};
const WASH_LIMIT = { departments: ['洗美'] };
const EMPLOYEE_APPLY_LIMITS = {
  刘长江: STORE_OPS_LIMIT,
  liuchangjiang0005: STORE_OPS_LIMIT,
  龚宇: STORE_OPS_LIMIT,
  gongyu0008: STORE_OPS_LIMIT,
  陈俊杰: STORE_OPS_LIMIT,
  chenjunjie0004: STORE_OPS_LIMIT,
  林福承: STORE_OPS_LIMIT,
  林承福: STORE_OPS_LIMIT,
  linfuchen0007: STORE_OPS_LIMIT,
  罗阳: STORE_OPS_LIMIT,
  luoyang0006: STORE_OPS_LIMIT,
  橘子: WASH_LIMIT,
  juzichejian0009: WASH_LIMIT,
};

function applyLimitOf(user) {
  if (!user || user.role === 'admin') return null;
  return EMPLOYEE_APPLY_LIMITS[user.name] || EMPLOYEE_APPLY_LIMITS[user.username] || null;
}

// 可查看全部报销记录的账号（按姓名匹配；管理员天然拥有）。
// 仅扩大查询范围，不授予审批、报销、改归属等管理员操作。
const VIEW_ALL_NAMES = ['甘文康', '李古月'];

function canViewAll(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return VIEW_ALL_NAMES.includes(user.name);
}

function checkApplyLimit(user, department, category, previous) {
  const rule = applyLimitOf(user);
  if (!rule) return null;
  // 历史记录保持原部门/分类不变时允许保存
  if (previous && previous.department === department && previous.category === category) return null;
  if (!rule.departments.includes(department)) return '当前账号不能申请该部门';
  const allowedCats = rule.categories && rule.categories[department];
  if (allowedCats && !allowedCats.includes(category)) return '当前账号不能申请该分类';
  return null;
}

function computeRisk(declared, total, recognizedCount, unrecognizedCount, hasTransfer) {
  const diff = round2(Math.abs(declared - total));
  let level = 'unrecognized';
  let reason = '附件金额未识别，需人工补录后核对';
  if (recognizedCount > 0) {
    if (diff <= 0.01) {
      level = 'match';
      reason = '附件识别金额与申报一致';
    } else if (diff > 2 && diff > declared * 0.05) {
      level = 'risk';
      reason = `识别合计 ¥${total.toFixed(2)}，与申报相差 ¥${diff.toFixed(2)}`;
    } else {
      level = 'pending';
      reason = `识别合计 ¥${total.toFixed(2)}，差额 ¥${diff.toFixed(2)}，需核对`;
    }
    if (hasTransfer && level === 'match') {
      level = 'pending';
      reason = `识别合计 ¥${total.toFixed(2)}，转账截图需确认到账`;
    } else if (level === 'risk' && hasTransfer) {
      level = 'pending';
      reason += '（含转账截图，需确认到账）';
    }
    if (unrecognizedCount > 0 && level !== 'risk') {
      level = 'unrecognized';
      reason = `部分附件未识别（已识别 ¥${total.toFixed(2)}），需人工补录后核对`;
    }
  }
  return { level, flag: level !== 'match', amount: recognizedCount > 0 ? total : null, reason, diff };
}

// 前端传的是 datetime-local 的“墙上时间”（不带时区）。云函数运行在 UTC，
// 若直接 new Date() 会被当作 UTC 解析，导致 +08 用户晚间填报的日期整体后移一天。
// 这里统一按门店本地时区（+08:00）解释；带时区的字符串保持原样。
function appliedAtIso(value) {
  const s = String(value == null ? '' : value).trim();
  if (!s) return new Date().toISOString();
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s);
  const d = new Date(hasTz ? s : `${s}+08:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// 管理员代报：按姓名/用户名解析目标员工账号。
// 查不到账号时保留输入姓名，归属留空并标记历史待认领，避免落到管理员本人名下。
async function resolveApplicant(actor, rawName) {
  const name = text(rawName, 40);
  if (!name) {
    return { applicant: actor.name, applicantUid: actor.auth_uid, legacyUnclaimed: false };
  }
  const rows = await q(
    `select auth_uid, name from goodwork_users
     where status = 'active' and (name = $1 or username = $1)
     order by case when name = $1 then 0 else 1 end
     limit 1`,
    [name]
  );
  if (!rows.length) {
    return { applicant: name, applicantUid: null, legacyUnclaimed: true };
  }
  return { applicant: rows[0].name, applicantUid: rows[0].auth_uid, legacyUnclaimed: false };
}

async function audit(actor, action, targetId, fromStatus, toStatus, detail) {
  await q(
    `insert into goodwork_audit
      (actor_uid, actor_name, action, target_type, target_id, from_status, to_status, detail)
     values ($1,$2,$3,'task',$4,$5,$6,$7::jsonb)`,
    [actor.auth_uid, actor.name, action, targetId, fromStatus, toStatus, JSON.stringify(detail || {})]
  );
}

async function listTasks(user, status) {
  const params = [];
  let where = '1=1';
  if (!canViewAll(user)) {
    params.push(user.auth_uid);
    where += ` and applicant_uid = $${params.length}`;
  }
  if (status && status !== 'all') {
    params.push(status);
    where += ` and status = $${params.length}`;
  }
  params.push(200);
  const tasks = await q(
    `select id, applicant, applicant_uid, amount, department, category, applied_at, content,
            status, has_invoice, invoice_received, reimbursed_at, reviewed_by, reviewed_at,
            review_note, legacy_unclaimed, updated_at,
            risk_flag, risk_level, risk_amount, risk_reason, risk_source, risk_review, risk_checked_at
     from goodwork_tasks
     where ${where}
     order by applied_at desc
     limit $${params.length}`,
    params
  );
  const ids = tasks.map((t) => t.id);
  let attachments = [];
  if (ids.length) {
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(',');
    attachments = await q(
      `select id, task_id, name, size, mime_type, cloud_file_id
       from goodwork_attachments where task_id in (${placeholders}) order by created_at`,
      ids
    );
  }
  let ocr = [];
  if (ids.length) {
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(',');
    ocr = await q(
      `select id, task_id, attachment_id, attachment_name, recognized_amount, status,
              reason, confidence, created_at
       from goodwork_attachment_ocr where task_id in (${placeholders}) order by created_at`,
      ids
    );
  }
  const users = user.role === 'admin'
    ? await q('select username, auth_uid, name, role, status from goodwork_users order by role, username')
    : [];
  return { tasks, attachments, ocr, users };
}

exports.main = async (event) => {
  try {
    const user = await currentUser();
    if (!user) return fail('UNAUTHENTICATED', '未登录或账号未开通');
    const action = text(event && event.action, 40);

    if (action === 'profile') {
      await q('update goodwork_users set last_login_at = now() where auth_uid = $1', [user.auth_uid]);
      return {
        ok: true,
        user: {
          uid: user.auth_uid,
          username: user.username,
          name: user.name,
          role: user.role,
          viewAll: canViewAll(user),
        },
      };
    }

    if (action === 'list') {
      return { ok: true, ...(await listTasks(user, text(event.status, 20))) };
    }

    if (action === 'create') {
      const amount = num(event.amount);
      if (!(amount > 0)) return fail('VALIDATION', '金额必须大于 0');
      const department = text(event.department, 40);
      const category = text(event.category, 40);
      const content = text(event.content, 1000);
      if (!department || !category) return fail('VALIDATION', '部门与分类不能为空');
      const limitError = checkApplyLimit(user, department, category);
      if (limitError) return fail('FORBIDDEN', limitError);
      const clientId = text(event.clientId, 40);
      const id = /^GW-RB-[a-z0-9]{6,20}$/i.test(clientId)
        ? clientId
        : `GW-RB-${Math.random().toString(36).slice(2, 10)}`;
      const appliedAt = appliedAtIso(event.appliedAt);
      if (!appliedAt) return fail('VALIDATION', '日期格式不正确');
      let applicant = user.name;
      let applicantUid = user.auth_uid;
      let legacyUnclaimed = false;
      if (user.role === 'admin') {
        const target = await resolveApplicant(user, event.applicant);
        applicant = target.applicant;
        applicantUid = target.applicantUid;
        legacyUnclaimed = target.legacyUnclaimed;
      }
      const rows = await q(
        `insert into goodwork_tasks
          (id, applicant, amount, department, category, applied_at, content, status,
           has_invoice, applicant_uid, legacy_unclaimed, writer_device_id, created_at, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,'draft',$8,$9,$10,$11,now(),now())
         returning id, status, amount, applied_at`,
        [id, applicant, amount, department, category, appliedAt, content,
          !!event.hasInvoice, applicantUid, legacyUnclaimed, 'web']
      );
      await audit(user, 'create', id, null, 'draft', { amount, category, applicant });
      return { ok: true, task: rows[0] };
    }

    if (action === 'update') {
      const id = text(event.taskId, 60);
      const amount = num(event.amount);
      if (!id || !(amount > 0)) return fail('VALIDATION', '参数不正确');
      const appliedAt = event.appliedAt ? appliedAtIso(event.appliedAt) : new Date().toISOString();
      if (!appliedAt) return fail('VALIDATION', '日期格式不正确');
      const department = text(event.department, 40);
      const category = text(event.category, 40);
      if (!department || !category) return fail('VALIDATION', '部门与分类不能为空');
      const current = await q(
        `select id, applicant, applicant_uid, status, department, category, legacy_unclaimed
         from goodwork_tasks where id=$1`,
        [id]
      );
      if (!current.length) return fail('NOT_FOUND', '报销记录不存在');
      const row = current[0];
      if (!['draft', 'submitted'].includes(row.status)) {
        return fail('INVALID_STATE', '当前状态不允许修改');
      }
      // 管理员可修改任意人的待审批申请；成员只能修改自己的
      if (user.role !== 'admin' && row.applicant_uid !== user.auth_uid) {
        return fail('FORBIDDEN', '只能修改自己的报销申请');
      }
      if (applyLimitOf(user)) {
        const limitError = checkApplyLimit(user, department, category, row);
        if (limitError) return fail('FORBIDDEN', limitError);
      }
      let applicant = row.applicant;
      let applicantUid = row.applicant_uid;
      let legacyUnclaimed = !!row.legacy_unclaimed;
      if (user.role === 'admin' && event.applicant !== undefined) {
        const target = await resolveApplicant(user, event.applicant);
        applicant = target.applicant;
        applicantUid = target.applicantUid;
        legacyUnclaimed = target.legacyUnclaimed;
      }
      const rows = await q(
        `update goodwork_tasks
         set amount=$1, department=$2, category=$3, content=$4, has_invoice=$5,
             applied_at=$6, applicant=$7, applicant_uid=$8, legacy_unclaimed=$9,
             updated_at=now(), version=version+1
         where id=$10 and status in ('draft','submitted')
         returning id, status, applicant, applicant_uid`,
        [amount, department, category, text(event.content, 1000),
          !!event.hasInvoice, appliedAt,
          applicant, applicantUid, legacyUnclaimed, id]
      );
      if (!rows.length) return fail('INVALID_STATE', '当前状态不允许修改');
      await audit(user, 'update', id, row.status, row.status, { applicant });
      return { ok: true, task: rows[0] };
    }

    if (action === 'remove') {
      const id = text(event.taskId, 60);
      if (!id) return fail('VALIDATION', '缺少任务 ID');
      // 管理员可删除任意状态的记录；成员只能删除自己的草稿
      if (user.role === 'admin') {
        const rows = await q(
          'delete from goodwork_tasks where id=$1 returning id, status, applicant_uid',
          [id]
        );
        if (!rows.length) return fail('INVALID_STATE', '记录不存在或已被删除');
        await q('delete from goodwork_attachments where task_id=$1', [id]);
        await audit(user, 'remove', id, rows[0].status, null, { byAdmin: true });
        return { ok: true, removed: rows[0] };
      }
      const rows = await q(
        `delete from goodwork_tasks where id=$1 and applicant_uid=$2 and status='draft' returning id`,
        [id, user.auth_uid]
      );
      if (!rows.length) return fail('INVALID_STATE', '只能删除自己的草稿');
      await q('delete from goodwork_attachments where task_id=$1', [id]);
      await audit(user, 'remove', id, 'draft', null, {});
      return { ok: true };
    }

    if (action === 'attach') {
      const id = text(event.taskId, 60);
      const name = text(event.name, 200);
      const mime = text(event.mime, 100);
      const fileID = text(event.fileID, 500);
      const size = Math.max(0, Math.min(Number(event.size) || 0, 10 * 1024 * 1024));
      if (!id || !fileID) return fail('VALIDATION', '附件信息不完整');
      const tasks = await q('select id, status, applicant_uid from goodwork_tasks where id = $1', [id]);
      if (!tasks.length) return fail('NOT_FOUND', '报销记录不存在');
      const task = tasks[0];
      if (user.role !== 'admin' && task.applicant_uid !== user.auth_uid) {
        return fail('FORBIDDEN', '只能为自己的报销上传附件');
      }
      // 员工修改已提交的申请时也允许补传附件
      if (!['draft', 'submitted'].includes(task.status)) {
        return fail('INVALID_STATE', '当前状态不允许上传附件');
      }
      const attId = `att-${Math.random().toString(36).slice(2, 10)}`;
      await q(
        `insert into goodwork_attachments (id, task_id, name, size, mime_type, cloud_file_id, uploader_uid, storage_path)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [attId, id, name, size, mime, fileID, user.auth_uid, fileID]
      );
      await audit(user, 'attach', id, task.status, task.status, { name });
      return { ok: true, attachment: { id: attId, name } };
    }

    if (action === 'submit' || action === 'cancel') {
      const id = text(event.taskId, 60);
      if (!id) return fail('VALIDATION', '缺少任务 ID');
      const from = action === 'submit' ? 'draft' : 'submitted';
      const to = action === 'submit' ? 'submitted' : 'cancelled';
      // 管理员可提交/撤销代报记录，成员只能操作自己的
      const rows = user.role === 'admin'
        ? await q(
          `update goodwork_tasks
           set status = $1, updated_at = now(), version = version + 1
           where id = $2 and status = $3
           returning id, status`,
          [to, id, from]
        )
        : await q(
          `update goodwork_tasks
           set status = $1, updated_at = now(), version = version + 1
           where id = $2 and applicant_uid = $3 and status = $4
           returning id, status`,
          [to, id, user.auth_uid, from]
        );
      if (!rows.length) return fail('INVALID_STATE', '当前状态不允许此操作');
      await audit(user, action, id, from, to, {});
      return { ok: true, task: rows[0] };
    }

    if (action === 'review') {
      if (user.role !== 'admin') return fail('FORBIDDEN', '只有管理员可以审批');
      const id = text(event.taskId, 60);
      const decision = text(event.decision, 20);
      if (!id || !['approve', 'reject'].includes(decision)) return fail('VALIDATION', '参数不正确');
      const to = decision === 'approve' ? 'approved' : 'rejected';
      const note = text(event.note, 500);
      const rows = await q(
        `update goodwork_tasks
         set status = $1, reviewed_by = $2, reviewed_at = now(), review_note = $3,
             updated_at = now(), version = version + 1
         where id = $4 and status = 'submitted'
         returning id, status`,
        [to, user.name, note, id]
      );
      if (!rows.length) return fail('INVALID_STATE', '该记录当前不在待审批状态');
      await audit(user, 'review', id, 'submitted', to, { note });
      return { ok: true, task: rows[0] };
    }

    if (action === 'reimburse') {
      if (user.role !== 'admin') return fail('FORBIDDEN', '只有管理员可以标记已报销');
      const id = text(event.taskId, 60);
      const rows = await q(
        `update goodwork_tasks
         set status = 'reimbursed', reimbursed_at = now(), updated_at = now(), version = version + 1
         where id = $1 and status = 'approved'
         returning id, status`,
        [id]
      );
      if (!rows.length) return fail('INVALID_STATE', '该记录当前不在待报销状态');
      await audit(user, 'reimburse', id, 'approved', 'reimbursed', {});
      return { ok: true, task: rows[0] };
    }

    if (action === 'reassign') {
      if (user.role !== 'admin') return fail('FORBIDDEN', '只有管理员可以改归属');
      const id = text(event.taskId, 60);
      const username = text(event.username, 60);
      const target = await q('select auth_uid, name from goodwork_users where username = $1 and status = $2', [username, 'active']);
      if (!target.length) return fail('NOT_FOUND', '目标账号不存在或已停用');
      const rows = await q(
        `update goodwork_tasks
         set applicant_uid = $1, applicant = $2, legacy_unclaimed = false, updated_at = now(), version = version + 1
         where id = $3
         returning id, applicant, applicant_uid`,
        [target[0].auth_uid, target[0].name, id]
      );
      if (!rows.length) return fail('NOT_FOUND', '记录不存在');
      await audit(user, 'reassign', id, null, null, { to: username });
      return { ok: true, task: rows[0] };
    }

    if (action === 'risk-save') {
      const id = text(event.taskId, 60);
      if (!id) return fail('VALIDATION', '缺少任务 ID');
      const own = user.role === 'admin'
        ? await q(
          'select id, amount, status, risk_review from goodwork_tasks where id=$1',
          [id]
        )
        : await q(
          'select id, amount, status, risk_review from goodwork_tasks where id=$1 and applicant_uid=$2',
          [id, user.auth_uid]
        );
      if (!own.length) return fail('NOT_FOUND', '报销记录不存在');
      if (!['submitted', 'approved'].includes(own[0].status)) {
        return fail('INVALID_STATE', '仅已提交的报销可以核对附件金额');
      }
      if (['confirmed', 'ignored'].includes(own[0].risk_review)) {
        return fail('INVALID_STATE', '管理员已完成金额核对，不能重复提交');
      }
      const declared = Number(own[0].amount) || 0;
      const rawItems = Array.isArray(event.items) ? event.items.slice(0, 20) : [];
      const items = rawItems.map((it) => {
        const rawAmount = Number(it && it.amount);
        const recognized = !!(it && it.status === 'recognized')
          && Number.isFinite(rawAmount) && rawAmount > 0 && rawAmount <= 100000;
        return {
          attachmentId: text(it && it.attachmentId, 60),
          name: text(it && it.name, 200),
          amount: recognized ? round2(rawAmount) : null,
          status: recognized ? 'recognized' : 'unrecognized',
          reason: text(it && it.reason, 300),
          confidence: Math.max(0, Math.min(100, Number(it && it.confidence) || 0)),
          rawText: text(it && it.rawText, 3000),
        };
      });
      const allMissingCache = items.length > 0
        && items.every((i) => i.status !== 'recognized' && /本机缺少附件缓存/.test(i.reason));
      if (allMissingCache) {
        return fail('INVALID_STATE', '本机没有附件缓存，已保留原金额核对结果');
      }
      const recognizedItems = items.filter((i) => i.status === 'recognized');
      const total = round2(recognizedItems.reduce((s, i) => s + i.amount, 0));
      const unrecognizedCount = items.filter((i) => i.status !== 'recognized').length;
      const hasTransfer = items.some((i) => /transfer/i.test(i.reason));
      const risk = computeRisk(declared, total, recognizedItems.length, unrecognizedCount, hasTransfer);

      await q('delete from goodwork_attachment_ocr where task_id=$1', [id]);
      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        await q(
          `insert into goodwork_attachment_ocr
            (id, task_id, attachment_id, attachment_name, recognized_amount, status, reason, confidence, raw_text)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [`ocr-${id.slice(-10)}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            id, it.attachmentId || null, it.name || null, it.amount, it.status,
            it.reason || null, it.confidence, it.rawText || null]
        );
      }
      await q(
        `update goodwork_tasks
         set risk_flag=$1, risk_level=$2, risk_amount=$3, risk_reason=$4,
             risk_source='auto', risk_review='pending', risk_checked_at=now(),
             updated_at=now(), version=version+1
         where id=$5`,
        [risk.flag, risk.level, risk.amount, risk.reason, id]
      );
      await audit(user, 'risk-check', id, own[0].status, own[0].status, {
        level: risk.level, amount: risk.amount, diff: risk.diff, reason: risk.reason,
      });
      return { ok: true, risk: { ...risk, items: items.length } };
    }

    if (action === 'risk-review') {
      if (user.role !== 'admin') return fail('FORBIDDEN', '只有管理员可以核对风险');
      const id = text(event.taskId, 60);
      const decision = text(event.decision, 20);
      if (!id || !['confirm', 'ignore', 'manual'].includes(decision)) {
        return fail('VALIDATION', '参数不正确');
      }
      const rows = await q('select id, amount, status, risk_level from goodwork_tasks where id=$1', [id]);
      if (!rows.length) return fail('NOT_FOUND', '报销记录不存在');
      const declared = Number(rows[0].amount) || 0;
      if (decision === 'manual') {
        const manualAmount = Number(event.manualAmount);
        if (!Number.isFinite(manualAmount) || manualAmount < 0 || manualAmount > 100000) {
          return fail('VALIDATION', '补录金额不正确');
        }
        const total = round2(manualAmount);
        const risk = computeRisk(declared, total, 1, 0, false);
        await q(
          `update goodwork_tasks
           set risk_flag=$1, risk_level=$2, risk_amount=$3, risk_reason=$4,
               risk_source='manual', risk_review='confirmed', risk_checked_at=now(),
               updated_at=now(), version=version+1
           where id=$5`,
          [risk.flag, risk.level, total,
            `管理员补录凭证金额 ¥${total.toFixed(2)}，${risk.level === 'match' ? '与申报一致' : `差额 ¥${risk.diff.toFixed(2)}`}`,
            id]
        );
        await audit(user, 'risk-review', id, rows[0].status, rows[0].status, {
          decision, manualAmount: total, level: risk.level,
        });
        return { ok: true, risk };
      }
      if (decision === 'ignore') {
        await q(
          `update goodwork_tasks
           set risk_flag=false, risk_review='ignored', updated_at=now(), version=version+1
           where id=$1`,
          [id]
        );
      } else {
        await q(
          `update goodwork_tasks
           set risk_review='confirmed', updated_at=now(), version=version+1
           where id=$1`,
          [id]
        );
      }
      await audit(user, 'risk-review', id, rows[0].status, rows[0].status, { decision });
      return { ok: true };
    }

    if (action === 'audit') {
      if (user.role !== 'admin') return fail('FORBIDDEN', '只有管理员可以查看审计');
      const rows = await q(
        `select id, actor_name, action, target_id, from_status, to_status, detail, created_at
         from goodwork_audit order by id desc limit 100`
      );
      return { ok: true, audit: rows };
    }

    return fail('UNKNOWN_ACTION', '未知操作');
  } catch (e) {
    console.error('api error', e && e.message);
    return fail('SERVER_ERROR', '服务暂时不可用，请稍后重试');
  }
};
