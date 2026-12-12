/**
 * Interface text for the learning profile, in English, Bengali and Hindi.
 * Test items and report text come from the API already in the chosen language; this file holds only the screens around them.
 * Bengali and Hindi are drafts until a native speaker reviews them.
 */
export type Lang = 'en' | 'bn' | 'hi';
type T = Record<Lang, string>;
const t = (en: string, bn: string, hi: string): T => ({ en, bn, hi });

export const LANG_NAMES: Record<Lang, string> = { en: 'English', bn: 'বাংলা', hi: 'हिन्दी' };
export const LANG_TAGS: Record<Lang, string> = { en: 'en-IN', bn: 'bn-IN', hi: 'hi-IN' };

export const ui = {
  // Shell
  title: t('Learning profile', 'লার্নিং প্রোফাইল', 'लर्निंग प्रोफ़ाइल'),
  signOut: t('Sign out', 'সাইন আউট', 'साइन आउट'),
  saveExit: t('Save and exit', 'সেভ করে বেরোন', 'सेव करके बाहर जाएँ'),
  language: t('Language', 'ভাষা', 'भाषा'),
  draftLanguage: t(
    'This translation is new. If a sentence is unclear, switch to English for that question.',
    'এই অনুবাদটি নতুন। কোনো বাক্য অস্পষ্ট লাগলে সেই প্রশ্নের জন্য ইংরেজিতে বদলে নিন।',
    'यह अनुवाद नया है। कोई वाक्य साफ़ न लगे तो उस प्रश्न के लिए अंग्रेज़ी चुन लें।',
  ),
  stepWelcome: t('Welcome', 'স্বাগত', 'स्वागत'),
  stepAbout: t('About you', 'আপনার কথা', 'आपके बारे में'),
  stepPartOne: t('Part 1', 'পর্ব ১', 'भाग 1'),
  stepFirstLook: t('First look', 'প্রথম ঝলক', 'पहली झलक'),
  stepPartTwo: t('Part 2', 'পর্ব ২', 'भाग 2'),
  retry: t('Try again', 'আবার চেষ্টা করুন', 'फिर कोशिश करें'),
  loadError: t('We could not load your learning profile.', 'আপনার লার্নিং প্রোফাইল লোড করা যায়নি।', 'आपकी लर्निंग प्रोफ़ाइल लोड नहीं हो सकी।'),

  // Welcome and consent
  welcomeKicker: t('Before you start learning', 'শেখা শুরু করার আগে', 'सीखना शुरू करने से पहले'),
  welcomeTitle: t('Let’s get to know how you learn', 'চলুন জেনে নিই আপনি কীভাবে শেখেন', 'आइए जानें कि आप कैसे सीखते हैं'),
  welcomeLead: t(
    'Answer short questions about how you work, study and think. Adhyayaan uses your answers to explain things in a way that suits you, pace your tasks, and suggest paths that fit your interests.',
    'আপনি কীভাবে কাজ করেন, পড়েন ও ভাবেন, সে সম্পর্কে ছোট ছোট প্রশ্নের উত্তর দিন। অধ্যয়ন আপনার উত্তর দেখে আপনার উপযোগী করে বোঝাবে, কাজের গতি ঠিক করবে এবং আপনার আগ্রহ অনুযায়ী পথ সাজেস্ট করবে।',
    'आप कैसे काम करते, पढ़ते और सोचते हैं, इस बारे में छोटे प्रश्नों के उत्तर दें। अध्ययन आपके उत्तरों से आपके हिसाब से समझाएगा, काम की गति तय करेगा और आपकी रुचि के अनुसार रास्ते सुझाएगा।',
  ),
  noRightAnswers: t('No right or wrong answers', 'কোনো উত্তর ঠিক বা ভুল নয়', 'कोई उत्तर सही या गलत नहीं'),
  noRightAnswersSub: t('Answer as you are now, not as you think you should be.', 'আপনি এখন যেমন, তেমনই উত্তর দিন; যেমন হওয়া উচিত মনে করেন তেমন নয়।', 'आप अभी जैसे हैं वैसे उत्तर दें, जैसा होना चाहिए वैसा नहीं।'),
  saved: t('Saved as you go', 'চলতে চলতেই সেভ হয়', 'साथ-साथ सेव होता है'),
  savedSub: t('Stop any time and pick up where you left off.', 'যেকোনো সময় থামুন, পরে সেখান থেকেই শুরু করুন।', 'कभी भी रुकें और वहीं से फिर शुरू करें।'),
  whoSees: t('Who sees what', 'কে কী দেখতে পায়', 'कौन क्या देखता है'),
  whoSeesYou: t('You see your full profile.', 'আপনি আপনার পুরো প্রোফাইল দেখতে পাবেন।', 'आप अपनी पूरी प्रोफ़ाइल देखेंगे।'),
  whoSeesGuide: t('Your internship guide sees a short summary of how best to support you. They never see your answers or scores.', 'আপনার ইন্টার্নশিপ গাইড শুধু একটা ছোট সারাংশ দেখবেন: কীভাবে আপনাকে সবচেয়ে ভালো সাহায্য করা যায়। আপনার উত্তর বা স্কোর তাঁরা দেখবেন না।', 'आपके इंटर्नशिप गाइड को सिर्फ़ एक छोटा सारांश दिखेगा कि आपकी सबसे अच्छी मदद कैसे करें। वे आपके उत्तर या स्कोर कभी नहीं देखेंगे।'),
  whoSeesAi: t('Adhyayaan’s AI tools use the profile to adapt how they teach you. It is never used to grade, rank or judge you.', 'অধ্যয়নের AI টুল প্রোফাইল দেখে পড়ানোর ধরন বদলায়। এটি কখনো আপনাকে নম্বর দিতে, র‍্যাঙ্ক করতে বা বিচার করতে ব্যবহার হয় না।', 'अध्ययन के AI टूल प्रोफ़ाइल से पढ़ाने का तरीका बदलते हैं। इसका इस्तेमाल कभी आपको अंक देने, रैंक करने या आँकने के लिए नहीं होता।'),
  whoSeesAdmin: t('Platform admins can see it to support you and to improve the test.', 'প্ল্যাটফর্ম অ্যাডমিনরা আপনাকে সাহায্য করতে ও পরীক্ষাটি উন্নত করতে এটি দেখতে পারেন।', 'प्लैटफ़ॉर्म एडमिन आपकी मदद और टेस्ट सुधारने के लिए इसे देख सकते हैं।'),
  notExam: t('This is not an exam or a diagnosis. It describes habits and preferences, which can change.', 'এটি পরীক্ষা বা রোগনির্ণয় নয়। এটি অভ্যাস ও পছন্দের বর্ণনা, যা বদলাতে পারে।', 'यह परीक्षा या निदान नहीं है। यह आदतों और पसंद का वर्णन है, जो बदल सकती हैं।'),
  consentLabel: t(
    'I agree that Adhyayaan can store my answers and use my learning profile as described above.',
    'আমি সম্মতি দিচ্ছি যে অধ্যয়ন আমার উত্তর সংরক্ষণ করতে এবং উপরে বর্ণিত উপায়ে আমার লার্নিং প্রোফাইল ব্যবহার করতে পারে।',
    'मैं सहमत हूँ कि अध्ययन मेरे उत्तर सहेज सकता है और ऊपर बताए अनुसार मेरी लर्निंग प्रोफ़ाइल का उपयोग कर सकता है।',
  ),
  begin: t('Agree and continue', 'সম্মতি দিয়ে এগোন', 'सहमत होकर आगे बढ़ें'),
  chooseLanguage: t('Choose the language for the questions', 'প্রশ্নের ভাষা বেছে নিন', 'प्रश्नों की भाषा चुनें'),
  inside: t('What the assessment includes', 'অ্যাসেসমেন্টে যা যা আছে', 'असेसमेंट में क्या-क्या है'),
  totals: t('{q} questions · about {m} minutes in all', 'মোট {q}টি প্রশ্ন · সব মিলিয়ে প্রায় {m} মিনিট', 'कुल {q} प्रश्न · कुल मिलाकर लगभग {m} मिनट'),
  aboutYouSub: t('{n} quick questions about your studies, goals and device', 'আপনার পড়াশোনা, লক্ষ্য ও ডিভাইস নিয়ে {n}টি ছোট প্রশ্ন', 'आपकी पढ़ाई, लक्ष्य और डिवाइस के बारे में {n} छोटे प्रश्न'),
  now: t('Now', 'এখন', 'अभी'),
  withinDays: t('Within {n} days', '{n} দিনের মধ্যে', '{n} दिनों के भीतर'),
  questionsN: t('{n} questions', '{n}টি প্রশ্ন', '{n} प्रश्न'),
  aboutMin: t('about {n} min', 'প্রায় {n} মিনিট', 'लगभग {n} मिनट'),
  timer: t('{n}-minute timer', '{n} মিনিটের টাইমার', '{n} मिनट का टाइमर'),
  howYouThink: t('How you think', 'আপনি কীভাবে ভাবেন', 'आप कैसे सोचते हैं'),
  whatYouEnjoy: t('What you enjoy', 'আপনার কী ভালো লাগে', 'आपको क्या पसंद है'),
  workScenarios: t('Work scenarios', 'কাজের পরিস্থিতি', 'काम की स्थितियाँ'),
  skipNow: t('Skip for now, I’ll take it later', 'এখন থাক, পরে দেব', 'अभी छोड़ें, बाद में दूँगा/दूँगी'),
  skipNote: t(
    'You can use Adhyayaan in the meantime. We will remind you each time you sign in and once a day until you finish part 1.',
    'এর মধ্যে আপনি অধ্যয়ন ব্যবহার করতে পারবেন। পর্ব ১ শেষ না হওয়া পর্যন্ত প্রতিবার সাইন ইন করলে এবং দিনে একবার আমরা মনে করিয়ে দেব।',
    'इस बीच आप अध्ययन का उपयोग कर सकते हैं। भाग 1 पूरा होने तक हर बार साइन इन करने पर और दिन में एक बार हम याद दिलाएँगे।',
  ),

  // About you
  aboutTitle: t('A little about you', 'আপনার সম্পর্কে একটু', 'आपके बारे में थोड़ा'),
  aboutLead: t('This helps Adhyayaan fit your study plan around your time, goals and device.', 'এতে অধ্যয়ন আপনার সময়, লক্ষ্য ও ডিভাইস অনুযায়ী পড়ার পরিকল্পনা সাজাতে পারবে।', 'इससे अध्ययन आपके समय, लक्ष्य और डिवाइस के हिसाब से पढ़ाई की योजना बना पाएगा।'),
  fromSignup: t('From your sign-up', 'সাইন-আপ থেকে', 'साइन-अप से'),
  college: t('College', 'কলেজ', 'कॉलेज'),
  discipline: t('Subject', 'বিষয়', 'विषय'),
  editInProfile: t('Change these on your profile page.', 'এগুলো প্রোফাইল পাতায় বদলাতে পারবেন।', 'इन्हें प्रोफ़ाइल पेज पर बदलें।'),
  pickAll: t('Choose all that apply', 'যতগুলো খাটে সব বেছে নিন', 'जितने लागू हों सब चुनें'),
  continue: t('Continue', 'এগিয়ে যান', 'आगे बढ़ें'),
  back: t('Back', 'পিছনে', 'पीछे'),
  answerAll: t('Answer each question to continue.', 'এগোতে প্রতিটি প্রশ্নের উত্তর দিন।', 'आगे बढ़ने के लिए हर प्रश्न का उत्तर दें।'),

  // Runner
  partOf: t('Section {n} of {total}', 'বিভাগ {n} / {total}', 'खंड {n} / {total}'),
  minutes: t('about {n} min', 'প্রায় {n} মিনিট', 'लगभग {n} मिनट'),
  questions: t('{n} questions', '{n}টি প্রশ্ন', '{n} प्रश्न'),
  startSection: t('Start this section', 'এই বিভাগ শুরু করুন', 'यह खंड शुरू करें'),
  next: t('Next', 'পরের', 'अगला'),
  finishSection: t('Finish section', 'বিভাগ শেষ করুন', 'खंड पूरा करें'),
  keyboardHint: t('Tip: press 1–5 to answer, Enter for next.', 'টিপ: উত্তর দিতে ১–৫ চাপুন, পরেরটিতে যেতে Enter।', 'टिप: उत्तर के लिए 1–5 दबाएँ, आगे के लिए Enter।'),
  keyboardHintChoice: t('Tip: press A–D to answer, Enter for next.', 'টিপ: উত্তর দিতে A–D চাপুন, পরেরটিতে যেতে Enter।', 'टिप: उत्तर के लिए A–D दबाएँ, आगे के लिए Enter।'),
  saving: t('Saving…', 'সেভ হচ্ছে…', 'सेव हो रहा है…'),
  allSaved: t('All answers saved', 'সব উত্তর সেভ হয়েছে', 'सभी उत्तर सेव हैं'),
  offline: t('Not saved yet. We will keep trying.', 'এখনও সেভ হয়নি। আমরা চেষ্টা চালিয়ে যাব।', 'अभी सेव नहीं हुआ। हम कोशिश करते रहेंगे।'),
  timeLeft: t('Time left', 'বাকি সময়', 'बचा समय'),
  timeUp: t('Time is up for this section. Unanswered puzzles are left blank, which is fine.', 'এই বিভাগের সময় শেষ। উত্তর না-দেওয়া ধাঁধাগুলো ফাঁকা থাকবে, তাতে অসুবিধা নেই।', 'इस खंड का समय खत्म। बिना उत्तर की पहेलियाँ खाली रहेंगी, कोई बात नहीं।'),
  skipPuzzle: t('Skip', 'বাদ দিন', 'छोड़ें'),
  puzzleNote: t('Work it out in your head or on paper. Skip any you are unsure of; you can come back.', 'মনে মনে বা কাগজে কষে দেখুন। নিশ্চিত না হলে বাদ দিন; পরে ফিরে আসতে পারবেন।', 'मन में या कागज़ पर हल करें। पक्का न हो तो छोड़ दें; बाद में लौट सकते हैं।'),
  unanswered: t('{n} left', '{n}টি বাকি', '{n} बाकी'),
  breakTitle: t('Nice work. Take a breath.', 'দারুণ। একটু শ্বাস নিন।', 'बढ़िया। एक साँस लीजिए।'),
  breakNext: t('Next: {title}', 'এরপর: {title}', 'अगला: {title}'),
  submitting: t('Building your profile…', 'আপনার প্রোফাইল তৈরি হচ্ছে…', 'आपकी प्रोफ़ाइल बन रही है…'),
  submitError: t('We could not finish this part. Your answers are saved; try again.', 'এই পর্ব শেষ করা গেল না। আপনার উত্তর সেভ আছে; আবার চেষ্টা করুন।', 'यह भाग पूरा नहीं हो सका। आपके उत्तर सेव हैं; फिर कोशिश करें।'),
  missing: t('Some questions are not answered yet.', 'কিছু প্রশ্নের উত্তর এখনও বাকি।', 'कुछ प्रश्नों के उत्तर अभी बाकी हैं।'),
  leaveWarning: t('Some answers are not saved yet. Leave anyway?', 'কিছু উত্তর এখনও সেভ হয়নি। তবুও বেরোবেন?', 'कुछ उत्तर अभी सेव नहीं हुए। फिर भी जाएँ?'),

  // First look
  firstLookKicker: t('Part 1 done', 'পর্ব ১ শেষ', 'भाग 1 पूरा'),
  firstLookTitle: t('Here is a first look at you as a learner', 'শিক্ষার্থী হিসেবে আপনার প্রথম ঝলক', 'एक सीखने वाले के रूप में आपकी पहली झलक'),
  firstLookLead: t('Tell us if these sound right. Your answers help us check the profile fits you.', 'এগুলো ঠিক মনে হচ্ছে কি না বলুন। এতে আমরা বুঝব প্রোফাইলটা আপনার সঙ্গে মেলে কি না।', 'बताइए कि ये सही लगते हैं या नहीं। इससे हम जाँच पाएँगे कि प्रोफ़ाइल आप पर ठीक बैठती है।'),
  soundsLikeYou: t('Does this sound like you?', 'এটা কি আপনার মতো?', 'क्या यह आपके जैसा है?'),
  howWeAdapt: t('How Adhyayaan will adapt', 'অধ্যয়ন কীভাবে মানিয়ে নেবে', 'अध्ययन कैसे ढलेगा'),
  partTwoNext: t('Part 2 unlocks now', 'পর্ব ২ এখন খোলা', 'भाग 2 अब खुला है'),
  partTwoNextSub: t('Interests, puzzles and real situations. About {n} minutes. Do it any time before {date}.', 'আগ্রহ, ধাঁধা আর বাস্তব পরিস্থিতি। প্রায় {n} মিনিট। {date}-এর আগে যেকোনো সময় করুন।', 'रुचियाँ, पहेलियाँ और असल स्थितियाँ। लगभग {n} मिनट। {date} से पहले कभी भी करें।'),
  startPartTwo: t('Start part 2 now', 'পর্ব ২ এখনই শুরু করুন', 'भाग 2 अभी शुरू करें'),
  later: t('Go to my dashboard', 'আমার ড্যাশবোর্ডে যান', 'मेरे डैशबोर्ड पर जाएँ'),
  qualityRetake: t(
    'Some answers looked rushed, so we will not use this profile to adapt your learning yet. You can retake part 1 from your profile page.',
    'কিছু উত্তর তাড়াহুড়োয় দেওয়া মনে হয়েছে, তাই এখনই এই প্রোফাইল দিয়ে আপনার শেখা মানিয়ে নেওয়া হবে না। প্রোফাইল পাতা থেকে পর্ব ১ আবার দিতে পারেন।',
    'कुछ उत्तर जल्दबाज़ी में लगे, इसलिए अभी इस प्रोफ़ाइल से आपकी पढ़ाई नहीं ढाली जाएगी। प्रोफ़ाइल पेज से भाग 1 फिर दे सकते हैं।',
  ),
  qualityRetakeTwo: t(
    'Some part 2 answers looked rushed, so we are not using them to adapt your learning. You can retake part 2 for a fuller profile.',
    'পর্ব ২-এর কিছু উত্তর তাড়াহুড়োয় দেওয়া মনে হয়েছে, তাই সেগুলো দিয়ে আপনার শেখা মানিয়ে নেওয়া হচ্ছে না। আরও পূর্ণ প্রোফাইলের জন্য পর্ব ২ আবার দিতে পারেন।',
    'भाग 2 के कुछ उत्तर जल्दबाज़ी में लगे, इसलिए उनसे आपकी पढ़ाई नहीं ढाली जा रही। पूरी प्रोफ़ाइल के लिए भाग 2 फिर दे सकते हैं।',
  ),
  retakePart: t('Retake this part', 'এই পর্ব আবার দিন', 'यह भाग फिर दें'),

  // Report
  reportTitle: t('Your learning profile', 'আপনার লার্নিং প্রোফাইল', 'आपकी लर्निंग प्रोफ़ाइल'),
  reportLead: t('A snapshot of how you work and learn right now. It is not a grade and it can change.', 'এখন আপনি কীভাবে কাজ করেন ও শেখেন তার একটা ছবি। এটা নম্বর নয়, বদলাতেও পারে।', 'आप अभी कैसे काम करते और सीखते हैं, इसकी एक झलक। यह अंक नहीं है और बदल सकती है।'),
  howYouWork: t('How you work', 'আপনি কীভাবে কাজ করেন', 'आप कैसे काम करते हैं'),
  howYouLearn: t('How you learn', 'আপনি কীভাবে শেখেন', 'आप कैसे सीखते हैं'),
  interests: t('Work you enjoy', 'যে কাজ আপনার ভালো লাগে', 'जो काम आपको पसंद है'),
  interestsBroad: t('Your interests are spread fairly evenly. That is common, and it leaves many paths open.', 'আপনার আগ্রহ মোটামুটি সমানভাবে ছড়ানো। এটা সাধারণ, এবং এতে অনেক পথ খোলা থাকে।', 'आपकी रुचियाँ लगभग बराबर फैली हैं। यह आम है और इससे कई रास्ते खुले रहते हैं।'),
  reasoning: t('Patterns and logic', 'প্যাটার্ন ও যুক্তি', 'पैटर्न और तर्क'),
  solved: t('{c} of {t} solved', '{t}টির মধ্যে {c}টি সমাধান', '{t} में से {c} हल'),
  lower: t('Lower', 'কম', 'कम'),
  typical: t('Middle', 'মাঝামাঝি', 'मध्यम'),
  higher: t('Higher', 'বেশি', 'ज़्यादा'),
  scaleNote: t('Compared with the middle of the scale, not with other students.', 'স্কেলের মাঝামাঝির সঙ্গে তুলনা, অন্য ছাত্রছাত্রীদের সঙ্গে নয়।', 'स्केल के बीच से तुलना, दूसरे छात्रों से नहीं।'),
  partTwoPending: t('Part 2 adds your interests and puzzle results.', 'পর্ব ২ যোগ করবে আপনার আগ্রহ ও ধাঁধার ফল।', 'भाग 2 आपकी रुचियाँ और पहेलियों के नतीजे जोड़ेगा।'),
  dueBy: t('Due by {date}', '{date}-এর মধ্যে', '{date} तक'),
  overdue: t('Overdue since {date}', '{date} থেকে বাকি', '{date} से बाकी'),
  continuePart: t('Continue part {n}', 'পর্ব {n} চালিয়ে যান', 'भाग {n} जारी रखें'),
  startPart: t('Start part {n}', 'পর্ব {n} শুরু করুন', 'भाग {n} शुरू करें'),
  completedOn: t('Completed {date}', '{date}-এ সম্পূর্ণ', '{date} को पूरा'),
  privacyNote: t('Your guide sees only a short support summary. Your answers and scores stay private to you and platform admins.', 'আপনার গাইড শুধু একটা ছোট সহায়তা-সারাংশ দেখেন। আপনার উত্তর ও স্কোর শুধু আপনি আর প্ল্যাটফর্ম অ্যাডমিন দেখতে পান।', 'आपके गाइड को सिर्फ़ एक छोटा सहायता सारांश दिखता है। आपके उत्तर और स्कोर सिर्फ़ आप और प्लैटफ़ॉर्म एडमिन देखते हैं।'),
} satisfies Record<string, T>;

export type UiKey = keyof typeof ui;

export function tr(lang: Lang, key: UiKey, vars?: Record<string, string | number>) {
  let s = ui[key][lang] || ui[key].en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Options for the "About you" step. Values match the API. */
type Opt<V extends string> = { value: V; label: T };
const o = <V extends string>(value: V, label: T): Opt<V> => ({ value, label });

export const contextQuestions = {
  yearOfStudy: {
    label: t('Where are you in your studies?', 'আপনি পড়াশোনার কোন পর্যায়ে?', 'आप पढ़ाई के किस चरण में हैं?'),
    multi: false,
    options: [
      o('1', t('1st year', 'প্রথম বর্ষ', 'पहला वर्ष')), o('2', t('2nd year', 'দ্বিতীয় বর্ষ', 'दूसरा वर्ष')),
      o('3', t('3rd year', 'তৃতীয় বর্ষ', 'तीसरा वर्ष')), o('4', t('4th year', 'চতুর্থ বর্ষ', 'चौथा वर्ष')),
      o('pg', t('Postgraduate', 'স্নাতকোত্তর', 'स्नातकोत्तर')), o('graduated', t('Already graduated', 'পাশ করে গেছি', 'पढ़ाई पूरी हो चुकी')),
    ],
  },
  goals: {
    label: t('What are you working towards?', 'আপনার লক্ষ্য কী?', 'आप किस लक्ष्य की ओर बढ़ रहे हैं?'),
    multi: true,
    options: [
      o('job', t('A private-sector job', 'বেসরকারি চাকরি', 'प्राइवेट नौकरी')), o('government', t('A government job or exam', 'সরকারি চাকরি বা পরীক্ষা', 'सरकारी नौकरी या परीक्षा')),
      o('higherStudies', t('Higher studies', 'উচ্চশিক্ষা', 'उच्च शिक्षा')), o('business', t('My own business', 'নিজের ব্যবসা', 'अपना व्यवसाय')),
      o('unsure', t('Not sure yet', 'এখনও ঠিক করিনি', 'अभी तय नहीं')),
    ],
  },
  weeklyHours: {
    label: t('How many hours a week can you give to Adhyayaan?', 'সপ্তাহে কত ঘণ্টা অধ্যয়নে দিতে পারবেন?', 'हफ़्ते में कितने घंटे अध्ययन को दे सकते हैं?'),
    multi: false,
    options: [
      o('lt3', t('Under 3', '৩-এর কম', '3 से कम')), o('3to6', t('3–6', '৩–৬', '3–6')),
      o('6to10', t('6–10', '৬–১০', '6–10')), o('gt10', t('Over 10', '১০-এর বেশি', '10 से ज़्यादा')),
    ],
  },
  device: {
    label: t('What do you mostly study on?', 'বেশিরভাগ সময় কীসে পড়েন?', 'ज़्यादातर किस पर पढ़ते हैं?'),
    multi: false,
    options: [o('phone', t('Phone', 'ফোন', 'फ़ोन')), o('computer', t('Laptop or computer', 'ল্যাপটপ বা কম্পিউটার', 'लैपटॉप या कंप्यूटर')), o('both', t('Both', 'দুটোই', 'दोनों'))],
  },
  connectivity: {
    label: t('How is your internet usually?', 'আপনার ইন্টারনেট সাধারণত কেমন?', 'आपका इंटरनेट आम तौर पर कैसा है?'),
    multi: false,
    options: [o('good', t('Good', 'ভালো', 'अच्छा')), o('patchy', t('Sometimes slow', 'মাঝে মাঝে ধীর', 'कभी-कभी धीमा')), o('poor', t('Often slow or off', 'প্রায়ই ধীর বা বন্ধ', 'अक्सर धीमा या बंद'))],
  },
  learningLanguage: {
    label: t('Which language do you learn best in?', 'কোন ভাষায় আপনি সবচেয়ে ভালো শেখেন?', 'आप किस भाषा में सबसे अच्छा सीखते हैं?'),
    multi: false,
    options: [o('en', t('English', 'ইংরেজি', 'अंग्रेज़ी')), o('bn', t('Bengali', 'বাংলা', 'बांग्ला')), o('hi', t('Hindi', 'হিন্দি', 'हिन्दी'))],
  },
  englishComfort: {
    label: t('How easy is it for you to study in English?', 'ইংরেজিতে পড়া আপনার কাছে কতটা সহজ?', 'अंग्रेज़ी में पढ़ना आपके लिए कितना आसान है?'),
    multi: false,
    options: [o('easy', t('Easy', 'সহজ', 'आसान')), o('some', t('Mostly fine, some difficulty', 'মোটামুটি, একটু অসুবিধা', 'ठीक, थोड़ी दिक्कत')), o('hard', t('Hard', 'কঠিন', 'कठिन'))],
  },
  workExperience: {
    label: t('Any work experience so far?', 'এখন পর্যন্ত কোনো কাজের অভিজ্ঞতা?', 'अब तक कोई काम का अनुभव?'),
    multi: true,
    options: [
      o('none', t('None yet', 'এখনও নেই', 'अभी नहीं')), o('internship', t('Internship', 'ইন্টার্নশিপ', 'इंटर्नशिप')),
      o('partTime', t('Part-time job or tuition', 'পার্ট-টাইম কাজ বা টিউশন', 'पार्ट-टाइम काम या ट्यूशन')), o('family', t('Family business or farm', 'পারিবারিক ব্যবসা বা চাষ', 'पारिवारिक व्यवसाय या खेती')),
      o('volunteer', t('Volunteering', 'স্বেচ্ছাসেবা', 'स्वयंसेवा')),
    ],
  },
  helpWanted: {
    label: t('Where would you like the most help?', 'কোথায় সবচেয়ে বেশি সাহায্য চান?', 'आपको सबसे ज़्यादा मदद कहाँ चाहिए?'),
    multi: true,
    options: [
      o('concepts', t('Understanding concepts', 'ধারণা বোঝা', 'अवधारणाएँ समझना')), o('exams', t('Exams and tests', 'পরীক্ষা', 'परीक्षाएँ')),
      o('projects', t('Projects', 'প্রজেক্ট', 'प्रोजेक्ट')), o('career', t('Career direction', 'কেরিয়ারের দিশা', 'करियर की दिशा')),
      o('communication', t('Speaking and writing', 'বলা ও লেখা', 'बोलना और लिखना')), o('time', t('Managing time', 'সময় সামলানো', 'समय संभालना')),
    ],
  },
} as const;

export type ContextKey = keyof typeof contextQuestions;
export const CONTEXT_ORDER: ContextKey[] = ['yearOfStudy', 'goals', 'weeklyHours', 'device', 'connectivity', 'learningLanguage', 'englishComfort', 'workExperience', 'helpWanted'];

export function fmtDate(iso: string, lang: Lang) {
  return new Date(iso).toLocaleDateString(LANG_TAGS[lang], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}
