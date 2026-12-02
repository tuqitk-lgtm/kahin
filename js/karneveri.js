// Kahin — sunucu tarafı tahmin kaydını (kahin-proxy, `karne` dalı) okur.
// Kayıtları GitHub Actions'taki Kahin servisi maç başlamadan ÖNCE yazar; maç başlayınca dondurulur.
import { cached } from './api.js';

const API = 'https://api.github.com/repos/tuqitk-lgtm/kahin-proxy/contents/karne.json?ref=karne';
const RAW = 'https://raw.githubusercontent.com/tuqitk-lgtm/kahin-proxy/karne/karne.json';

export async function getKarne({ force = false } = {}) {
  return cached('karne:v1', 5 * 60e3, async () => {
    let r;
    try { r = await fetch(API, { headers: { Accept: 'application/vnd.github.raw+json' }, cache: 'no-cache' }); } catch { r = null; }
    if (!r || !r.ok) r = await fetch(RAW + '?t=' + Date.now(), { cache: 'no-cache' });
    if (!r.ok) throw new Error('Karne alınamadı (' + r.status + ')');
    return r.json();
  }, { force });
}

// Bir maçın maç öncesi kaydı (yoksa null)
export async function kayitBul(id) {
  try { const k = await getKarne(); return (k.kayitlar || []).find((x) => x.id === String(id)) || null; } catch { return null; }
}
