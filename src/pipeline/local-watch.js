// Local watch: reads district and small-State feeds and keeps only public-grievance headlines (protests, strikes, evictions,
// exam disputes, unpaid dues ...). It is separate from the main feed on purpose: these stories never enter the front page,
// the AI queue or the 5-minute cycle. Output is headline, outlet and link only.
import { normalizeText } from '../lib/text.js';

// What happened. A = open protest action, B = dispute or accountability word that needs a public group beside it.
const ACTION = {
  en: ['protest', 'protests', 'protested', 'protesting', 'protesters', 'protestors', 'dharna', 'sit-in', 'hunger strike', 'fast unto death', 'indefinite fast', 'relay fast',
    'bandh', 'hartal', 'shutdown call', 'chakka jam', 'rasta roko', 'rail roko', 'road blockade', 'highway blockade', 'economic blockade', 'blockade',
    'gherao', 'gheraoed', 'agitation', 'agitate', 'agitating', 'on strike', 'go on strike', 'indefinite strike', 'strike call', 'strike enters', 'token strike', 'pen-down', 'cease work',
    'mass leave', 'boycott', 'lathicharge', 'lathi-charge', 'lathi charge', 'mahapanchayat', 'block road', 'block highway', 'blocked road', 'blocked highway', 'torch rally', 'candle march', 'protest march', 'stir', 'demonstration', 'demonstrations'],
  hi: ['धरना', 'धरने', 'प्रदर्शन', 'प्रदर्शनकारी', 'प्रदर्शनकारियों', 'आंदोलन', 'आंदोलनकारी', 'आंदोलनकारियों', 'हड़ताल', 'भूख हड़ताल', 'आमरण अनशन', 'अनशन', 'चक्का जाम', 'चक्काजाम', 'सड़क जाम', 'हाईवे जाम', 'मार्ग जाम', 'रेल रोको', 'रास्ता रोको', 'घेराव', 'कार्यबहिष्कार',
    'तालाबंदी', 'महापंचायत', 'बंद का ऐलान', 'बंद का आह्वान', 'बंद का असर', 'लाठीचार्ज', 'कार्य बहिष्कार', 'बहिष्कार', 'कलमबंद', 'मशाल जुलूस', 'कैंडल मार्च', 'पैदल मार्च', 'सड़क पर उतरे', 'सड़कों पर उतरे', 'नारेबाजी', 'हल्ला बोल', 'पुतला फूंका', 'पुतला दहन', 'जेल भरो'],
  mr: ['आंदोलन', 'उपोषण', 'मोर्चा', 'रास्ता रोको', 'धरणे', 'संप', 'बंदची हाक', 'घेराव', 'चक्काजाम', 'निदर्शने', 'लाठीमार'],
  gu: ['આંદોલન', 'ધરણાં', 'ધરણા', 'હડતાળ', 'વિરોધ પ્રદર્શન', 'ચક્કાજામ', 'ઉપવાસ', 'બંધનું એલાન', 'રેલી', 'ઘેરાવ', 'લાઠીચાર્જ'],
  bn: ['বিক্ষোভ', 'ধর্না', 'ধরনা', 'অনশন', 'ধর্মঘট', 'বনধ', 'অবরোধ', 'আন্দোলন', 'ঘেরাও', 'কর্মবিরতি', 'লাঠিচার্জ'],
  ta: ['போராட்டம்', 'ஆர்ப்பாட்டம்', 'மறியல்', 'உண்ணாவிரத', 'வேலைநிறுத்த', 'கடையடைப்பு', 'முற்றுகை', 'தர்ணா'],
  te: ['ఆందోళన', 'ధర్నా', 'నిరసన', 'సమ్మె', 'బంద్', 'రాస్తారోకో', 'దీక్ష', 'ముట్టడి', 'లాఠీచార్జ్'],
  kn: ['ಪ್ರತಿಭಟನೆ', 'ಧರಣಿ', 'ಮುಷ್ಕರ', 'ಹೋರಾಟ', 'ಬಂದ್', 'ಉಪವಾಸ ಸತ್ಯಾಗ್ರಹ', 'ರಸ್ತೆ ತಡೆ', 'ಮುತ್ತಿಗೆ', 'ಲಾಠಿ'],
  ml: ['സമരം', 'പ്രതിഷേധ', 'പണിമുടക്ക്', 'ഹർത്താൽ', 'ഉപരോധ', 'നിരാഹാര', 'ധർണ', 'ലാത്തിച്ചാർജ്'],
  pa: ['ਧਰਨਾ', 'ਧਰਨੇ', 'ਹੜਤਾਲ', 'ਪ੍ਰਦਰਸ਼ਨ', 'ਅੰਦੋਲਨ', 'ਚੱਕਾ ਜਾਮ', 'ਘਿਰਾਓ', 'ਲਾਠੀਚਾਰਜ'],
  or: ['ଆନ୍ଦୋଳନ', 'ଧାରଣା', 'ଧର୍ମଘଟ', 'ବନ୍ଦ', 'ଅବରୋଧ', 'ଘେରାଉ', 'ବିକ୍ଷୋଭ'],
  as: ['প্ৰতিবাদ', 'ধৰ্ণা', 'অনশন', 'বন্ধ', 'আন্দোলন'],
};
const DISPUTE = {
  en: ['eviction', 'evicted', 'evict', 'demolition', 'demolished', 'bulldozer', 'displaced', 'displacement', 'land acquisition', 'compensation', 'unpaid', 'not paid', 'pending dues', 'arrears', 'pending wages', 'pending salary', 'without salary',
    'paper leak', 'exam cancelled', 'irregularities', 'recruitment row', 'custodial death', 'encounter', 'atrocity', 'water crisis', 'contaminated water', 'negligence', 'denied', 'terminated', 'laid off', 'layoff',
    'detained', 'demand action', 'demand justice', 'seek justice', 'memorandum', 'ultimatum', 'resentment', 'outrage', 'anger over', 'oppose', 'opposes', 'opposition to', 'resist'],
  hi: ['बेदखल', 'बुलडोजर', 'अतिक्रमण', 'विस्थापित', 'मुआवजा', 'मुआवजे', 'भूमि अधिग्रहण', 'जमीन अधिग्रहण', 'वेतन नहीं', 'मानदेय', 'बकाया', 'पेपर लीक', 'परीक्षा रद्द', 'धांधली', 'गड़बड़ी', 'हंगामा', 'बवाल', 'हिरासत में मौत', 'जलसंकट', 'पानी की किल्लत',
    'ज्ञापन', 'अल्टीमेटम', 'आक्रोश', 'विरोध', 'मांगों को लेकर', 'चेतावनी', 'न्याय की मांग', 'हिरासत में', 'नौकरी से निकाला', 'भड़के', 'मांग को लेकर'],
};
// Who is affected.
export const GROUPS = {
  'Farmers and Land': ['farmer', 'farmers', 'kisan', 'land acquisition', 'msp', 'mandi', 'sugarcane', 'crop', 'landowners', 'villagers', 'किसान', 'किसानों', 'भाकियू', 'ग्रामीण', 'ग्रामीणों', 'भूमि', 'जमीन', 'गन्ना', 'फसल', 'शेतकरी', 'ખેડૂત', 'কৃষক', 'விவசாயி', 'రైతు', 'ರೈತ', 'കർഷക', 'ਕਿਸਾਨ', 'ଚାଷୀ', 'কৃষকে'],
  'Workers': ['worker', 'workers', 'labourers', 'union', 'unions', 'drivers', 'gig', 'sanitation', 'factory', 'miners', 'tea garden', 'asha', 'anganwadi', 'मजदूर', 'कर्मी', 'सफाई कर्मचारी', 'सफाईकर्मी', 'आशा', 'आंगनबाड़ी', 'श्रमिक', 'चालक', 'कामगार', 'કામદાર', 'শ্রমিক', 'தொழிலாளர்', 'కార్మిక', 'ಕಾರ್ಮಿಕ', 'തൊഴിലാളി', 'ਮਜ਼ਦੂਰ', 'ଶ୍ରମିକ'],
  'Government Employees': ['clerks', 'employees', 'staff', 'teachers', 'teacher', 'lawyers', 'advocates', 'doctors', 'nurses', 'contractual', 'pensioners', 'old pension', 'कर्मचारी', 'कर्मचारियों', 'शिक्षक', 'शिक्षकों', 'शिक्षामित्र', 'वकील', 'अधिवक्ता', 'डॉक्टर', 'संविदा', 'पेंशन', 'कर्मचारी संघ', 'शिक्षक', 'કર્મચારી', 'শিক্ষক', 'ஆசிரியர்', 'ఉద్యోగ', 'ನೌಕರ', 'ജീവനക്കാ', 'ਮੁਲਾਜ਼ਮ', 'ਅਧਿਆਪਕ', 'ଶିକ୍ଷକ'],
  'Students and Jobs': ['student', 'students', 'aspirants', 'candidates', 'exam', 'recruitment', 'university', 'campus', 'hostel', 'neet', 'unemployed', 'job seekers', 'छात्र', 'छात्रों', 'छात्राओं', 'अभ्यर्थी', 'अभ्यर्थियों', 'परीक्षा', 'भर्ती', 'यूनिवर्सिटी', 'विश्वविद्यालय', 'बेरोजगार', 'विद्यार्थी', 'વિદ્યાર્થી', 'ছাত্র', 'மாணவர்', 'విద్యార్థి', 'ವಿದ್ಯಾರ್ಥಿ', 'വിദ്യാർത്ഥി', 'ਵਿਦਿਆਰਥੀ', 'ଛାତ୍ର'],
  'Tribal and Forest': ['tribal', 'tribals', 'adivasi', 'forest rights', 'gram sabha', 'st status', 'naga', 'kuki', 'meitei', 'bodo', 'karbi', 'sixth schedule', 'inner line', 'आदिवासी', 'आदिवासियों', 'वनाधिकार', 'जनजाति', 'আদিবাসী', 'ಆದಿವಾಸಿ', 'ఆదివాసీ', 'ଆଦିବାସୀ'],
  'Caste and Community': ['dalit', 'dalits', 'obc', 'reservation', 'quota', 'maratha', 'jat', 'gujjar', 'caste', 'christian', 'muslim', 'waqf', 'temple', 'mosque', 'church', 'sikh', 'gurdwara', 'दलित', 'आरक्षण', 'समाज', 'जाट', 'गुर्जर', 'मराठा', 'ब्राह्मण', 'मस्जिद', 'मंदिर', 'মন্দির', 'दलितों'],
  'Homes and Demolition': ['eviction', 'evicted', 'demolition', 'demolished', 'bulldozer', 'encroachment', 'slum', 'hawkers', 'vendors', 'displaced', 'rehabilitation', 'residents', 'flat buyers', 'homebuyers', 'बुलडोजर', 'अतिक्रमण', 'बेदखल', 'विस्थापित', 'झुग्गी', 'मकान', 'दुकानदार', 'व्यापारी', 'व्यापारियों', 'traders', 'निवासी'],
  'Health, Water and Power': ['hospital', 'water', 'electricity', 'power cut', 'power tariff', 'smart meter', 'smart meters', 'pollution', 'sewage', 'landfill', 'dumping', 'dam', 'mining', 'अस्पताल', 'पानी', 'बिजली', 'स्मार्ट मीटर', 'प्रदूषण', 'पेयजल', 'खनन', 'कचरा', 'பানি', 'நீர்'],
  'Safety and Justice': ['murder', 'rape', 'custodial', 'encounter', 'death', 'missing', 'justice', 'accused', 'police', 'violence', 'killed', 'हत्या', 'दुष्कर्म', 'मौत', 'न्याय', 'पुलिस', 'थाने', 'थाना', 'हिंसा', 'শব', 'খুন'],
  'Welfare and Prices': ['ration', 'pds', 'mgnrega', 'nrega', 'pension', 'scheme', 'subsidy', 'price rise', 'fuel', 'lpg', 'dues', 'राशन', 'मनरेगा', 'पेंशन', 'योजना', 'महंगाई', 'कोटेदार', 'আবাস'],
  'Railways': ['railway', 'railways', 'rail', 'train', 'trains', 'rrb', 'loco pilot', 'रेलवे', 'रेल', 'ट्रेन', 'লোকাল ট্রেন', 'రైల్వే', 'ರೈಲ್ವೆ', 'ரயில்', 'റെയിൽവേ'],
  'Political Call': ['bandh', 'hartal', 'congress', 'bjp', 'aap', 'tmc', 'dmk', 'samajwadi', 'cpi', 'cpm', 'rjd', 'statehood', 'opposition', 'mla', 'mp', 'कांग्रेस', 'भाजपा', 'सपा', 'आप', 'बसपा', 'राजद', 'विधायक', 'सांसद', 'बंद', 'কংগ্রেস', 'বিজেপি', 'তৃণমূল'],
};
// Signs that it is large, spreading or turning serious.
export const SERIOUS = ['killed', 'dead', 'death', 'deaths', 'suicide', 'detained', 'arrested', 'lathicharge', 'lathi charge', 'lathi-charge', 'tear gas', 'firing', 'curfew', 'internet', 'clash', 'clashes', 'indefinite', 'statewide', 'state-wide', 'nationwide', 'bharat bandh',
  'thousands', 'highway', 'national highway', 'secretariat', 'assembly', 'high court', 'supreme court', 'hunger strike', 'fast unto death', 'mahapanchayat', 'delhi chalo',
  'मौत', 'हिरासत', 'गिरफ्तार', 'लाठीचार्ज', 'फायरिंग', 'कर्फ्यू', 'इंटरनेट', 'झड़प', 'अनिश्चितकालीन', 'प्रदेशव्यापी', 'राज्यव्यापी', 'देशव्यापी', 'भारत बंद', 'हजारों', 'हाईवे', 'विधानसभा', 'सचिवालय', 'हाईकोर्ट', 'सुप्रीम कोर्ट', 'आमरण अनशन', 'महापंचायत', 'आत्महत्या', 'दिल्ली कूच'];
// Headlines where these words mean something else.
const NOISE = /\b(cricket|football|ipl|t20|odi|test match|striker|strike rate|box office|bollywood|movie|film|trailer|horoscope|recipe|sensex|nifty|stock|lightning|airstrike|air strike|drone strike|missile|cuba|iran|israel|gaza|ukraine|russia|bangladesh|pakistan|nepal|hormuz|trump|tennis|badminton|hockey|chess)\b|क्रिकेट|फिल्म|बॉलीवुड|राशिफल|मैच|शेयर बाजार|शानदार प्रदर्शन|बेहतरीन प्रदर्शन|खराब प्रदर्शन|प्रदर्शन किया शानदार|शक्ति प्रदर्शन|क्यूबा|ईरान|इजरायल|पाकिस्तान|बांग्लादेश|नेपाल|यूक्रेन|मौसम/iu;

const ascii = /^[\x20-\x7e]+$/;
const cache = new Map();
function has(text, kw) {
  let re = cache.get(kw);
  // Indic words must start a word; Hindi and Marathi words must also end there ('प्रदर्शन' is a protest, 'प्रदर्शनी' an exhibition).
  if (!re && !ascii.test(kw)) { re = new RegExp(`(?<![\\p{L}\\p{M}])${kw}${/[\u0900-\u097f]/.test(kw) ? '(?![\\p{L}\\p{M}])' : ''}`, 'u'); cache.set(kw, re); }
  if (!re) { re = new RegExp(`(^|[^a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`); cache.set(kw, re); }
  return re.test(text);
}
const hits = (t, list) => list.filter((k) => has(t, k));

/** null when the headline is not a public grievance; otherwise { groups, kind, points } (points 1-10 rank what to read first). */
export function grievance({ title, description = '', language = 'en' }) {
  const T = ` ${String(title || '').toLowerCase().replace(/[’‘]/g, "'")} `;
  const D = ` ${String(description || '').toLowerCase().slice(0, 400)} `;
  if (NOISE.test(T)) return null;
  const pick = (t, table) => [...new Set([...hits(t, table.en), ...hits(t, table[language] || [])])];
  const actT = pick(T, ACTION), disT = pick(T, DISPUTE), actD = pick(D, ACTION);
  const groupsT = Object.entries(GROUPS).filter(([, k]) => hits(T, k).length).map(([g]) => g);
  const people = groupsT.filter((g) => g !== 'Political Call' && g !== 'Safety and Justice');
  const kind = actT.length ? 'protest' : disT.length && (people.length || actD.length) ? 'dispute' : actD.length && people.length ? 'dispute' : null;
  if (!kind) return null;
  const groups = groupsT.length ? groupsT : Object.entries(GROUPS).filter(([, k]) => hits(D, k).length).map(([g]) => g).slice(0, 2);
  const serious = [...new Set([...hits(T, SERIOUS), ...hits(D, SERIOUS)])].length;
  const points = Math.min(10, (kind === 'protest' ? 3 : 1) + Math.min(3, people.length) + Math.min(4, serious));
  return { groups, kind, points };
}

const EXTRA_STATES = [['Chandigarh', ['chandigarh', 'चंडीगढ़']], ['Lakshadweep', ['lakshadweep', 'लक्षद्वीप']], ['Andaman and Nicobar Islands', ['andaman', 'nicobar', 'port blair', 'sri vijaya puram']],
  ['Dadra and Nagar Haveli and Daman and Diu', ['daman', 'diu', 'dadra', 'silvassa']]];
/** States named in the text, with the Union Territories the main tagger leaves out; the feed's own State is the fallback. */
export function statesFor(text, feedState, extractStates) {
  const t = ` ${String(text).toLowerCase()} `;
  const s = [...extractStates(text), ...EXTRA_STATES.filter(([, k]) => hits(t, k).length).map(([n]) => n)];
  return s.length ? [...new Set(s)] : feedState ? [feedState] : [];
}
export const storyKey = (title) => normalizeText(title);
