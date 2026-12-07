/**
 * GOODWORK 附件金额识别
 * 全部在手机本地用 Tesseract.js 完成，不上传图片到云端 OCR。
 * 规则与离线验收脚本一致：灰度/深色反色/2x/PSM 6 + 11 双通道。
 */

const VENDOR = new URL('../../vendor/tesseract/', import.meta.url);

const BAD_WORDS = ['余额', '优惠', '红包', '积分', '订单号', '交易号', '单号', '时间', '尾号', '手机号', '卡号', '数量', '共', '节省', '能量', '返', '券', '活动', '领取', '推荐'];
const META_WORDS = ['支付方式', '付款方式', '银行卡', '信用卡', '储蓄卡', '收款机构', '交易单号', '商户单号', '订单号', '支付时间', '当前状态', '尾号', '卡号', '手机号', '单号', '时间'];
const GOOD_WORDS = ['合计', '总计', '实付', '实收', '应收', '小写', '支付', '付款', '转账', '金额', '¥', '￥', '元'];
const NUM_RE = /-?\d[\d,]*(?:\.\d{1,2})?/g;

export function isImageAttachment(att) {
  return /^image\//i.test(att?.type || '') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(att?.name || '');
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function vendorUrl(name) {
  return new URL(name, VENDOR).href;
}

/* ------------------------------------------------------------------ */
/* 纯规则部分                                                          */
/* ------------------------------------------------------------------ */

export function parseTsv(raw) {
  const lines = String(raw || '').split(/\r?\n/).filter((l) => l.length);
  if (!lines.length) return [];
  const first = lines[0].split('\t');
  const idx = first[0] === 'level'
    ? Object.fromEntries(first.map((h, i) => [h, i]))
    : { level: 0, page_num: 1, block_num: 2, par_num: 3, line_num: 4, word_num: 5, left: 6, top: 7, width: 8, height: 9, conf: 10, text: 11 };
  if (first[0] === 'level') lines.shift();
  const grouped = new Map();
  for (const line of lines) {
    const cols = line.split('\t');
    const word = (cols[idx.text] || '').trim();
    const conf = parseFloat(cols[idx.conf]);
    if (!word || !(conf >= 0)) continue;
    const key = `${cols[idx.block_num]}/${cols[idx.par_num]}/${cols[idx.line_num]}`;
    const item = grouped.get(key) || { words: [], top: 1e9, h: 0 };
    item.words.push(word);
    item.top = Math.min(item.top, Number(cols[idx.top]) || 0);
    item.h = Math.max(item.h, Number(cols[idx.height]) || 0);
    grouped.set(key, item);
  }
  return [...grouped.values()]
    .map((v) => ({ top: v.top, text: v.words.join(' '), h: v.h }))
    .sort((a, b) => a.top - b.top);
}

function amountsIn(text) {
  const norm = text.replace(/\s/g, '');
  const currency = /[¥￥元]/.test(text);
  const good = GOOD_WORDS.some((w) => norm.includes(w));
  const out = [];
  for (const m of text.matchAll(NUM_RE)) {
    const raw = m[0];
    const val = Math.abs(parseFloat(raw.replace(/,/g, '')));
    if (!Number.isFinite(val) || val < 0.01 || val > 100000) continue;
    const digits = raw.replace(/\D/g, '').length;
    if (digits > 8) continue; // 订单号/交易号/手机号/长编号
    const start = m.index;
    const end = start + raw.length;
    const before = text.slice(Math.max(0, start - 12), start);
    const after = text.slice(end, end + 6);
    // 括号内的纯整数：银行卡尾号、编号，例如 “信用卡(7999)”
    if (!raw.includes('.') && /[（(]\s*$/.test(before) && /^\s*[)）]/.test(after)) continue;
    // 日期/时间字段中的数字
    if (/^\s*(年|月|日|时|分|秒|:|：)/.test(after)) continue;
    if (/(年|月|日|时|分|秒)\s*$/.test(before)) continue;
    // 卡号/尾号/单号等元信息后面的数字
    if (!raw.includes('.') && /(尾号|卡号|手机号|单号|编号|信用卡|储蓄卡|银行卡)[^\d]{0,4}$/.test(before)) continue;
    if (!raw.includes('.')) {
      if (!(currency || good)) continue;
      if (val >= 1990 && val <= 2100) continue;
      if (raw.length > 6) continue;
    }
    out.push(val);
  }
  return out;
}

function scoreLine(line, maxH) {
  const vals = amountsIn(line.text);
  if (!vals.length) return null;
  const norm = line.text.replace(/\s/g, '');
  let score = Math.min(3, (line.h / Math.max(1, maxH)) * 3);
  if (/[¥￥]/.test(line.text)) score += 3;
  if (GOOD_WORDS.some((w) => norm.includes(w))) score += 2;
  if (BAD_WORDS.some((w) => norm.includes(w))) score -= 6;
  if (META_WORDS.some((w) => norm.includes(w))) score -= 8;
  if (/[（(]\s*\d{3,4}\s*[)）]/.test(line.text)) score -= 6;
  const standalone = norm.replace(/[¥￥,]/g, '').match(/^[-−–—]?\d{1,6}(?:\.\d{1,2})?$/);
  if (standalone) {
    score += 5;
    if (/\.\d{2}$/.test(standalone[0])) score += 2;
  }
  return { val: Math.max(...vals), score, standalone: !!standalone, height: line.h };
}

export function extractAmount(lines, allLines) {
  const textAll = allLines.map((l) => l.text).join(' ').replace(/\s/g, '');
  const maxH = Math.max(...lines.map((l) => l.h), 1);
  const scored = lines.map((l) => scoreLine(l, maxH)).filter(Boolean).sort((a, b) => b.score - a.score);
  const hero = scored[0] || null;
  // 独立成行的大号金额（支付详情页常见），优先于带标签的普通行
  const standalone = scored
    .filter((s) => s.standalone)
    .sort((a, b) => b.height - a.height || b.score - a.score)[0] || null;

  // 电商订单：实付款优先；先用后付且实付款为 0 时取应付总额
  if (['先用后付', '下单成功', '实付款', '实付价', '商品总价'].some((k) => textAll.includes(k))) {
    for (const line of allLines) {
      const norm = line.text.replace(/\s/g, '');
      if (norm.includes('实付款')) {
        const m = norm.match(/实付款[^\d\-]{0,8}(-?\d[\d,]*(?:\.\d{1,2})?)/);
        if (m) {
          const v = Math.abs(parseFloat(m[1].replace(/,/g, '')));
          if (v > 0) return { amount: v, reason: 'ecommerce:实付款', quality: 80 };
        }
      }
    }
    for (const key of ['确认收货后再付款', '实付价', '待付款']) {
      for (const line of allLines) {
        if (line.text.replace(/\s/g, '').includes(key)) {
          const vals = amountsIn(line.text).filter((v) => v > 0);
          if (vals.length) return { amount: vals[0], reason: `ecommerce:${key}`, quality: 70 };
        }
      }
    }
    return { amount: null, reason: 'ecommerce:unrecognized', quality: 0 };
  }

  // 支付成功 / 转账：优先独立金额行，其次才用带标签的高分行
  if (textAll.includes('支付成功') || textAll.includes('转账')) {
    if (standalone) {
      return {
        amount: standalone.val,
        reason: textAll.includes('支付成功') ? 'pay-success:standalone' : 'transfer:standalone',
        quality: 100 + Math.min(10, (standalone.height / Math.max(1, maxH)) * 10),
      };
    }
    if (hero && hero.score >= 2) {
      return {
        amount: hero.val,
        reason: textAll.includes('支付成功') ? 'pay-success:hero' : 'transfer:hero',
        quality: 40 + hero.score,
      };
    }
    return { amount: null, reason: 'pay:unrecognized', quality: 0 };
  }

  // 打车/订单列表
  if (['已完成', '订单', '行程'].some((k) => textAll.includes(k))) {
    for (const line of allLines) {
      if (line.text.replace(/\s/g, '').includes('合计')) {
        const vals = amountsIn(line.text);
        if (vals.length) return { amount: vals[0], reason: 'list:total-line', quality: 75 };
      }
    }
    const doneTops = allLines.filter((l) => l.text.replace(/\s/g, '').includes('已完成')).map((l) => l.top);
    const picked = [];
    for (const top of doneTops) {
      for (const line of allLines) {
        if (Math.abs(line.top - top) < maxH * 2.6) {
          for (const v of amountsIn(line.text)) if (!picked.includes(v)) picked.push(v);
        }
      }
    }
    if (picked.length) return { amount: picked.reduce((a, b) => a + b, 0), reason: 'list:sum-completed', quality: 60 };
  }

  // 账单/收据
  for (const key of ['合计', '总计', '实收', '应收', '小写']) {
    for (const line of allLines) {
      if (line.text.replace(/\s/g, '').includes(key)) {
        const vals = amountsIn(line.text);
        if (vals.length) return { amount: vals[0], reason: `receipt:${key}`, quality: 80 };
      }
    }
  }

  const known = ['支付', '账单', '订单', '收据', '合计', '实付', '转账', '商品', '已完成', '元'].some((k) => textAll.includes(k));
  if (hero && known && hero.score >= 2) return { amount: hero.val, reason: 'fallback:hero', quality: 40 + hero.score };
  // 生产规则：没有金额语义线索时不回填，按“未识别”交人工补录
  return { amount: null, reason: 'unrecognized', quality: 0 };
}

export function assessRisk({ declared, recognizedTotal, recognizedCount, unrecognizedCount, hasTransfer }) {
  const total = round2(recognizedTotal);
  const diff = round2(Math.abs((Number(declared) || 0) - total));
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
  return {
    level,
    amount: recognizedCount > 0 ? total : null,
    diff,
    reason,
    flagged: level !== 'match',
    recognizedCount,
    unrecognizedCount,
  };
}

/* ------------------------------------------------------------------ */
/* 浏览器：加载引擎、预处理、识别                                      */
/* ------------------------------------------------------------------ */

let scriptPromise = null;
let workerPromise = null;
let activeLogger = null;
let queue = Promise.resolve();

function loadScript() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = vendorUrl('tesseract.min.js');
      script.async = true;
      script.onload = () => (window.Tesseract
        ? resolve(window.Tesseract)
        : reject(new Error('OCR 引擎加载失败')));
      script.onerror = () => reject(new Error('OCR 引擎加载失败'));
      document.head.appendChild(script);
    }).catch((err) => {
      scriptPromise = null;
      throw err;
    });
  }
  return scriptPromise;
}

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const Tesseract = await loadScript();
      return Tesseract.createWorker('chi_sim+eng', 1, {
        workerPath: vendorUrl('worker.min.js'),
        corePath: new URL('core', VENDOR).href,
        langPath: new URL('lang', VENDOR).href,
        gzip: false,
        workerBlobURL: false,
        logger: (m) => { if (activeLogger) activeLogger(m); },
      });
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

function enqueue(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
    img.src = url;
  });
}

// 灰度 → 深色反色 → 2x（上限 3200px）→ 锐化
async function preprocess(blob) {
  const img = await loadImage(blob);
  const w0 = img.naturalWidth || img.width;
  const h0 = img.naturalHeight || img.height;
  if (!w0 || !h0) throw new Error('图片尺寸无效');
  const top = Math.round(h0 * 0.04);
  const ch = Math.max(1, h0 - top - Math.round(h0 * 0.03));
  const cw = w0;
  let scale = Math.min(2, 3200 / Math.max(cw, ch));
  scale = Math.max(0.5, Math.min(2, scale));
  const W = Math.max(1, Math.round(cw * scale));
  const H = Math.max(1, Math.round(ch * scale));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, top, cw, ch, 0, 0, W, H);
  const imageData = ctx.getImageData(0, 0, W, H);
  const px = imageData.data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) {
    const g = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0;
    px[i] = px[i + 1] = px[i + 2] = g;
    sum += g;
  }
  if (sum / (W * H) < 120) {
    for (let i = 0; i < px.length; i += 4) {
      const v = 255 - px[i];
      px[i] = px[i + 1] = px[i + 2] = v;
    }
  }
  const gray = new Uint8ClampedArray(W * H);
  for (let i = 0, j = 0; i < px.length; i += 4, j += 1) gray[j] = px[i];
  const sharp = new Uint8ClampedArray(gray);
  for (let y = 1; y < H - 1; y += 1) {
    for (let x = 1; x < W - 1; x += 1) {
      const i = y * W + x;
      const v = 5 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - W] - gray[i + W];
      sharp[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  for (let i = 0, j = 0; i < px.length; i += 4, j += 1) {
    px[i] = px[i + 1] = px[i + 2] = sharp[j];
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

async function runPass(worker, canvas, psm) {
  await worker.setParameters({ tessedit_pageseg_mode: String(psm) });
  const { data } = await worker.recognize(canvas);
  return {
    lines: parseTsv(data.tsv || ''),
    text: data.text || '',
    confidence: Number(data.confidence) || 0,
  };
}

async function recognizeBlob(blob, onProgress) {
  return enqueue(async () => {
    const worker = await getWorker();
    const canvas = await preprocess(blob);
    try {
      activeLogger = (m) => {
        if (onProgress && m && /recognizing/.test(m.status || '')) {
          onProgress({ stage: 'progress', progress: m.progress || 0, status: m.status });
        }
      };
      const p6 = await runPass(worker, canvas, 6);
      const p11 = await runPass(worker, canvas, 11);
      const all = [...p6.lines, ...p11.lines].sort((a, b) => a.top - b.top);
      const sparse = p6.lines.filter((l) => /\d/.test(l.text)).length < 8;
      const primary = sparse ? p11 : p6;
      const secondary = sparse ? p6 : p11;
      const first = extractAmount(primary.lines, all);
      const alt = extractAmount(secondary.lines, all);
      let picked = first;
      const firstQ = first.quality || 0;
      const altQ = alt.quality || 0;
      // 两次分页结果都有金额时，选质量更高的一次：
      // 独立大号金额 > 带“合计/实付”标签 > 普通 fallback，避免把卡号尾号当成金额。
      if (alt.amount != null && (picked.amount == null || altQ > firstQ)) {
        picked = alt;
      }
      return {
        amount: picked.amount,
        reason: picked.reason + (picked === alt && picked !== first ? '(alt)' : ''),
        confidence: Math.max(p6.confidence, p11.confidence),
        rawText: `${p6.text}\n---PSM11---\n${p11.text}`.slice(0, 3000),
      };
    } finally {
      activeLogger = null;
      canvas.width = 0;
      canvas.height = 0;
    }
  });
}

/**
 * 识别一笔报销里的全部图片附件并给出风险结论。
 * @param {object} task 本地任务（含 amount / attachments）
 * @param {(id:string)=>Promise<Blob|null>} getBlob 读取本机附件缓存
 * @param {(p:object)=>void} onProgress 进度回调
 */
export async function checkTaskAttachments({ task, getBlob, onProgress }) {
  const images = (task?.attachments || []).filter(isImageAttachment);
  if (!images.length) return { skipped: true };
  const items = [];
  for (let i = 0; i < images.length; i += 1) {
    const meta = images[i];
    if (onProgress) onProgress({ stage: 'attachment', index: i, total: images.length, name: meta.name });
    try {
      const blob = await getBlob(meta.id);
      if (!blob) throw new Error('本机缺少附件缓存');
      const out = await recognizeBlob(blob, onProgress);
      items.push({
        attachmentId: meta.id,
        name: meta.name,
        status: out.amount != null ? 'recognized' : 'unrecognized',
        amount: out.amount,
        reason: out.reason,
        confidence: out.confidence,
        rawText: out.rawText,
      });
    } catch (err) {
      items.push({
        attachmentId: meta.id,
        name: meta.name,
        status: 'unrecognized',
        amount: null,
        reason: `识别失败：${err?.message || '未知错误'}`,
        confidence: 0,
        rawText: '',
      });
    }
  }
  const recognized = items.filter((i) => i.status === 'recognized');
  const total = round2(recognized.reduce((s, i) => s + i.amount, 0));
  const hasTransfer = items.some((i) => /transfer/i.test(i.reason || ''));
  const risk = assessRisk({
    declared: Number(task.amount) || 0,
    recognizedTotal: total,
    recognizedCount: recognized.length,
    unrecognizedCount: items.length - recognized.length,
    hasTransfer,
  });
  return { skipped: false, items, ...risk };
}
