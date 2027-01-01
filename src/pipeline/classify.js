// Deterministic heuristics: relevance prefilter, fallback enrichment when the LLM is unavailable,
// and dictionaries for parties/states. These never decide verification status.
import { normalizeText } from '../lib/text.js';

// Leaders' names in Latin script, as regional outlets often write them ("CM Chandrababu: …").
const LEADER_NAMES = ['chandrababu', 'jagan', 'pawan kalyan', 'revanth', 'akhilesh', 'mayawati', 'owaisi', 'hasina', 'fadnavis', 'gadkari', 'bawankule', 'pawar', 'rahul gandhi', 'amit shah', 'modi',
  'kejriwal', 'bhagwant mann', 'waris punjab de', 'kangana ranaut', 'mamata', 'siddaramaiah', 'shivakumar', 'pinarayi', 'himanta', 'agniveer', 'cm'];
const POLITICAL = {
  en: ['election', 'elections', 'poll', 'polls', 'bypoll', 'by-election', 'voter', 'voters', 'vote', 'votes', 'ballot', 'evm', 'campaign',
    'constituency', 'minister', 'ministers', 'ministry', 'cabinet', 'chief minister', 'prime minister', 'pm modi', 'mp', 'mps', 'mla', 'mlas',
    'parliament', 'lok sabha', 'rajya sabha', 'assembly', 'legislature', 'speaker', 'bill', 'ordinance', 'governor', 'president murmu',
    'government', 'govt', 'opposition', 'coalition', 'alliance', 'nda', 'india bloc', 'party', 'bjp', 'congress', 'aap', 'tmc', 'dmk', 'aiadmk',
    'samajwadi', 'bsp', 'cpi', 'shiv sena', 'ncp', 'jd(u)', 'jdu', 'rjd', 'tdp', 'ysrcp', 'brs', 'bjd', 'tvk', 'supreme court', 'high court',
    'election commission', 'eci', 'protest', 'protesters', 'rally', 'bandh', 'agitation', 'policy', 'reservation', 'quota', 'census',
    'delimitation', 'cbi', 'enforcement directorate', 'ed raid', 'lokayukta', 'ceasefire', 'diplomatic', 'foreign minister', 'jaishankar',
    'mea', 'bilateral', 'summit', 'sanctions', 'tariff', 'budget', 'manifesto', 'candidate', 'nomination', 'panchayat', 'municipal'],
  hi: ['चुनाव', 'मतदान', 'मंत्री', 'सांसद', 'विधायक', 'संसद', 'लोकसभा', 'राज्यसभा', 'विधानसभा', 'भाजपा', 'बीजेपी', 'कांग्रेस', 'सरकार',
    'मुख्यमंत्री', 'प्रधानमंत्री', 'राज्यपाल', 'विपक्ष', 'सुप्रीम कोर्ट', 'हाईकोर्ट', 'प्रदर्शन', 'आंदोलन', 'रैली', 'पार्टी', 'गठबंधन', 'नेता',
    'चुनाव आयोग', 'विधेयक', 'सपा', 'बसपा'],
  ta: ['தேர்தல்', 'அமைச்சர்', 'முதல்வர்', 'சட்டமன்ற', 'சட்டப்பேரவை', 'திமுக', 'அதிமுக', 'பாஜக', 'காங்கிரஸ்', 'அரசு', 'ஆளுநர்', 'நாடாளுமன்ற',
    'கட்சி', 'போராட்டம்', 'நீதிமன்ற', 'வாக்கு', 'தவெக', 'எம்எல்ஏ', 'எம்பி'],
  bn: ['নির্বাচন', 'মন্ত্রী', 'মুখ্যমন্ত্রী', 'বিধানসভা', 'তৃণমূল', 'বিজেপি', 'কংগ্রেস', 'সরকার', 'রাজ্যপাল', 'সংসদ', 'দল', 'বিক্ষোভ',
    'আদালত', 'ভোট', 'প্রধানমন্ত্রী', 'বিধায়ক', 'সাংসদ'],
  // Used when the AI is switched off: these languages are then judged on their own political words.
  mr: [...LEADER_NAMES, 'मंत्र्यां', 'मंत्र्यांच', 'राज्यसभे', 'पवारां', 'सुनेत्रा पवार', 'पार्थ पवार', 'रोहित पवार', 'गडकरी', 'बावनकुळे', 'गिरीश महाजन', 'शिवसेने', 'सभागृह', 'विरोधात', 'निवडणूक', 'निवडणुक', 'मतदान', 'मतदार', 'मंत्री', 'मंत्रि', 'खासदार', 'आमदार', 'संसद', 'लोकसभा', 'राज्यसभा', 'विधानसभा', 'विधान परिषद', 'विधानपरिषद', 'भाजप', 'काँग्रेस', 'कॉंग्रेस', 'सरकार', 'पंतप्रधान', 'राज्यपाल', 'विरोधक', 'विरोधी पक्ष', 'सुप्रीम कोर्ट', 'सर्वोच्च न्यायालय', 'उच्च न्यायालय', 'हायकोर्ट', 'आंदोलन', 'मोर्चा', 'उपोषण', 'शिवसेना', 'राष्ट्रवादी', 'मनसे', 'ठाकरे', 'फडणवीस', 'शिंदे', 'शरद पवार', 'अजित पवार', 'सुप्रिया सुळे', 'राऊत', 'आरक्षण', 'महापालिका', 'महापौर', 'नगरसेवक', 'नगराध्यक्ष', 'जिल्हा परिषद', 'जरांगे', 'युती', 'आघाडी', 'महायुती', 'विधेयक', 'राजीनामा', 'मोदी', 'राहुल गांधी', 'अमित शाह', 'पक्षप्रवेश', 'राजकारण', 'राजकीय'],
  te: [...LEADER_NAMES, 'ఒప్పందం', 'దీక్ష', 'ఉద్యమం', 'తెలంగాణ గ్లోబల్', 'హసీనా', 'రైతుల', 'ఎన్నిక', 'ఓటర్', 'ఓట్ల', 'మంత్రి', 'ఎంపీ', 'ఎమ్మెల్యే', 'ఎమ్మెల్సీ', 'పార్లమెంట్', 'లోక్‌సభ', 'లోక్ సభ', 'రాజ్యసభ', 'అసెంబ్లీ', 'శాసన', 'బీజేపీ', 'కాంగ్రెస్', 'ప్రభుత్వ', 'సీఎం', 'ప్రధాని', 'గవర్నర్', 'సుప్రీంకోర్టు', 'సుప్రీం కోర్టు', 'హైకోర్టు', 'ధర్నా', 'ఆందోళన', 'నిరసన', 'టీడీపీ', 'వైసీపీ', 'వైఎస్సార్', 'బీఆర్ఎస్', 'బీఆర్‌ఎస్', 'జనసేన', 'చంద్రబాబు', 'జగన్', 'కేసీఆర్', 'కేటీఆర్', 'రేవంత్', 'పవన్ కల్యాణ్', 'పవన్ కళ్యాణ్', 'లోకేష్', 'లోకేశ్', 'హరీశ్', 'హరీష్', 'కవిత', 'కేబినెట్', 'బిల్లు', 'రాజీనామా', 'మోదీ', 'మోడీ', 'రాహుల్ గాంధీ', 'అమిత్ షా', 'రాజకీయ', 'పార్టీ', 'నేత'],
  kn: [...LEADER_NAMES, 'ಕೇಂದ್ರಕ್ಕೆ', 'ಕೇಂದ್ರ ಸರ್ಕಾರ', 'ಅಶೋಕ', 'ಖರ್ಗೆ', 'ಯತ್ನಾಳ್', 'ಉದಯನಿಧಿ', 'ವ್ಯಾಪಾರ ಒಪ್ಪಂದ', 'ಮಹದಾಯಿ', 'ಮೇಕೆದಾಟು', 'ಯೋಗಿ', 'ಚುನಾವಣೆ', 'ಮತದಾ', 'ಮತ ಎಣಿಕೆ', 'ಸಚಿವ', 'ಸಂಸದ', 'ಶಾಸಕ', 'ಸಂಸತ್', 'ಲೋಕಸಭೆ', 'ರಾಜ್ಯಸಭೆ', 'ವಿಧಾನಸಭೆ', 'ವಿಧಾನಸೌಧ', 'ವಿಧಾನ ಪರಿಷತ್', 'ಅಧಿವೇಶನ', 'ಬಿಜೆಪಿ', 'ಕಾಂಗ್ರೆಸ್', 'ಜೆಡಿಎಸ್', 'ಸರ್ಕಾರ', 'ಸರಕಾರ', 'ಸಿಎಂ', 'ಡಿಸಿಎಂ', 'ಮುಖ್ಯಮಂತ್ರಿ', 'ಪ್ರಧಾನಿ', 'ರಾಜ್ಯಪಾಲ', 'ಸುಪ್ರೀಂ', 'ಹೈಕೋರ್ಟ್', 'ಪ್ರತಿಭಟನೆ', 'ಸಿದ್ದರಾಮಯ್ಯ', 'ಶಿವಕುಮಾರ್', 'ಡಿಕೆಶಿ', 'ಕುಮಾರಸ್ವಾಮಿ', 'ಯಡಿಯೂರಪ್ಪ', 'ವಿಜಯೇಂದ್ರ', 'ಸಂಪುಟ', 'ಮಸೂದೆ', 'ರಾಜೀನಾಮೆ', 'ಮೋದಿ', 'ರಾಹುಲ್ ಗಾಂಧಿ', 'ಅಮಿತ್ ಶಾ', 'ರಾಜಕೀಯ', 'ರಾಜಕಾರಣ', 'ಪಕ್ಷ', 'ಮೀಸಲಾತಿ', 'ಹೈಕಮಾಂಡ್'],
  ml: [...LEADER_NAMES, 'കോൺഗ്രസ', 'യുഡിഎഫ', 'എൻ.ഡി.എ', 'എൻ.സി.പി', 'എൻസിപി', 'എസ്പി', 'സ്പീക്കർ', 'മുന്നണി', 'മണ്ഡല', 'സഖ്യ', 'ഡിഎംകെ', 'ഖാർഗെ', 'കേന്ദ്രം', 'പ്രതിപക്ഷ', 'ഹസീന', 'തിരഞ്ഞെടുപ്പ്', 'തെരഞ്ഞെടുപ്പ്', 'വോട്ട', 'മന്ത്രി', 'എംപി', 'എം.പി', 'എംഎൽഎ', 'എം.എൽ.എ', 'പാർലമെന്റ്', 'പാർലമെൻറ്', 'ലോക്‌സഭ', 'ലോക്സഭ', 'രാജ്യസഭ', 'നിയമസഭ', 'ബിജെപി', 'ബി.ജെ.പി', 'കോൺഗ്രസ്', 'സിപിഎം', 'സി.പി.എം', 'സിപിഐ', 'സി.പി.ഐ', 'ലീഗ്', 'യുഡിഎഫ്', 'എൽഡിഎഫ്', 'എൻഡിഎ', 'സർക്കാർ', 'പ്രധാനമന്ത്രി', 'ഗവർണർ', 'സുപ്രീം കോടതി', 'സുപ്രീംകോടതി', 'ഹൈക്കോടതി', 'ഹൈകോടതി', 'പ്രതിഷേധ', 'സമരം', 'പിണറായി', 'സതീശൻ', 'ചെന്നിത്തല', 'തരൂർ', 'വേണുഗോപാൽ', 'സുധാകരൻ', 'രാജീവ് ചന്ദ്രശേഖ', 'ഗോവിന്ദൻ', 'അൻവർ', 'മോദി', 'രാഹുൽ ഗാന്ധി', 'അമിത് ഷാ', 'രാഷ്ട്രീയ', 'പാർട്ടി', 'ബില്ല്', 'ബിൽ ', 'രാജി', 'മുഖ്യമന്ത്രി', 'പഞ്ചായത്ത്', 'മേയർ', 'നേതാവ്', 'നേതൃത്വ'],
  gu: [...LEADER_NAMES, 'અખિલેશ', 'માયાવતી', 'ઓવૈસી', 'ધરણા', 'પ્રદર્શન', 'સપા', 'મમતા', 'કેજરીવાલ', 'હસીના', 'ચૂંટણી', 'મતદા', 'મંત્રી', 'સાંસદ', 'ધારાસભ્ય', 'સંસદ', 'લોકસભા', 'રાજ્યસભા', 'વિધાનસભા', 'ભાજપ', 'કોંગ્રેસ', 'સરકાર', 'વડાપ્રધાન', 'પીએમ', 'સીએમ', 'રાજ્યપાલ', 'વિપક્ષ', 'સુપ્રીમ કોર્ટ', 'હાઈકોર્ટ', 'હાઇકોર્ટ', 'આંદોલન', 'વિરોધ પ્રદર્શન', 'આમ આદમી', 'મોદી', 'રાહુલ ગાંધી', 'અમિત શાહ', 'ભૂપેન્દ્ર પટેલ', 'હર્ષ સંઘવી', 'ઇટાલિયા', 'ઈસુદાન', 'રાજકારણ', 'રાજકીય', 'મનપા', 'મહાનગરપાલિકા', 'કેબિનેટ', 'બિલ ', 'રાજીનામ', 'નેતા', 'અનામત', 'પક્ષ'],
  pa: [...LEADER_NAMES, 'ਬਿੱਟੂ', 'ਅਦਾਲਤ', 'ਵਿਰੋਧ', 'ਚੀਮਾ', 'ਅਧਿਆਪਕ', 'ਨਾਅਰੇਬਾਜ਼ੀ', 'ਉਮੀਦਵਾਰ', 'ਕੰਗਨਾ', 'ਚੋਣ', 'ਵੋਟ', 'ਮੰਤਰੀ', 'ਸੰਸਦ', 'ਵਿਧਾਇਕ', 'ਲੋਕ ਸਭਾ', 'ਰਾਜ ਸਭਾ', 'ਵਿਧਾਨ ਸਭਾ', 'ਭਾਜਪਾ', 'ਬੀਜੇਪੀ', 'ਕਾਂਗਰਸ', 'ਅਕਾਲੀ', 'ਆਮ ਆਦਮੀ', '‘ਆਪ’', '\'ਆਪ\'', 'ਸਰਕਾਰ', 'ਪ੍ਰਧਾਨ ਮੰਤਰੀ', 'ਰਾਜਪਾਲ', 'ਸੁਪਰੀਮ ਕੋਰਟ', 'ਹਾਈ ਕੋਰਟ', 'ਹਾਈਕੋਰਟ', 'ਧਰਨਾ', 'ਪ੍ਰਦਰਸ਼ਨ', 'ਅੰਦੋਲਨ', 'ਕਿਸਾਨ', 'ਭਗਵੰਤ ਮਾਨ', 'ਕੇਜਰੀਵਾਲ', 'ਸੁਖਬੀਰ', 'ਬਾਜਵਾ', 'ਵੜਿੰਗ', 'ਚੰਨੀ', 'ਅੰਮ੍ਰਿਤਪਾਲ', 'ਮਜੀਠੀਆ', 'ਜਾਖੜ', 'ਮੋਦੀ', 'ਰਾਹੁਲ ਗਾਂਧੀ', 'ਅਮਿਤ ਸ਼ਾਹ', 'ਕੈਬਨਿਟ', 'ਬਿੱਲ', 'ਅਸਤੀਫ', 'ਸਿਆਸ', 'ਪਾਰਟੀ', 'ਸ਼੍ਰੋਮਣੀ', 'SGPC', 'ਪੰਚਾਇਤ', 'ਨਿਗਮ', 'ਮੇਅਰ'],
  'or': [...LEADER_NAMES, 'ଷଡ଼ଙ୍ଗୀ', 'ମହୁଆ ମୋଇତ୍ରା', 'ୟୁସୁଫ ପଠାନ', 'ପ୍ରତିବାଦ', 'ନିର୍ବାଚନ', 'ଭୋଟ', 'ମନ୍ତ୍ରୀ', 'ସାଂସଦ', 'ବିଧାୟକ', 'ସଂସଦ', 'ଲୋକସଭା', 'ରାଜ୍ୟସଭା', 'ବିଧାନସଭା', 'ବିଜେପି', 'କଂଗ୍ରେସ', 'ବିଜେଡି', 'ସରକାର', 'ପ୍ରଧାନମନ୍ତ୍ରୀ', 'ରାଜ୍ୟପାଳ', 'ସୁପ୍ରିମକୋର୍ଟ', 'ସୁପ୍ରିମ କୋର୍ଟ', 'ହାଇକୋର୍ଟ', 'ଆନ୍ଦୋଳନ', 'ବିକ୍ଷୋଭ', 'ନବୀନ ପଟ୍ଟନାୟକ', 'ନବୀନ', 'ମାଝୀ', 'ମୋଦୀ', 'ମୋଦି', 'ରାହୁଲ ଗାନ୍ଧୀ', 'ଅମିତ ଶାହ', 'କ୍ୟାବିନେଟ', 'ବିଲ୍', 'ଇସ୍ତଫା', 'ରାଜନୀତି', 'ରାଜନୈତିକ', 'ବିରୋଧୀ', 'ମହାନଦୀ'],
  'as': [...LEADER_NAMES, 'সভাপতি', 'চুক্তি', 'উচ্ছেদ', 'হাছিনা', 'মোডী', 'সেৱাদূত', 'সেৱা দূত', 'নিৰ্বাচন', 'ভোট', 'মন্ত্ৰী', 'সাংসদ', 'বিধায়ক', 'সংসদ', 'লোকসভা', 'ৰাজ্যসভা', 'বিধানসভা', 'বিজেপি', 'কংগ্ৰেছ', 'কংগ্ৰেস', 'অগপ', 'ইউডিএফ', 'চৰকাৰ', 'প্ৰধানমন্ত্ৰী', 'ৰাজ্যপাল', 'উচ্চতম ন্যায়ালয়', 'হাইকোৰ্ট', 'উচ্চ ন্যায়ালয়', 'আন্দোলন', 'প্ৰতিবাদ', 'হিমন্ত', 'গৌৰৱ গগৈ', 'অখিল গগৈ', 'মোদী', 'ৰাহুল গান্ধী', 'অমিত শ্বাহ', 'কেবিনেট', 'বিধেয়ক', 'পদত্যাগ', 'ৰাজনীতি', 'ৰাজনৈতিক', 'বিৰোধী', 'বিটিআৰ'],
  ur: [...LEADER_NAMES, 'انتخاب', 'الیکشن', 'ووٹ', 'وزیر', 'رکن پارلیمان', 'رکن اسمبلی', 'پارلیمنٹ', 'لوک سبھا', 'راجیہ سبھا', 'اسمبلی', 'بی جے پی', 'کانگریس', 'حکومت', 'سرکار', 'وزیراعظم', 'وزیر اعظم', 'گورنر', 'اپوزیشن', 'سپریم کورٹ', 'ہائی کورٹ', 'احتجاج', 'مظاہر', 'مودی', 'راہل گاندھی', 'راہول گاندھی', 'امت شاہ', 'اویسی', 'ممتا', 'عمر عبداللہ', 'محبوبہ', 'نیشنل کانفرنس', 'پی ڈی پی', 'کابینہ', 'استعفی', 'سیاس', 'پارٹی', 'وقف'],
};
const NON_POLITICAL = {
  en: ['cricket', 'ipl', 'odi', 't20', 'football', 'bollywood', 'box office', 'trailer', 'web series', 'recipe', 'horoscope', 'fashion',
    'celebrity', 'actor', 'actress', 'film', 'movie', 'smartphone', 'review:', 'gadget', 'lifestyle', 'wedding', 'skincare', 'zodiac',
    'bride', 'cricketer', 'tennis', 'hockey', 'olympic', 'ott', 'netflix', 'song', 'singer', 'box-office', 'horoscope', 'astrology', 'stock market', 'sensex', 'nifty', 'weather', 'recipe'],
  hi: ['क्रिकेट', 'फिल्म', 'राशिफल', 'बॉलीवुड', 'अभिनेत्री', 'अभिनेता', 'रेसिपी', 'मैच', 'दुल्हन', 'दूल्हे', 'शादी', 'विवाह', 'फेरों', 'क्रिकेटर',
    'मनोरंजन', 'भविष्यफल', 'सिनेमा', 'गाना', 'सेंसेक्स', 'मौसम'],
  ta: ['கிரிக்கெட்', 'சினிமா', 'திரைப்பட', 'நடிகை', 'நடிகர்', 'ராசி', 'திருமண', 'பாடல்'],
  bn: ['ক্রিকেট', 'সিনেমা', 'অভিনেত্রী', 'অভিনেতা', 'রাশিফল', 'বিয়ে', 'গান'],
  mr: ['क्रिकेट', 'ट्रेलर', 'बॉक्स ऑफिस', 'चित्रपट', 'अभिनेत्री', 'अभिनेता', 'राशीभविष्य', 'रेसिपी', 'लग्न', 'हवामान', 'सोन्याचा', 'शेअर बाजार', 'बिग बॉस'],
  te: ['క్రికెట్', 'సినిమా', 'హీరోయిన్', 'హీరో ', 'నటి ', 'నటుడు', 'రాశి', 'ఓటీటీ', 'బాక్సాఫీస్', 'బంగారం ధర', 'వాతావరణ', 'బిగ్ బాస్'],
  kn: ['ಕ್ರಿಕೆಟ್', 'ಸಿನಿಮಾ', 'ನಟಿ ', 'ನಟ ', 'ರಾಶಿ', 'ಭವಿಷ್ಯ', 'ಚಿನ್ನದ ಬೆಲೆ', 'ಬಿಗ್ ಬಾಸ್', 'ಹವಾಮಾನ'],
  ml: ['ക്രിക്കറ്റ്', 'ഫസ്റ്റ്ലുക്ക്', 'ഫസ്റ്റ് ലുക്ക്', 'റിലീസിന', 'ബോക്സ് ഓഫീസ്', 'സിനിമ', 'നടി ', 'നടൻ ', 'രാശി', 'വാരഫലം', 'സ്വർണവില', 'ബിഗ് ബോസ്', 'മഴ '],
  gu: ['ક્રિકેટ', 'ફિલ્મ', 'અભિનેત્રી', 'અભિનેતા', 'રાશિ', 'સોનાનો ભાવ', 'શેરબજાર', 'હવામાન'],
  pa: ['ਕ੍ਰਿਕਟ', 'ਫਿਲਮ', 'ਫ਼ਿਲਮ', 'ਅਦਾਕਾਰ', 'ਗਾਇਕ', 'ਰਾਸ਼ੀ', 'ਮੌਸਮ', 'ਸੋਨੇ ਦ'],
  'or': ['କ୍ରିକେଟ', 'ସିନେମା', 'ଅଭିନେତ୍ରୀ', 'ଅଭିନେତା', 'ରାଶିଫଳ', 'ପାଣିପାଗ', 'ସୁନା ଦର'],
  'as': ['ক্ৰিকেট', 'চিনেমা', 'অভিনেত্ৰী', 'অভিনেতা', 'ৰাশিফল', 'বতৰ'],
  ur: ['کرکٹ', 'فلم', 'اداکار', 'زائچہ', 'موسم'],
};

export const PARTIES = [
  ['BJP', ['bjp', 'bharatiya janata', 'भाजपा', 'बीजेपी', 'பாஜக', 'বিজেপি']],
  ['INC', ['congress', 'inc', 'कांग्रेस', 'காங்கிரஸ்', 'কংগ্রেস']],
  ['AAP', ['aap', 'aam aadmi']],
  ['TMC', ['tmc', 'trinamool', 'তৃণমূল']],
  ['DMK', ['dmk', 'திமுக']], ['AIADMK', ['aiadmk', 'அதிமுக']], ['TVK', ['tvk', 'தவெக']],
  ['SP', ['samajwadi', 'सपा']], ['BSP', ['bsp', 'bahujan samaj', 'बसपा']],
  ['CPI(M)', ['cpi(m)', 'cpim', 'cpi-m', 'cpm']], ['Shiv Sena', ['shiv sena', 'shiv sena (ubt)']], ['NCP', ['ncp', 'nationalist congress']],
  ['JD(U)', ['jd(u)', 'jdu', 'janata dal (united)']], ['RJD', ['rjd', 'rashtriya janata dal']], ['TDP', ['tdp', 'telugu desam']],
  ['YSRCP', ['ysrcp', 'ysr congress']], ['BRS', ['brs', 'bharat rashtra samithi']], ['BJD', ['bjd', 'biju janata dal']],
  ['JMM', ['jmm', 'jharkhand mukti morcha']], ['NC', ['national conference']], ['PDP', ['pdp', 'peoples democratic party']],
];

export const STATES = [
  ['Andhra Pradesh', ['andhra']], ['Arunachal Pradesh', ['arunachal']], ['Assam', ['assam', 'असम', 'আসাম']], ['Bihar', ['bihar', 'बिहार']],
  ['Chhattisgarh', ['chhattisgarh', 'छत्तीसगढ़']], ['Goa', ['goa']], ['Gujarat', ['gujarat', 'गुजरात']], ['Haryana', ['haryana', 'हरियाणा']],
  ['Himachal Pradesh', ['himachal']], ['Jharkhand', ['jharkhand', 'झारखंड']], ['Karnataka', ['karnataka', 'bengaluru', 'कर्नाटक']],
  ['Kerala', ['kerala', 'केरल', 'கேரள']], ['Madhya Pradesh', ['madhya pradesh', 'मध्य प्रदेश']], ['Maharashtra', ['maharashtra', 'mumbai', 'महाराष्ट्र']],
  ['Manipur', ['manipur', 'मणिपुर']], ['Meghalaya', ['meghalaya']], ['Mizoram', ['mizoram']], ['Nagaland', ['nagaland']],
  ['Odisha', ['odisha', 'ओडिशा']], ['Punjab', ['punjab', 'पंजाब']], ['Rajasthan', ['rajasthan', 'राजस्थान']], ['Sikkim', ['sikkim']],
  ['Tamil Nadu', ['tamil nadu', 'chennai', 'தமிழ்நாடு', 'தமிழக', 'சென்னை']], ['Telangana', ['telangana', 'hyderabad']], ['Tripura', ['tripura']],
  ['Uttar Pradesh', ['uttar pradesh', 'lucknow', 'उत्तर प्रदेश', 'यूपी']], ['Uttarakhand', ['uttarakhand', 'उत्तराखंड']],
  ['West Bengal', ['west bengal', 'kolkata', 'bengal', 'পশ্চিমবঙ্গ', 'কলকাতা', 'बंगाल']], ['Delhi', ['delhi', 'दिल्ली']],
  ['Jammu and Kashmir', ['jammu', 'kashmir', 'जम्मू', 'कश्मीर']], ['Ladakh', ['ladakh']], ['Puducherry', ['puducherry', 'புதுச்சேரி']],
];

const TOPIC_RULES = [
  ['elections', ['election', 'poll', 'bypoll', 'voter', 'vote', 'ballot', 'evm', 'campaign', 'constituency', 'candidate', 'manifesto', 'counting',
    'चुनाव', 'मतदान', 'தேர்தல்', 'வாக்கு', 'নির্বাচন', 'ভোট']],
  ['parliament_government', ['parliament', 'lok sabha', 'rajya sabha', 'cabinet', 'ministry', 'minister', 'bill', 'ordinance', 'government', 'govt',
    'संसद', 'लोकसभा', 'सरकार', 'मंत्री', 'நாடாளுமன்ற', 'அமைச்சர்', 'அரசு', 'সংসদ', 'সরকার', 'মন্ত্রী']],
  ['parties_leaders', ['party', 'bjp', 'congress', 'alliance', 'coalition', 'leader', 'president of the party', 'पार्टी', 'नेता', 'கட்சி', 'দল']],
  ['state_politics', ['assembly', 'chief minister', 'mla', 'governor', 'विधानसभा', 'मुख्यमंत्री', 'முதல்வர்', 'சட்டமன்ற', 'মুখ্যমন্ত্রী', 'বিধানসভা']],
  ['courts_institutions', ['supreme court', 'high court', 'court', 'judge', 'election commission', 'cbi', 'enforcement directorate', 'lokayukta',
    'सुप्रीम कोर्ट', 'हाईकोर्ट', 'நீதிமன்ற', 'আদালত']],
  ['protests', ['protest', 'rally', 'bandh', 'agitation', 'strike', 'march', 'प्रदर्शन', 'आंदोलन', 'போராட்டம்', 'বিক্ষোভ']],
  ['international', ['diplomatic', 'bilateral', 'summit', 'foreign minister', 'mea', 'pakistan', 'china', 'us ', 'united states', 'bangladesh',
    'nepal', 'sri lanka', 'tariff', 'sanctions', 'un ']],
  ['security', ['terror', 'militant', 'encounter', 'army', 'border', 'loc', 'ceasefire', 'naxal', 'maoist']],
  ['policy_economy', ['budget', 'gdp', 'inflation', 'tax', 'gst', 'scheme', 'policy', 'subsidy']],
];

const has = (text, kw) => {
  if (/^[a-z0-9() .:-]+$/.test(kw)) {
    const re = new RegExp(`(^|[^a-z0-9])${kw.replace(/[()]/g, '\\$&').trim()}([^a-z0-9]|$)`);
    return re.test(text);
  }
  return text.includes(kw);
};

function hits(text, list) { return list.filter((k) => has(text, k)); }

/** `regionalKeywords` (AI switched off): regional languages are scored on their own word lists; otherwise they are left to the AI. */
export function heuristicRelevance({ title, description, language, beat, regionalKeywords = false }) {
  const own = regionalKeywords || ['hi', 'ta', 'bn'].includes(language) ? language : null;
  const langs = ['en', own].filter((v, i, a) => v && a.indexOf(v) === i);
  const T = ` ${String(title || '').toLowerCase()} `;
  const D = ` ${String(description || '').toLowerCase()} `;
  const titlePol = [...new Set(langs.flatMap((l) => hits(T, POLITICAL[l] || [])))];
  const allPol = [...new Set([...titlePol, ...langs.flatMap((l) => hits(D, POLITICAL[l] || []))])];
  const titleNon = langs.flatMap((l) => hits(T, NON_POLITICAL[l] || []));
  const non = [...new Set([...titleNon, ...langs.flatMap((l) => hits(D, NON_POLITICAL[l] || []))])];
  // Politics must show in the headline itself (or be dense in the teaser); entertainment/sports headlines need
  // a strong political signal to pass.
  let score = 0;
  if (titlePol.length || allPol.length >= 3) {
    score = Math.min(1, titlePol.length * 0.3 + (allPol.length - titlePol.length) * 0.1);
    if (['politics', 'party_organization', 'elections', 'governance'].includes(beat)) score = Math.min(1, score + 0.15);
  }
  if (titleNon.length && titlePol.length < 2) score = 0;
  else if (non.length) score = Math.max(0, score - 0.15);
  return { score: Math.round(score * 100) / 100, political: allPol, titlePolitical: titlePol, nonPolitical: non };
}

export function detectWireAgency({ title, description, author }) {
  const s = `${author || ''} | ${title || ''} | ${String(description || '').slice(0, 300)}`;
  const m = s.match(/(?:\(|\b(?:by|agency:?)\s+|[-–—]\s*|\|\s*)(PTI|ANI|IANS|UNI|Reuters|AFP|AP)\b/i)
    || String(author || '').match(/^\s*(PTI|ANI|IANS|UNI|Reuters|AFP|AP)\s*$/i);
  if (!m) return null;
  const v = m[1].toUpperCase();
  return v === 'REUTERS' ? 'Reuters' : v;
}

export function extractParties(text) {
  const t = ` ${String(text).toLowerCase()} `;
  return PARTIES.filter(([, al]) => al.some((a) => has(t, a))).map(([n]) => n);
}
export function extractStates(text) {
  const t = ` ${String(text).toLowerCase()} `;
  return STATES.filter(([, al]) => al.some((a) => has(t, a))).map(([n]) => n);
}

export function heuristicTopics(text) {
  const t = ` ${String(text).toLowerCase()} `;
  const out = TOPIC_RULES.filter(([, kws]) => kws.some((k) => has(t, k))).map(([n]) => n);
  return out.length ? out.slice(0, 4) : ['other_politics'];
}

export function heuristicSensitivity(text) {
  const t = ` ${String(text).toLowerCase()} `;
  const any = (l) => l.some((k) => has(t, k));
  return {
    election_result: any(['result', 'results', 'counting', 'wins', 'won', 'declared winner', 'landslide', 'नतीजे', 'முடிவுகள்', 'ফলাফল']),
    unrest: any(['violence', 'clash', 'clashes', 'riot', 'curfew', 'killed', 'internet shutdown', 'mob', 'हिंसा', 'கலவரம்', 'সংঘর্ষ']),
    national_security: any(['terror', 'terrorist', 'militant', 'army', 'border', 'loc', 'attack', 'infiltration', 'spy']),
    communal: any(['communal', 'mosque', 'temple', 'hindu-muslim', 'sectarian', 'religious tension', 'सांप्रदायिक']),
    legal: any(['arrest', 'arrested', 'chargesheet', 'fir', 'bail', 'convicted', 'court', 'cbi', 'raid', 'गिरफ्तार']),
    defamation_risk: any(['alleges', 'alleged', 'accused', 'scam', 'corruption', 'bribe', 'fraud', 'आरोप', 'குற்றச்சாட்டு', 'অভিযোগ']),
  };
}

const SENT_NEG = ['killed', 'kill', 'death', 'dead', 'violence', 'violent', 'clash', 'clashes', 'attack', 'attacked', 'arrest', 'arrested', 'scam',
  'corruption', 'bribe', 'accused', 'alleges', 'allegation', 'slams', 'slammed', 'attacks', 'criticises', 'criticizes', 'row', 'crisis', 'defeat',
  'loses', 'lost', 'resigns', 'resignation', 'controversy', 'riot', 'blast', 'fails', 'failure', 'boycott', 'walkout', 'suspended', 'suspends',
  'protest', 'protests', 'unrest', 'tension', 'threat', 'threatens', 'condemns', 'probe', 'raid', 'raids', 'chargesheet', 'jailed', 'stampede',
  'हिंसा', 'मौत', 'हमला', 'गिरफ्तार', 'घोटाला', 'भ्रष्टाचार', 'आरोप', 'विरोध', 'हंगामा', 'बवाल', 'निशाना', 'संकट', 'प्रदर्शन', 'इस्तीफा', 'छापा',
  'வன்முறை', 'கைது', 'ஊழல்', 'குற்றச்சாட்டு', 'போராட்டம்', 'மரணம்', 'হিংসা', 'গ্রেফতার', 'দুর্নীতি', 'অভিযোগ', 'বিক্ষোভ', 'মৃত্যু'];
const SENT_POS = ['wins', 'win', 'won', 'launches', 'launched', 'inaugurates', 'inaugurated', 'approves', 'approved', 'passes', 'passed', 'boost',
  'welcomes', 'agreement', 'deal', 'growth', 'relief', 'record', 'celebrates', 'honoured', 'praises', 'peace', 'success', 'successful', 'unveils',
  'sworn', 'elected', 'restores', 'acquitted', 'bail granted', 'reform', 'expands', 'support', 'unanimously',
  'जीत', 'उद्घाटन', 'मंजूरी', 'शुभारंभ', 'स्वागत', 'सफलता', 'राहत', 'विकास', 'शपथ', 'सम्मान',
  'வெற்றி', 'தொடக்கம்', 'ஒப்புதல்', 'வரவேற்பு', 'জয়', 'উদ্বোধন', 'অনুমোদন', 'স্বাগত'];

/** Tone of the reported event (not a judgement of any person or party). */
export function heuristicSentiment(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  const neg = SENT_NEG.filter((k) => has(t, k)).length;
  const pos = SENT_POS.filter((k) => has(t, k)).length;
  if (neg > pos) return 'negative';
  if (pos > neg) return 'positive';
  return 'neutral';
}

// India scope: a story must carry a clear Indian political signal. Ambiguous words ("congress", "parliament",
// "supreme court", "president") do not count on their own, so US/UK/world politics is excluded.
const INDIA_SIGNALS = [
  'india', 'indian', 'indians', 'bharat', 'new delhi', 'delhi', 'lok sabha', 'rajya sabha', 'vidhan sabha', 'vidhan parishad',
  'niti aayog', 'election commission of india', 'eci', 'cbi', 'enforcement directorate', 'lokayukta', 'panchayat', 'zila parishad',
  'chief minister', 'deputy chief minister', 'mla', 'mlas', 'mlc', 'union minister', 'union cabinet', 'union government',
  'centre', "centre's", 'modi', 'pm modi', 'rahul gandhi', 'sonia gandhi', 'priyanka gandhi', 'kharge', 'amit shah', 'nadda', 'yogi adityanath',
  'kejriwal', 'mamata', 'stalin', 'naidu', 'owaisi', 'fadnavis', 'shinde', 'sharad pawar', 'ajit pawar', 'thackeray', 'nitish', 'tejashwi',
  'siddaramaiah', 'shivakumar', 'revanth reddy', 'jaishankar', 'rajnath', 'sitharaman', 'tharoor', 'omar abdullah', 'mehbooba', 'hemant soren',
  'bhagwant mann', 'himanta', 'vijayan', 'akhilesh', 'mayawati', 'chandrababu', 'jagan', 'kcr', 'pawan kalyan', 'kumaraswamy', 'dhami',
  'nda', 'upa', 'india bloc', 'rss', 'sangh parivar', 'rupee', 'aadhaar', 'gst council',
  'भारत', 'भारतीय', 'केंद्र', 'मोदी', 'लोकसभा', 'राज्यसभा', 'विधानसभा', 'मुख्यमंत्री', 'भाजपा', 'बीजेपी', 'कांग्रेस', 'दिल्ली', 'सपा', 'बसपा',
  'இந்திய', 'தமிழ்நாடு', 'தமிழக', 'முதல்வர்', 'திமுக', 'அதிமுக', 'பாஜக', 'சென்னை', 'சட்டமன்ற', 'சட்டப்பேரவை',
  'ভারত', 'পশ্চিমবঙ্গ', 'কলকাতা', 'তৃণমূল', 'বিজেপি', 'মুখ্যমন্ত্রী', 'বিধানসভা',
];
const INDIA_PARTY_CODES = ['BJP', 'AAP', 'TMC', 'DMK', 'AIADMK', 'TVK', 'SP', 'BSP', 'CPI(M)', 'Shiv Sena', 'NCP', 'JD(U)', 'RJD', 'TDP', 'YSRCP', 'BRS', 'BJD', 'JMM', 'NC', 'PDP'];

/** True when the text clearly concerns India (states, Indian parties, leaders, institutions). */
export function isIndiaRelated(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  if (INDIA_SIGNALS.some((k) => has(t, k))) return true;
  if (extractStates(t).length) return true;
  return extractParties(t).some((p) => INDIA_PARTY_CODES.includes(p));
}

export function heuristicUrgency(title) {
  return /\b(breaking|just in|live updates?)\b|ब्रेकिंग|बड़ी खबर|பிரேக்கிங்|ব্রেকিং/i.test(String(title)) ? 'breaking' : 'routine';
}

const LANG_NAMES = { kn: 'Kannada', ml: 'Malayalam', gu: 'Gujarati', te: 'Telugu', mr: 'Marathi', or: 'Odia', pa: 'Punjabi', ur: 'Urdu', as: 'Assamese', en: 'English', hi: 'Hindi', ta: 'Tamil', bn: 'Bengali' };
export const languageName = (l) => LANG_NAMES[l] || l;

/** Fallback enrichment (no LLM): headline-and-link only, honest about missing translation. */
export function fallbackEnrichment(article, feedName) {
  const text = `${article.title} ${article.description || ''}`;
  const isEn = article.language === 'en';
  const rel = heuristicRelevance({ ...article, beat: article.beat });
  return {
    politics_relevance: rel.score,
    headline_en: article.title.slice(0, 160),
    summary_en: isEn
      ? `${feedName} reports this development. An AI summary is unavailable; see the publisher link for details.`
      : `${languageName(article.language)}-language report from ${feedName}. English translation is pending; the original headline is shown.`,
    entities: { people: [], parties: extractParties(text), organizations: [], locations: [] },
    states: extractStates(text),
    topics: heuristicTopics(text),
    urgency: heuristicUrgency(article.title),
    event_at: null,
    why_it_matters: 'Unknown — automated analysis unavailable for this item.',
    claim_type: 'mixed',
    sensitivity: heuristicSensitivity(text),
    wire_agency: detectWireAgency(article),
    sentiment: heuristicSentiment(article.title),
    translation_pending: !isEn,
  };
}

export const _test = { normalizeText };

// ── Judging stories with the AI switched off ──
const FOREIGN = ['ट्रम्प', 'ट्रंप', 'अमेरिका', 'అమెరికా', 'ట్రంప్', 'ಟ್ರಂಪ್', 'ಅಮೆರಿಕ', 'ട്രംപ്', 'അമേരിക്ക', 'ટ્રમ્પ', 'અમેરિકા', 'ਟਰੰਪ', 'ਅਮਰੀਕਾ', 'ଟ୍ରମ୍ପ', 'ଆମେରିକା', 'ট্ৰাম্প', 'আমেৰিকা', 'ٹرمپ', 'امریک', 'اسرائیل', 'ایران'];
const HOME = ['भारत', 'मोदी', 'భారత', 'మోదీ', 'మోడీ', 'ಭಾರತ', 'ಮೋದಿ', 'ഇന്ത്യ', 'മോദി', 'ભારત', 'મોદી', 'ਭਾਰਤ', 'ਪੰਜਾਬ', 'ਮੋਦੀ', 'ଭାରତ', 'ମୋଦି', 'ମୋଦୀ', 'ভাৰত', 'মোদী', 'ہندوستان', 'بھارت', 'مودی'];
/** A regional-language headline about another country's politics, with no Indian word in it. */
export const isForeignRegional = (title) => { const t = String(title || ''); return FOREIGN.some((w) => t.includes(w)) && !HOME.some((w) => t.includes(w)); };

const INTL_POLITICAL = ['top court', 'court', 'diplomat', 'diplomacy', 'diplomatic', 'ties', 'relations', 'talks', 'border', 'troops', 'military', 'army', 'navy',
  'envoy', 'ambassador', 'visa', 'extradition', 'extradite', 'treaty', 'pact', 'trade deal', 'tariffs', 'kashmir', 'muslims', 'muslim', 'minorities', 'hindu nationalist', 'activist', 'activists',
  'crackdown', 'farmers', 'strike', 'clashes', 'militants', 'missile', 'nuclear', 'leader', 'leaders', 'premier', 'ruling', 'democracy', 'citizenship', 'caste', 'law', 'laws', 'ban', 'bans', 'warns', 'accuses', 'spy',
  'lawmaker', 'lawmakers', 'drone', 'drones', 'airspace', 'naval', 'pakistan', 'bangladesh', 'bangladeshi', 'china', 'canada', 'israel', 'iran', 'modi', 'hasina', 'foreigners', 'intelligence', 'political', 'politics', 'mandates', 'state'];
/** Foreign-media headline about India that reads as politics, diplomacy, security or law. */
export const isIntlPolitical = (title) => { const t = ` ${String(title || '').toLowerCase()} `; return isIndiaRelated(t) && INTL_POLITICAL.some((k) => has(t, k)); };
