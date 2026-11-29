// Kahin — sonuçları yoruma, karara ve öz-eleştiriye dönüştürür. Tüm cümleler gerçek verilerden üretilir.

const pct = (p, d = 0) => '%' + (p * 100).toFixed(d).replace('.', ',');

// Takımın sezon içi (lig) istatistikleri — gerçek sonuçlardan hesaplanır
export function teamSeasonStats(results, teamId, sinceIso) {
  const ms = results.filter((m) => (m.homeId === teamId || m.awayId === teamId) && (!sinceIso || m.date >= sinceIso))
    .sort((a, b) => b.date.localeCompare(a.date));
  const s = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, cs: 0, btts: 0, o25: 0, fts: 0,
    home: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }, away: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }, list: ms };
  for (const m of ms) {
    const home = m.homeId === teamId;
    const gf = home ? m.hg : m.ag, ga = home ? m.ag : m.hg;
    const side = home ? s.home : s.away;
    s.p++; side.p++;
    s.gf += gf; s.ga += ga; side.gf += gf; side.ga += ga;
    if (gf > ga) { s.w++; side.w++; } else if (gf === ga) { s.d++; side.d++; } else { s.l++; side.l++; }
    if (ga === 0) s.cs++;
    if (gf === 0) s.fts++;
    if (gf > 0 && ga > 0) s.btts++;
    if (gf + ga > 2.5) s.o25++;
  }
  return s;
}

export function confidenceScore({ pred, sim, lineupKnown }) {
  const dataQ = Math.min(1, Math.min(pred.dataH, pred.dataA) / 10);
  let agree = 0.55;
  if (pred.implied) {
    const m = pred.modelProbs, k = pred.implied;
    const tvd = (Math.abs(m.home - k.home) + Math.abs(m.draw - k.draw) + Math.abs(m.away - k.away)) / 2;
    agree = Math.max(0, 1 - tvd * 3.2);
  }
  const pmax = Math.max(sim.home.p, sim.draw.p, sim.away.p);
  const clarity = Math.min(1, Math.max(0, (pmax - 0.36) / 0.4));
  let s = 100 * (0.32 * dataQ + 0.33 * agree + 0.35 * clarity);
  if (lineupKnown) s += 4;
  s = Math.round(Math.min(97, Math.max(5, s)));
  return { score: s, label: s >= 70 ? 'Yüksek' : s >= 50 ? 'Orta' : 'Düşük', parts: { dataQ, agree, clarity } };
}

export function verdict({ sim, pred, home, away, odds }) {
  const H = home.short || home.name, A = away.short || away.name;
  const one = [
    { key: '1', label: `MS 1 · ${H} kazanır`, short: 'MS 1', p: sim.home.p },
    { key: 'X', label: 'MS X · Beraberlik', short: 'MS X', p: sim.draw.p },
    { key: '2', label: `MS 2 · ${A} kazanır`, short: 'MS 2', p: sim.away.p },
  ].sort((a, b) => b.p - a.p);
  const dc = [
    { key: '1X', label: `Çifte Şans 1X · ${H} kaybetmez`, short: 'ÇŞ 1X', p: sim.dc1X.p },
    { key: 'X2', label: `Çifte Şans X2 · ${A} kaybetmez`, short: 'ÇŞ X2', p: sim.dcX2.p },
    { key: '12', label: 'Çifte Şans 12 · Kazanan var', short: 'ÇŞ 12', p: sim.dc12.p },
  ].sort((a, b) => b.p - a.p);
  // Ana tahmin: favori %50'yi geçiyorsa düz sonuç; geçmiyorsa favoriyi ve beraberliği kapsayan çifte şans
  let main;
  if (one[0].p >= 0.5) main = one[0];
  else {
    const fav = one[0].key === 'X' ? (sim.home.p >= sim.away.p ? '1X' : 'X2') : one[0].key === '1' ? '1X' : 'X2';
    const d = dc.find((x) => x.key === fav);
    main = d.p >= 0.62 ? d : one[0];
  }
  const risky = one[0].p < 0.45;

  const goalsCands = [
    { label: '2,5 Üst', p: sim.over[2.5].p }, { label: '2,5 Alt', p: sim.under[2.5].p },
    { label: 'KG Var', p: sim.bttsYes.p }, { label: 'KG Yok', p: sim.bttsNo.p },
  ].sort((a, b) => b.p - a.p);
  const safest = [
    ...dc, { label: '1,5 Üst', short: '1,5 Üst', p: sim.over[1.5].p }, { label: '3,5 Alt', short: '3,5 Alt', p: sim.under[3.5].p },
  ].sort((a, b) => b.p - a.p)[0];

  const values = [];
  if (odds) {
    const add = (label, p, o) => { if (!o || p < 0.2) return; const edge = p * o - 1; if (edge > 0.04) values.push({ label, p, odds: o, edge }); };
    // Değer hesabı yalnızca modelin kendi olasılığıyla yapılır (piyasa katkısı çıkarılmış) — aksi halde döngüsel olur
    add(`MS 1 (${H})`, pred.modelProbs.home, odds.home);
    add('MS X', pred.modelProbs.draw, odds.draw);
    add(`MS 2 (${A})`, pred.modelProbs.away, odds.away);
    values.sort((a, b) => b.edge - a.edge);
  }
  return { main, risky, one, dc, goals: goalsCands[0], score: sim.scores[0], safest, values };
}

export function narrative({ pred, sim, home, away, statsH, statsA, h2h, lastFive, absH, absA, lineupInfo, league }) {
  const H = home.short || home.name, A = away.short || away.name;
  const out = [];
  const rH = pred.ratings.home, rA = pred.ratings.away;
  const rel = (x) => { const d = (x - 1) * 100; return (d >= 0 ? '%' + d.toFixed(0) + ' üzerinde' : '%' + Math.abs(d).toFixed(0) + ' altında'); };
  out.push({ icon: '⚔️', title: 'Güç dengesi', text: `${H} hücumu lig ortalamasının ${rel(rH.att)}, savunması ortalamadan ${rH.def <= 1 ? '%' + ((1 - rH.def) * 100).toFixed(0) + ' daha az' : '%' + ((rH.def - 1) * 100).toFixed(0) + ' daha fazla'} gol yiyor. ${A} hücumu ${rel(rA.att)}, savunması ${rA.def <= 1 ? '%' + ((1 - rA.def) * 100).toFixed(0) + ' daha az' : '%' + ((rA.def - 1) * 100).toFixed(0) + ' daha fazla'} gol yiyor.` });
  out.push({ icon: '🎯', title: 'Beklenen gol', text: `Simülasyonlara göre ortalama skor ${sim.xh.toFixed(2).replace('.', ',')} – ${sim.xa.toFixed(2).replace('.', ',')}. Ligde ev sahibi takımlar maç başına ${pred.ratings.muH.toFixed(2).replace('.', ',')}, deplasman takımları ${pred.ratings.muA.toFixed(2).replace('.', ',')} gol atıyor (ağırlıklı ortalama).` });
  if (statsH && statsH.home.p) out.push({ icon: '🏟️', title: `${H} iç sahada`, text: `${statsH.home.p} maç: ${statsH.home.w}G ${statsH.home.d}B ${statsH.home.l}M, attığı ${statsH.home.gf}, yediği ${statsH.home.ga}.` });
  if (statsA && statsA.away.p) out.push({ icon: '✈️', title: `${A} deplasmanda`, text: `${statsA.away.p} maç: ${statsA.away.w}G ${statsA.away.d}B ${statsA.away.l}M, attığı ${statsA.away.gf}, yediği ${statsA.away.ga}.` });
  const formTxt = (t, arr) => {
    if (!arr || !arr.length) return null;
    const pts = arr.reduce((s, m) => s + (m.result === 'W' ? 3 : m.result === 'D' ? 1 : 0), 0);
    const gf = arr.reduce((s, m) => s + (m.gf || 0), 0), ga = arr.reduce((s, m) => s + (m.ga || 0), 0);
    return `${t}: son ${arr.length} maçta ${pts} puan (${arr.map((m) => (m.result === 'W' ? 'G' : m.result === 'D' ? 'B' : 'M')).join('')}), ${gf}-${ga} gol.`;
  };
  const f1 = formTxt(H, lastFive && lastFive[home.id]), f2 = formTxt(A, lastFive && lastFive[away.id]);
  if (f1 || f2) out.push({ icon: '📈', title: 'Form (tüm kulvarlar)', text: [f1, f2].filter(Boolean).join(' ') });
  if (h2h && h2h.length) {
    let w = 0, d = 0, l = 0, g = 0;
    h2h.slice(0, 10).forEach((m) => {
      const hg = m.homeId === home.id ? m.hg : m.ag, ag = m.homeId === home.id ? m.ag : m.hg;
      g += m.hg + m.ag; if (hg > ag) w++; else if (hg === ag) d++; else l++;
    });
    const n = Math.min(10, h2h.length);
    out.push({ icon: '🤝', title: 'Aralarındaki maçlar', text: `Son ${n} karşılaşmada ${H} ${w} galibiyet, ${d} beraberlik, ${l} mağlubiyet aldı; maç başına ${(g / n).toFixed(1).replace('.', ',')} gol. Model bu geçmişe küçük ve sınırlı bir ağırlık verdi (${pred.h2h.n ? 'gol beklentisi etkisi ' + pctSigned(pred.h2h.fh) + ' / ' + pctSigned(pred.h2h.fa) : 'etki yok'}).` });
  }
  if (pred.implied) {
    const k = pred.implied, m = pred.modelProbs;
    out.push({ icon: '💹', title: 'Piyasa karşılaştırması', text: `Bahis piyasası (${pred.implied ? 'marj ' + pct(k.margin, 1) + ' temizlendi' : ''}) ${H} için ${pct(k.home)}, beraberlik ${pct(k.draw)}, ${A} için ${pct(k.away)} veriyor. Kendi modelimiz: ${pct(m.home)} / ${pct(m.draw)} / ${pct(m.away)}. Nihai tahminde piyasaya %${Math.round(pred.marketWeightUsed * 100)} ağırlık verildi.` });
  }
  const absTxt = (t, a) => a && a.list.length ? `${t}: ${a.list.map((p) => p.name).join(', ')} (hücum ×${a.attack.toFixed(2).replace('.', ',')}, savunma ×${a.defense.toFixed(2).replace('.', ',')})` : null;
  const ab = [absTxt(H, absH), absTxt(A, absA)].filter(Boolean);
  if (ab.length) out.push({ icon: '🚑', title: 'Eksik oyuncu etkisi', text: ab.join(' · ') });
  return out;
}

const pctSigned = (f) => { const d = (f - 1) * 100; return (d >= 0 ? '+' : '−') + '%' + Math.abs(d).toFixed(1).replace('.', ','); };

// Kendini sorgulama: modelin bu maçtaki zayıf noktaları
export function selfCritique({ pred, sim, lineupInfo, league, conf }) {
  const c = [];
  const dmin = Math.min(pred.dataH, pred.dataA);
  if (dmin < 6) c.push(`Veri hacmi düşük (ağırlıklı ${dmin.toFixed(1).replace('.', ',')} maç). Takım güçleri lig ortalamasına doğru çekildi; tahmin daha belirsiz.`);
  if (!lineupInfo || !lineupInfo.official) c.push('Resmi ilk 11 henüz açıklanmadı. Kadro, son lig maçındaki ilk 11’den tahmin edildi; rotasyon veya sürpriz eksikler sonucu değiştirebilir.');
  c.push('Bu veri kaynağı sakatlık ve ceza listesini her lig için vermiyor. Eksik olduğunu bildiğin oyuncuyu Kadro sekmesinde işaretlersen model yeniden hesaplar.');
  if (pred.implied) {
    const m = pred.modelProbs, k = pred.implied;
    const diff = Math.max(Math.abs(m.home - k.home), Math.abs(m.draw - k.draw), Math.abs(m.away - k.away));
    if (diff > 0.1) c.push(`Model ile piyasa arasında ${(diff * 100).toFixed(0)} puanlık fark var. Piyasa genelde sakatlık, rotasyon ve motivasyon bilgisini modelden hızlı fiyatlar; bu farkı “değer” değil “uyarı” olarak da okumak gerekir.`);
  } else c.push('Bu maç için piyasa oranı bulunamadı; tahmin yalnızca istatistik modele dayanıyor.');
  if (league && league.cup) c.push('Kupa/Avrupa maçı: takımlar farklı liglerden geldiği için lig içi güç karşılaştırması sınırlı; piyasa ağırlığı artırıldı.');
  const pmax = Math.max(sim.home.p, sim.draw.p, sim.away.p);
  c.push(`En olası sonucun olasılığı ${pct(pmax)}. Bu, aynı maç 10 kez oynansa yaklaşık ${Math.round((1 - pmax) * 10)} kez farklı bitmesi demek — futbolda kesinlik yoktur.`);
  const ci = sim.home.ci;
  c.push(`Simülasyon hatası küçük: ${sim.n.toLocaleString('tr-TR')} denemede ev sahibi galibiyeti için %95 aralık ${pct(ci[0], 1)} – ${pct(ci[1], 1)}. Asıl belirsizlik simülasyondan değil, model varsayımlarından gelir.`);
  return c;
}
