// Kahin — lig yapılandırması, takım adları ve ülke bazlı doğrulama kaynakları.

export const APP_VERSION = '1.8.0';
// Kişisel bildirimler: her telefon kendi ntfy konusunu üretir; favori takım/maç tercihleri bu kayıt konusuna gönderilir,
// GitHub Actions'taki Kahin servisi buradan okur ve bildirimleri kişinin kendi konusuna yollar.
export const NTFY_KAYIT = 'kahin-kayit-a5ti3olj05';

// Her ülke için: veri sağlayıcı (ESPN, Stats Perform beslemeli) + o ülkenin resmi/en güvenilir doğrulama kaynakları.
const SRC = {
  TR: [
    { name: 'TFF (Türkiye Futbol Federasyonu) — resmi', url: 'https://www.tff.org' },
    { name: 'Süper Lig resmi maç merkezi (TFF)', url: 'https://www.tff.org/default.aspx?pageID=198' },
    { name: 'Mackolik — canlı skor ve kadro', url: 'https://www.mackolik.com' },
  ],
  EN: [
    { name: 'Premier League — resmi', url: 'https://www.premierleague.com' },
    { name: 'EFL — resmi', url: 'https://www.efl.com' },
    { name: 'BBC Sport Football', url: 'https://www.bbc.com/sport/football' },
  ],
  ES: [
    { name: 'LALIGA — resmi', url: 'https://www.laliga.com' },
    { name: 'RFEF — federasyon', url: 'https://rfef.es' },
  ],
  IT: [
    { name: 'Lega Serie A — resmi', url: 'https://www.legaseriea.it' },
    { name: 'FIGC — federasyon', url: 'https://www.figc.it' },
  ],
  DE: [
    { name: 'Bundesliga — resmi (DFL)', url: 'https://www.bundesliga.com' },
    { name: 'kicker', url: 'https://www.kicker.de' },
  ],
  FR: [
    { name: 'Ligue 1 — resmi (LFP)', url: 'https://www.ligue1.com' },
    { name: "L'Équipe", url: 'https://www.lequipe.fr' },
  ],
  NL: [{ name: 'Eredivisie — resmi', url: 'https://eredivisie.nl' }, { name: 'KNVB', url: 'https://www.knvb.nl' }],
  PT: [{ name: 'Liga Portugal — resmi', url: 'https://www.ligaportugal.pt' }, { name: 'FPF', url: 'https://www.fpf.pt' }],
  BE: [{ name: 'Pro League — resmi', url: 'https://www.proleague.be' }],
  SC: [{ name: 'SPFL — resmi', url: 'https://spfl.co.uk' }],
  EU: [{ name: 'UEFA — resmi', url: 'https://www.uefa.com' }],
  BR: [{ name: 'CBF — resmi', url: 'https://www.cbf.com.br' }],
  AR: [{ name: 'Liga Profesional — resmi', url: 'https://www.ligaprofesional.ar' }],
  US: [{ name: 'MLS — resmi', url: 'https://www.mlssoccer.com' }],
  MX: [{ name: 'Liga MX — resmi', url: 'https://ligamx.net' }],
  SA: [{ name: 'Saudi Pro League — resmi', url: 'https://spl.com.sa' }],
  AT: [{ name: 'Österreichische Bundesliga — resmi', url: 'https://www.bundesliga.at' }],
  CH: [{ name: 'Swiss Football League — resmi', url: 'https://www.sfl.ch' }],
  GR: [{ name: 'Super League Greece — resmi', url: 'https://www.slgr.gr' }],
  DK: [{ name: 'Superliga — resmi', url: 'https://superliga.dk' }],
  SE: [{ name: 'Allsvenskan — resmi', url: 'https://allsvenskan.se' }],
  NO: [{ name: 'Eliteserien — resmi', url: 'https://www.eliteserien.no' }],
  RU: [{ name: 'RPL — resmi', url: 'https://premierliga.ru' }],
  JP: [{ name: 'J.League — resmi', url: 'https://www.jleague.co' }],
  AU: [{ name: 'A-League — resmi', url: 'https://keepup.com.au' }],
  CN: [{ name: 'CSL — resmi', url: 'https://www.csl-china.com' }],
  SAM: [{ name: 'CONMEBOL — resmi', url: 'https://www.conmebol.com' }],
};

export const LEAGUES = [
  { slug: 'tur.1', name: 'Süper Lig', country: 'Türkiye', flag: '🇹🇷', cc: 'TR', tier: 1 },
  { slug: 'tur.2', name: '1. Lig', country: 'Türkiye', flag: '🇹🇷', cc: 'TR', tier: 2 },
  { slug: 'uefa.champions', name: 'Şampiyonlar Ligi', country: 'Avrupa', flag: '🇪🇺', cc: 'EU', cup: true },
  { slug: 'uefa.europa', name: 'Avrupa Ligi', country: 'Avrupa', flag: '🇪🇺', cc: 'EU', cup: true },
  { slug: 'uefa.europa.conf', name: 'Konferans Ligi', country: 'Avrupa', flag: '🇪🇺', cc: 'EU', cup: true },
  { slug: 'eng.1', name: 'Premier League', country: 'İngiltere', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', cc: 'EN' },
  { slug: 'eng.2', name: 'Championship', country: 'İngiltere', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', cc: 'EN' },
  { slug: 'esp.1', name: 'LALIGA', country: 'İspanya', flag: '🇪🇸', cc: 'ES' },
  { slug: 'ita.1', name: 'Serie A', country: 'İtalya', flag: '🇮🇹', cc: 'IT' },
  { slug: 'ger.1', name: 'Bundesliga', country: 'Almanya', flag: '🇩🇪', cc: 'DE' },
  { slug: 'fra.1', name: 'Ligue 1', country: 'Fransa', flag: '🇫🇷', cc: 'FR' },
  { slug: 'ned.1', name: 'Eredivisie', country: 'Hollanda', flag: '🇳🇱', cc: 'NL' },
  { slug: 'por.1', name: 'Liga Portugal', country: 'Portekiz', flag: '🇵🇹', cc: 'PT' },
  { slug: 'bel.1', name: 'Pro League', country: 'Belçika', flag: '🇧🇪', cc: 'BE' },
  { slug: 'sco.1', name: 'Premiership', country: 'İskoçya', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', cc: 'SC' },
  { slug: 'eng.fa', name: 'FA Cup', country: 'İngiltere', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', cc: 'EN', cup: true },
  { slug: 'bra.1', name: 'Brasileirão', country: 'Brezilya', flag: '🇧🇷', cc: 'BR' },
  { slug: 'arg.1', name: 'Liga Profesional', country: 'Arjantin', flag: '🇦🇷', cc: 'AR' },
  { slug: 'usa.1', name: 'MLS', country: 'ABD', flag: '🇺🇸', cc: 'US' },
  { slug: 'mex.1', name: 'Liga MX', country: 'Meksika', flag: '🇲🇽', cc: 'MX' },
  { slug: 'ger.2', name: '2. Bundesliga', country: 'Almanya', flag: '🇩🇪', cc: 'DE' },
  { slug: 'esp.2', name: 'LALIGA 2', country: 'İspanya', flag: '🇪🇸', cc: 'ES' },
  { slug: 'ita.2', name: 'Serie B', country: 'İtalya', flag: '🇮🇹', cc: 'IT' },
  { slug: 'fra.2', name: 'Ligue 2', country: 'Fransa', flag: '🇫🇷', cc: 'FR' },
  { slug: 'eng.3', name: 'League One', country: 'İngiltere', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', cc: 'EN' },
  { slug: 'ksa.1', name: 'Suudi Pro Lig', country: 'Suudi Arabistan', flag: '🇸🇦', cc: 'SA' },
  { slug: 'aut.1', name: 'Avusturya Bundesliga', country: 'Avusturya', flag: '🇦🇹', cc: 'AT' },
  { slug: 'sui.1', name: 'Süper Lig (İsviçre)', country: 'İsviçre', flag: '🇨🇭', cc: 'CH' },
  { slug: 'gre.1', name: 'Süper Lig (Yunanistan)', country: 'Yunanistan', flag: '🇬🇷', cc: 'GR' },
  { slug: 'den.1', name: 'Superliga', country: 'Danimarka', flag: '🇩🇰', cc: 'DK' },
  { slug: 'swe.1', name: 'Allsvenskan', country: 'İsveç', flag: '🇸🇪', cc: 'SE' },
  { slug: 'nor.1', name: 'Eliteserien', country: 'Norveç', flag: '🇳🇴', cc: 'NO' },
  { slug: 'rus.1', name: 'Premier Lig (Rusya)', country: 'Rusya', flag: '🇷🇺', cc: 'RU' },
  { slug: 'jpn.1', name: 'J1 League', country: 'Japonya', flag: '🇯🇵', cc: 'JP' },
  { slug: 'aus.1', name: 'A-League', country: 'Avustralya', flag: '🇦🇺', cc: 'AU' },
  { slug: 'chn.1', name: 'Çin Süper Ligi', country: 'Çin', flag: '🇨🇳', cc: 'CN' },
  { slug: 'conmebol.libertadores', name: 'Libertadores', country: 'Güney Amerika', flag: '🌎', cc: 'SAM', cup: true },
  { slug: 'eng.league_cup', name: 'Lig Kupası', country: 'İngiltere', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', cc: 'EN', cup: true },
  { slug: 'esp.copa_del_rey', name: 'Kral Kupası', country: 'İspanya', flag: '🇪🇸', cc: 'ES', cup: true },
  { slug: 'ita.coppa_italia', name: 'İtalya Kupası', country: 'İtalya', flag: '🇮🇹', cc: 'IT', cup: true },
  { slug: 'ger.dfb_pokal', name: 'Almanya Kupası', country: 'Almanya', flag: '🇩🇪', cc: 'DE', cup: true },
  { slug: 'fra.coupe_de_france', name: 'Fransa Kupası', country: 'Fransa', flag: '🇫🇷', cc: 'FR', cup: true },
  { slug: 'uefa.nations', name: 'Uluslar Ligi', country: 'Avrupa', flag: '🇪🇺', cc: 'EU', cup: true },
  { slug: 'fifa.worldq.uefa', name: 'DK Elemeleri (Avrupa)', country: 'Avrupa', flag: '🇪🇺', cc: 'EU', cup: true },
  { slug: 'fifa.world', name: 'Dünya Kupası', country: 'Dünya', flag: '🌍', cc: 'EU', cup: true },
];

// ESPN'in pas pas koordinatlı olay verisi yayınladığı turnuvalar (29.11.2026 ölçümü). Diğerlerinde canlı saha
// "canlı istatistik moduna" geçer: şut, korner, gol ve kartlar gerçek istatistik değişimlerinden gösterilir.
const XY = new Set(['uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'eng.1', 'eng.2', 'eng.fa', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'ned.1', 'por.1',
  'bra.1', 'arg.1', 'usa.1', 'mex.1', 'aus.1', 'chn.1', 'conmebol.libertadores', 'uefa.nations', 'fifa.world']);
export const hasPitchData = (slug) => XY.has(slug);

// Canlı takip ligleri: ESPN'in yayınladığı ek ligler (4.12.2026 ölçümü, 77 geçerli ligden Kahin'in 46'sı dışında kalanlar).
// "Tüm Dünya" ve "Canlı" listelerinde ESPN kaydıyla gelir: maç sayfası, canlı istatistik modu (atak okları, büyük olay yazıları),
// kadro ve skor. Toplu tahmin kaydı (Karne) ve lig sekmeleri yalnızca ana 46 ligde yapılır.
export const EXTRA_LEAGUES = [
  ['afc.champions', 'AFC Şampiyonlar Ligi Elit', 'Asya', '🌏', 'EU', 1], ['afc.cup', 'AFC Şampiyonlar Ligi 2', 'Asya', '🌏', 'EU', 1],
  ['caf.champions', 'CAF Şampiyonlar Ligi', 'Afrika', '🌍', 'EU', 1], ['caf.confed', 'CAF Konfederasyon Kupası', 'Afrika', '🌍', 'EU', 1],
  ['conmebol.sudamericana', 'Copa Sudamericana', 'Güney Amerika', '🌎', 'SAM', 1], ['concacaf.champions', 'CONCACAF Şampiyonlar Kupası', 'Kuzey Amerika', '🌎', 'US', 1],
  ['uefa.wchampions', 'Kadınlar Şampiyonlar Ligi', 'Avrupa', '🇪🇺', 'EU', 1], ['uefa.euroq', 'EURO Elemeleri', 'Avrupa', '🇪🇺', 'EU', 1],
  ['fifa.worldq.conmebol', 'DK Elemeleri (Güney Amerika)', 'Güney Amerika', '🌎', 'SAM', 1], ['fifa.worldq.concacaf', 'DK Elemeleri (CONCACAF)', 'Kuzey Amerika', '🌎', 'US', 1],
  ['fifa.worldq.afc', 'DK Elemeleri (Asya)', 'Asya', '🌏', 'EU', 1], ['fifa.worldq.caf', 'DK Elemeleri (Afrika)', 'Afrika', '🌍', 'EU', 1],
  ['fifa.friendly', 'Hazırlık Maçı (Milli)', 'Dünya', '🌍', 'EU', 1], ['club.friendly', 'Hazırlık Maçı (Kulüp)', 'Dünya', '🌍', 'EU', 1],
  ['ned.2', 'Eerste Divisie', 'Hollanda', '🇳🇱', 'NL'], ['ned.cup', 'Hollanda Kupası', 'Hollanda', '🇳🇱', 'NL', 1],
  ['sco.2', 'Championship (İskoçya)', 'İskoçya', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'SC'], ['sco.3', 'League One (İskoçya)', 'İskoçya', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'SC'], ['sco.4', 'League Two (İskoçya)', 'İskoçya', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'SC'],
  ['eng.4', 'League Two', 'İngiltere', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'EN'], ['eng.5', 'National League', 'İngiltere', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'EN'], ['eng.trophy', 'EFL Trophy', 'İngiltere', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'EN', 1],
  ['irl.1', 'İrlanda Premier Ligi', 'İrlanda', '🇮🇪', 'EU'], ['nir.1', 'Kuzey İrlanda Premiership', 'Kuzey İrlanda', '🇬🇧', 'EU'], ['wal.1', 'Galler Premier Ligi', 'Galler', '🏴󠁧󠁢󠁷󠁬󠁳󠁿', 'EU'],
  ['cyp.1', 'Kıbrıs 1. Lig', 'Kıbrıs', '🇨🇾', 'EU'], ['isr.1', 'İsrail Premier Ligi', 'İsrail', '🇮🇱', 'EU'], ['rou.1', 'Romanya Liga 1', 'Romanya', '🇷🇴', 'EU'],
  ['cze.1', 'Çekya 1. Lig', 'Çekya', '🇨🇿', 'EU'], ['fin.1', 'Veikkausliiga', 'Finlandiya', '🇫🇮', 'EU'], ['mlt.1', 'Malta Premier Ligi', 'Malta', '🇲🇹', 'EU'],
  ['aut.2', '2. Liga (Avusturya)', 'Avusturya', '🇦🇹', 'AT'], ['sui.2', 'Challenge League', 'İsviçre', '🇨🇭', 'CH'], ['den.2', '1. Division (Danimarka)', 'Danimarka', '🇩🇰', 'DK'],
  ['swe.2', 'Superettan', 'İsveç', '🇸🇪', 'SE'], ['nor.2', '1. Divisjon (Norveç)', 'Norveç', '🇳🇴', 'NO'], ['ita.3', 'Serie C', 'İtalya', '🇮🇹', 'IT'],
  ['bra.2', 'Brezilya Serie B', 'Brezilya', '🇧🇷', 'BR'], ['bra.3', 'Brezilya Serie C', 'Brezilya', '🇧🇷', 'BR'], ['bra.copa_do_brazil', 'Brezilya Kupası', 'Brezilya', '🇧🇷', 'BR', 1],
  ['arg.2', 'Primera Nacional', 'Arjantin', '🇦🇷', 'AR'], ['arg.3', 'Primera B', 'Arjantin', '🇦🇷', 'AR'], ['arg.copa', 'Arjantin Kupası', 'Arjantin', '🇦🇷', 'AR', 1],
  ['mex.2', 'Liga de Expansión MX', 'Meksika', '🇲🇽', 'MX'], ['usa.open', 'ABD Açık Kupası', 'ABD', '🇺🇸', 'US', 1],
  ['chi.1', 'Şili Primera', 'Şili', '🇨🇱', 'SAM'], ['col.1', 'Kolombiya Primera A', 'Kolombiya', '🇨🇴', 'SAM'], ['per.1', 'Peru Liga 1', 'Peru', '🇵🇪', 'SAM'],
  ['uru.1', 'Uruguay Primera', 'Uruguay', '🇺🇾', 'SAM'], ['par.1', 'Paraguay Primera', 'Paraguay', '🇵🇾', 'SAM'], ['ecu.1', 'LigaPro Ekvador', 'Ekvador', '🇪🇨', 'SAM'],
  ['bol.1', 'Bolivya Ligi', 'Bolivya', '🇧🇴', 'SAM'], ['ven.1', 'Venezuela Primera', 'Venezuela', '🇻🇪', 'SAM'],
  ['crc.1', 'Kosta Rika Primera', 'Kosta Rika', '🇨🇷', 'US'], ['hon.1', 'Honduras Liga Nacional', 'Honduras', '🇭🇳', 'US'], ['gua.1', 'Guatemala Liga Nacional', 'Guatemala', '🇬🇹', 'US'],
  ['slv.1', 'El Salvador Primera', 'El Salvador', '🇸🇻', 'US'], ['jam.1', 'Jamaika Premier Ligi', 'Jamaika', '🇯🇲', 'US'],
  ['rsa.1', 'Güney Afrika Premiership', 'Güney Afrika', '🇿🇦', 'EU'], ['nga.1', 'Nijerya Premier Ligi', 'Nijerya', '🇳🇬', 'EU'], ['gha.1', 'Gana Premier Ligi', 'Gana', '🇬🇭', 'EU'], ['ken.1', 'Kenya Premier Ligi', 'Kenya', '🇰🇪', 'EU'],
  ['ind.1', 'Hindistan Süper Ligi', 'Hindistan', '🇮🇳', 'EU'], ['tha.1', 'Tayland Ligi 1', 'Tayland', '🇹🇭', 'EU'], ['idn.1', 'Endonezya Süper Ligi', 'Endonezya', '🇮🇩', 'EU'],
  ['mys.1', 'Malezya Süper Ligi', 'Malezya', '🇲🇾', 'EU'], ['sgp.1', 'Singapur Premier Ligi', 'Singapur', '🇸🇬', 'EU'], ['aus.w.1', 'A-League Kadınlar', 'Avustralya', '🇦🇺', 'AU'],
].map(([slug, name, country, flag, cc, cup]) => ({ slug, name, country, flag, cc, cup: !!cup, extra: true }));


export const leagueBySlug = (slug) => LEAGUES.find((l) => l.slug === slug) || EXTRA_LEAGUES.find((l) => l.slug === slug) || { slug, name: slug, country: '', flag: '⚽', cc: 'EU' };
export const sourcesFor = (cc) => SRC[cc] || SRC.EU;

export const DEFAULT_SETTINGS = {
  sims: 5000,
  marketWeight: 0.5, // piyasa oranlarının nihai tahmindeki ağırlığı (oran varsa)
  halfLifeDays: 200, // eski maçların ağırlığının yarıya indiği gün (8 ligde 945 maçlık geriye dönük testle seçildi)
  favorites: ['tur.1', 'uefa.champions', 'eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'tur.2', 'uefa.europa', 'uefa.europa.conf'],
};

// ESPN'in İngilizce yazımlarını Türkçe resmi adlara çevirir.
const TR_NAMES = {
  Fenerbahce: 'Fenerbahçe', Besiktas: 'Beşiktaş', Galatasaray: 'Galatasaray', Trabzonspor: 'Trabzonspor',
  'Istanbul Basaksehir': 'Başakşehir', Basaksehir: 'Başakşehir', Goztepe: 'Göztepe', Eyupspor: 'Eyüpspor',
  Kasimpasa: 'Kasımpaşa', 'Caykur Rizespor': 'Çaykur Rizespor', Genclerbirligi: 'Gençlerbirliği',
  'Fatih Karagumruk': 'Fatih Karagümrük', Karagumruk: 'Karagümrük', 'Corum FK': 'Çorum FK', 'Erzurum BB': 'Erzurumspor FK',
  'Amed SFK': 'Amed SFK', Kocaelispor: 'Kocaelispor', Alanyaspor: 'Alanyaspor', Konyaspor: 'Konyaspor',
  Samsunspor: 'Samsunspor', 'Gaziantep FK': 'Gaziantep FK', Antalyaspor: 'Antalyaspor', Kayserispor: 'Kayserispor',
  Sivasspor: 'Sivasspor', 'Adana Demirspor': 'Adana Demirspor', Hatayspor: 'Hatayspor', Bodrumspor: 'Bodrum FK',
  Pendikspor: 'Pendikspor', Istanbulspor: 'İstanbulspor', Ankaragucu: 'Ankaragücü', Bandirmaspor: 'Bandırmaspor',
  Manisa: 'Manisa FK', Sakaryaspor: 'Sakaryaspor', Boluspor: 'Boluspor', Igdir: 'Iğdır FK', Keciorengucu: 'Keçiörengücü',
  Umraniyespor: 'Ümraniyespor', Esenler: 'Esenler Erokspor', Serik: 'Serik Belediyespor', Sariyer: 'Sarıyer',
};
export const trName = (n) => (n && TR_NAMES[n]) || n || '';
// Kısa ad: Türkçe karşılığı olan takımlarda (≤16 karakter) Türkçe tam adı tercih et
export const trShort = (display, short) => {
  const t = display && TR_NAMES[display];
  if (t && t.length <= 16) return t;
  return trName(short || display);
};

const COMP_TR = [
  [/turkish super lig/i, 'Süper Lig'], [/turkish 1\. lig|tff 1/i, '1. Lig'], [/turkish cup|türkiye kupas/i, 'Türkiye Kupası'],
  [/champions league/i, 'Şampiyonlar Ligi'], [/europa league/i, 'Avrupa Ligi'], [/conference league/i, 'Konferans Ligi'],
  [/premier league/i, 'Premier League'], [/fa cup/i, 'FA Cup'], [/laliga|la liga/i, 'LALIGA'], [/copa del rey/i, 'İspanya Kralı Kupası'],
  [/serie a/i, 'Serie A'], [/coppa italia/i, 'İtalya Kupası'], [/bundesliga/i, 'Bundesliga'], [/dfb/i, 'Almanya Kupası'],
  [/ligue 1/i, 'Ligue 1'], [/coupe de france/i, 'Fransa Kupası'], [/friendl/i, 'Hazırlık maçı'], [/super cup|supercup/i, 'Süper Kupa'],
];
export const compTR = (n) => { if (!n) return ''; for (const [re, t] of COMP_TR) if (re.test(n)) return t; return n.replace(/^\d{4}(-\d{2})?\s+/, ''); };
