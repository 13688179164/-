/**
 * 安卓 App 内文件保存适配
 * 网页里导出 Excel / 下载附件用的是 <a download> + blob:，在 WebView 里不会真正保存。
 * 这里拦截这类点击，写入 App 缓存目录后调用系统“分享/保存到文件”。
 */
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

if (Capacitor.isNativePlatform()) {
  document.addEventListener('click', onClick, true);
}

async function onClick(event) {
  const anchor = event.target && event.target.closest ? event.target.closest('a[download]') : null;
  if (!anchor) return;
  const href = anchor.getAttribute('href') || '';
  if (!href.startsWith('blob:')) return;

  event.preventDefault();
  event.stopPropagation();

  const name = sanitize(anchor.getAttribute('download') || 'GOODWORK-导出文件');
  try {
    const response = await fetch(href);
    const blob = await response.blob();
    const base64 = await toBase64(blob);
    const saved = await Filesystem.writeFile({
      path: `exports/${name}`,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: name,
      url: saved.uri,
      dialogTitle: '保存或分享文件',
    });
  } catch (err) {
    console.error('[native] 保存文件失败', err);
    alert('文件已生成，但保存失败：' + (err && err.message ? err.message : err));
  }
}

function sanitize(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || 'GOODWORK-导出文件';
}

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
