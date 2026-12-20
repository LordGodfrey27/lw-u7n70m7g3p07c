// The five leaders Live Wire follows beyond politics, and Ashwini Vaishnaw's portfolios.
// One table, used by the worker (to keep every story that names a leader, political or not) and by the site
// (Leaders tabs, Analytics). Latin-script terms match whole words, case-insensitively; other scripts match as text.
// `not` lists other people who share a surname: those phrases are removed before matching.

export const LEADERS = [
  { id: 'modi', short: 'Modi', name: 'Narendra Modi', role: 'Prime Minister',
    terms: ['Narendra Modi', 'PM Modi', 'Prime Minister Modi', 'Modi', 'Modi govt', 'Modi ji', 'Modiji', 'Modi sarkar', 'मोदी', 'மோடி', 'মোদী', 'মোদি', 'ಮೋದಿ', 'మోదీ', 'మోడీ', 'മോദി', 'મોદી', 'ମୋଦୀ', 'ਮੋਦੀ', 'مودی'],
    not: ['Narendra Modi Stadium', 'Modi Stadium', 'नरेंद्र मोदी स्टेडियम', 'Lalit Modi', 'Nirav Modi', 'Sushil Modi', 'Sushil Kumar Modi', 'Modi Naturals', 'ललित मोदी', 'नीरव मोदी', 'सुशील मोदी', 'सुशील कुमार मोदी'] },
  { id: 'shah', short: 'Amit Shah', name: 'Amit Shah', role: 'Home Minister',
    terms: ['Amit Shah', 'HM Shah', 'Home Minister Shah', 'Union Home Minister', 'अमित शाह', 'அமித் ஷா', 'அமித்ஷா', 'অমিত শাহ', 'ಅಮಿತ್ ಶಾ', 'అమిత్ షా', 'അമിത് ഷാ', 'અમિત શાહ', 'ଅମିତ ଶାହ', 'ਅਮਿਤ ਸ਼ਾਹ', 'امت شاہ'] },
  { id: 'vaishnaw', short: 'Vaishnaw', name: 'Ashwini Vaishnaw', role: 'Railways, Electronics & IT, I&B',
    terms: ['Ashwini Vaishnaw', 'Vaishnaw', 'Ashwini Vaishnav', 'Railway Minister', 'Railways Minister', 'Rail Minister', 'अश्विनी वैष्णव', 'अश्विनी वैष्णो', 'रेल मंत्री', 'அஸ்வினி வைஷ்ணவ்', 'அஷ்வினி வைஷ்ணவ்', 'অশ্বিনী বৈষ্ণব', 'ಅಶ್ವಿನಿ ವೈಷ್ಣವ್', 'అశ్విని వైష్ణవ్', 'అశ్వినీ వైష్ణవ్', 'അശ്വിനി വൈഷ്ണവ്', 'અશ્વિની વૈષ્ણવ', 'ଅଶ୍ୱିନୀ ବୈଷ୍ଣବ', 'ਅਸ਼ਵਨੀ ਵੈਸ਼ਨਵ'] },
  { id: 'sitharaman', short: 'Sitharaman', name: 'Nirmala Sitharaman', role: 'Finance Minister',
    terms: ['Nirmala Sitharaman', 'Sitharaman', 'Sitaraman', 'Nirmala Sitaraman', 'Union Finance Minister', 'निर्मला सीतारमण', 'सीतारमण', 'நிர்மலா சீதாராமன்', 'சீதாராமன்', 'নির্মলা সীতারামন', 'ನಿರ್ಮಲಾ ಸೀತಾರಾಮನ್', 'నిర్మలా సీతారామన్', 'നിർമല സീതാരാമൻ', 'નિર્મલા સીતારમણ', 'ନିର୍ମଳା ସୀତାରମଣ', 'ਨਿਰਮਲਾ ਸੀਤਾਰਮਨ'] },
  { id: 'goyal', short: 'Goyal', name: 'Piyush Goyal', role: 'Commerce & Industry Minister',
    terms: ['Piyush Goyal', 'Piyush Goel', 'Union Commerce Minister', 'Commerce Minister Goyal', 'पीयूष गोयल', 'पियूष गोयल', 'பியூஷ் கோயல்', 'পীযূষ গোয়েল', 'ಪಿಯೂಷ್ ಗೋಯಲ್', 'పీయూష్ గోయల్', 'പീയൂഷ് ഗോയൽ', 'પીયૂષ ગોયલ', 'ପୀୟୂଷ ଗୋୟଲ', 'ਪੀਯੂਸ਼ ਗੋਇਲ'] },
];

// Vaishnaw's ministries: stories about them count for his tab even when they do not name him.
export const PORTFOLIOS = [
  { id: 'railways', label: 'Railways', ministry: 'Railways',
    terms: ['Indian Railways', 'railway', 'railways', 'train', 'trains', 'IRCTC', 'Vande Bharat', 'Amrit Bharat', 'bullet train', 'RRB', 'Kavach', 'रेलवे', 'रेल', 'ट्रेन', 'वंदे भारत', 'आईआरसीटीसी', 'ரயில', 'রেল', 'ট্রেন', 'ರೈಲ', 'రైల', 'തീവണ്ടി', 'ട്രെയിൻ', 'ટ્રેન', 'ରେଳ', 'ਰੇਲ'] },
  { id: 'it', label: 'Electronics & IT', ministry: 'Electronics & IT',
    terms: ['MeitY', 'IT ministry', 'Electronics and IT', 'semiconductor', 'semiconductors', 'chipmaking', 'IndiaAI', 'India AI Mission', 'Digital India', 'DPDP', 'IT Rules', 'deepfake', 'deepfakes', 'electronics manufacturing', 'सेमीकंडक्टर', 'डिजिटल इंडिया', 'आईटी मंत्रालय'] },
  { id: 'ib', label: 'I&B', ministry: 'Information & Broadcasting',
    terms: ['I&B ministry', 'I&B Minister', 'Information and Broadcasting', 'Prasar Bharati', 'Doordarshan', 'CBFC', 'censor board', 'सूचना एवं प्रसारण', 'सूचना और प्रसारण', 'दूरदर्शन', 'प्रसार भारती'] },
];

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const latin = (t) => /^[\x20-\x7e]+$/.test(t);
function compile(terms) {
  const lat = terms.filter(latin), other = terms.filter((t) => !latin(t));
  const re = lat.length ? new RegExp(`(^|[^a-z0-9])(${lat.map((t) => escRe(t.toLowerCase())).join('|')})($|[^a-z0-9])`, 'i') : null;
  // Indian scripts: the term must start a word (so রেল does not match inside জেনারেল); endings may follow (ரயிலில்).
  const ore = other.length ? new RegExp(`(^|[^\\p{L}\\p{M}])(${other.map(escRe).join('|')})`, 'u') : null;
  return (text) => (re ? re.test(text) : false) || (ore ? ore.test(text) : false);
}
const notRe = (list) => (list?.length ? new RegExp(list.map(escRe).join('|'), 'gi') : null);
const L = LEADERS.map((l) => ({ id: l.id, test: compile(l.terms), not: notRe(l.not) }));
const P = PORTFOLIOS.map((p) => ({ id: p.id, ministry: p.ministry, test: compile(p.terms) }));

/** Leaders named in a piece of text (headline, teaser…). */
export function leadersIn(text) {
  const low = String(text || '').toLowerCase();
  return L.filter((l) => l.test(l.not ? low.replace(l.not, ' ') : low)).map((l) => l.id);
}
/** Vaishnaw portfolios a piece of text is about; `ministries` (from the AI) count too. */
export function portfoliosIn(text, ministries = []) {
  const low = String(text || '').toLowerCase();
  return P.filter((p) => ministries.includes(p.ministry) || p.test(low)).map((p) => p.id);
}
/** Text of a story used for matching. */
export const storyText = (f) => [f.headline_en, f.original_headline, f.summary_en, ...(f.key_points || []), ...(f.entities?.people || [])].filter(Boolean).join(' \n ');
/** Kept beyond the politics filter? A leader by name, or (Indian outlets only) one of Vaishnaw's ministries. */
export function isLeaderStory(text, { international = false } = {}) {
  return leadersIn(text).length > 0 || (!international && portfoliosIn(text).length > 0);
}
/** Feed beats added only for the Leaders tabs (business, tech, railways): only leader stories are kept from them. */
export const LEADER_FEED_BEATS = ['business', 'technology', 'railways'];
