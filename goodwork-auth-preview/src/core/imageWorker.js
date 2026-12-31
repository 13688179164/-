/**
 * GOODWORK 图片压缩 Worker
 * 在后台线程完成解码、缩放与 JPEG 编码，避免大图压缩阻塞主线程。
 */
self.onmessage = async (event) => {
  const { id, blob, max, quality } = event.data || {};
  try {
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') {
      throw new Error('当前环境不支持后台压缩');
    }
    const bitmap = await createImageBitmap(blob);
    const limit = Number(max) || 1600;
    const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);
    if (bitmap.close) bitmap.close();
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: Number(quality) || 0.82 });
    self.postMessage({ id, ok: true, blob: out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
