/**
 * Student-facing wording for the learning profile report: one line per scale and band, interest types,
 * reasoning bands and the ways Adhyayaan adapts. Bengali and Hindi are draft translations for native review.
 * Wording describes tendencies in the student's own answers, never fixed abilities or labels.
 */
import type { InterestType, ScaleId, Text } from "./learning-profile-v1";

const t = (en: string, bn: string, hi: string): Text => ({ en, bn, hi });
export type Band = "lower" | "typical" | "higher";

export const scaleText: Record<ScaleId, Record<Band, Text>> = {
  extraversion: {
    lower: t("You tend to prefer quieter settings and time to think before you speak.", "আপনি সাধারণত শান্ত পরিবেশ পছন্দ করেন এবং কথা বলার আগে ভাবার সময় নেন।", "आप आमतौर पर शांत माहौल पसंद करते हैं और बोलने से पहले सोचने का समय लेते हैं।"),
    typical: t("You are comfortable both working alone and joining group discussions.", "আপনি একা কাজ করতে এবং দলের আলোচনায় যোগ দিতে, দুটোতেই স্বচ্ছন্দ।", "आप अकेले काम करने और समूह चर्चा में शामिल होने, दोनों में सहज हैं।"),
    higher: t("You tend to get energy from people and enjoy talking ideas through with others.", "আপনি সাধারণত মানুষের সঙ্গে থেকে উদ্যম পান এবং অন্যদের সঙ্গে আলোচনা করতে ভালোবাসেন।", "आपको आमतौर पर लोगों के साथ ऊर्जा मिलती है और दूसरों से विचारों पर बात करना पसंद है।"),
  },
  agreeableness: {
    lower: t("You tend to be direct and focused on the task more than on smoothing things over.", "আপনি সাধারণত সরাসরি কথা বলেন এবং সম্পর্ক মসৃণ রাখার চেয়ে কাজে বেশি মন দেন।", "आप आमतौर पर सीधी बात करते हैं और माहौल सँभालने से ज़्यादा काम पर ध्यान देते हैं।"),
    typical: t("You balance caring about others with getting the task done.", "আপনি অন্যদের প্রতি যত্ন আর কাজ শেষ করা, দুটোর মধ্যে ভারসাম্য রাখেন।", "आप दूसरों की परवाह और काम पूरा करने के बीच संतुलन रखते हैं।"),
    higher: t("You tend to be warm and supportive, and people find you easy to work with.", "আপনি সাধারণত আন্তরিক ও সহায়ক, এবং মানুষ আপনার সঙ্গে সহজে কাজ করতে পারে।", "आप आमतौर पर आत्मीय और मददगार हैं, और लोगों को आपके साथ काम करना आसान लगता है।"),
  },
  conscientiousness: {
    lower: t("You tend to work flexibly. Simple checklists and reminders can help you finish on time.", "আপনি সাধারণত নমনীয়ভাবে কাজ করেন। সহজ চেকলিস্ট ও রিমাইন্ডার সময়ে কাজ শেষ করতে সাহায্য করতে পারে।", "आप आमतौर पर लचीले ढंग से काम करते हैं। आसान चेकलिस्ट और रिमाइंडर समय पर काम पूरा करने में मदद कर सकते हैं।"),
    typical: t("You are organised when it matters and flexible the rest of the time.", "দরকারের সময় আপনি গোছানো থাকেন, বাকি সময় নমনীয়।", "ज़रूरत के समय आप व्यवस्थित रहते हैं और बाकी समय लचीले।"),
    higher: t("You tend to plan ahead, pay attention to detail and follow through.", "আপনি সাধারণত আগে থেকে পরিকল্পনা করেন, খুঁটিনাটি খেয়াল রাখেন এবং কাজ শেষ করেন।", "आप आमतौर पर पहले से योजना बनाते हैं, बारीकियों पर ध्यान देते हैं और काम पूरा करते हैं।"),
  },
  steadiness: {
    lower: t("You tend to feel pressure strongly. Short breaks and small, clear steps can help.", "আপনি সাধারণত চাপ বেশি অনুভব করেন। ছোট বিরতি আর ছোট, স্পষ্ট ধাপ সাহায্য করতে পারে।", "आप आमतौर पर दबाव ज़्यादा महसूस करते हैं। छोटे ब्रेक और छोटे, साफ़ कदम मदद कर सकते हैं।"),
    typical: t("You usually handle day-to-day pressure, with some ups and downs.", "আপনি সাধারণত রোজকার চাপ সামলে নেন, কিছু ওঠানামা থাকে।", "आप आमतौर पर रोज़ का दबाव सँभाल लेते हैं, कुछ उतार-चढ़ाव के साथ।"),
    higher: t("You tend to stay calm and steady, even when things get busy.", "কাজের চাপ বাড়লেও আপনি সাধারণত শান্ত ও স্থির থাকেন।", "काम बढ़ने पर भी आप आमतौर पर शांत और स्थिर रहते हैं।"),
  },
  openness: {
    lower: t("You tend to prefer practical, concrete ideas over abstract ones.", "আপনি সাধারণত বিমূর্ত ভাবনার চেয়ে বাস্তব, নির্দিষ্ট ভাবনা পছন্দ করেন।", "आप आमतौर पर अमूर्त विचारों से ज़्यादा व्यावहारिक, ठोस विचार पसंद करते हैं।"),
    typical: t("You enjoy new ideas when you can see how they are useful.", "নতুন ভাবনা কাজে লাগবে বুঝলে আপনি সেটা উপভোগ করেন।", "जब आपको नए विचार उपयोगी लगते हैं, तो आप उन्हें पसंद करते हैं।"),
    higher: t("You tend to enjoy new ideas, imagination and thinking things through.", "আপনি সাধারণত নতুন ভাবনা, কল্পনা ও গভীরভাবে ভাবতে ভালোবাসেন।", "आपको आमतौर पर नए विचार, कल्पना और गहराई से सोचना पसंद है।"),
  },
  selfEfficacy: {
    lower: t("Hard topics can make you doubt yourself. Small wins will build your confidence.", "কঠিন বিষয়ে আপনি নিজের ওপর সন্দেহ করতে পারেন। ছোট ছোট সাফল্য আত্মবিশ্বাস বাড়াবে।", "कठिन विषय आपको खुद पर शक करा सकते हैं। छोटी-छोटी सफलताएँ आत्मविश्वास बढ़ाएँगी।"),
    typical: t("You feel fairly confident about learning, especially with practice.", "শেখা নিয়ে আপনি মোটামুটি আত্মবিশ্বাসী, বিশেষ করে অনুশীলনের পর।", "सीखने को लेकर आप काफ़ी आत्मविश्वासी हैं, खासकर अभ्यास के बाद।"),
    higher: t("You believe you can learn difficult material, which helps you take on challenges.", "আপনি বিশ্বাস করেন কঠিন বিষয়ও শিখতে পারবেন, যা আপনাকে চ্যালেঞ্জ নিতে সাহায্য করে।", "आपको भरोसा है कि आप कठिन सामग्री सीख सकते हैं, जो चुनौतियाँ लेने में मदद करता है।"),
  },
  curiosity: {
    lower: t("Study feels more like a duty right now. Linking topics to your goals can help.", "এখন পড়াশোনা বেশি কর্তব্যের মতো লাগছে। বিষয়গুলোকে নিজের লক্ষ্যের সঙ্গে জুড়লে সাহায্য হবে।", "अभी पढ़ाई ज़्यादा ज़िम्मेदारी जैसी लगती है। विषयों को अपने लक्ष्यों से जोड़ना मदद करेगा।"),
    typical: t("You find value in what you learn, especially when it is practical.", "যা শেখেন তার মূল্য আপনি বোঝেন, বিশেষ করে তা বাস্তবে কাজে লাগলে।", "आप जो सीखते हैं उसकी अहमियत समझते हैं, खासकर जब वह व्यावहारिक हो।"),
    higher: t("You learn because you want to understand, not only for marks.", "আপনি শুধু নম্বরের জন্য নয়, বোঝার জন্য শেখেন।", "आप सिर्फ़ अंकों के लिए नहीं, समझने के लिए सीखते हैं।"),
  },
  selfMonitoring: {
    lower: t("You may move on before checking you have understood. Quick self-checks will help.", "বুঝেছেন কি না যাচাই না করেই এগিয়ে যেতে পারেন। দ্রুত নিজেকে যাচাই করলে সাহায্য হবে।", "आप समझ जाँचे बिना आगे बढ़ सकते हैं। जल्दी खुद को जाँचना मदद करेगा।"),
    typical: t("You sometimes check your understanding as you study.", "পড়ার সময় আপনি মাঝে মাঝে নিজের বোঝা যাচাই করেন।", "पढ़ते समय आप कभी-कभी अपनी समझ जाँचते हैं।"),
    higher: t("You set goals and regularly check that you have understood.", "আপনি লক্ষ্য ঠিক করেন এবং নিয়মিত যাচাই করেন বুঝেছেন কি না।", "आप लक्ष्य तय करते हैं और नियमित रूप से जाँचते हैं कि आपने समझा या नहीं।"),
  },
  planning: {
    lower: t("Study time tends to slip towards deadlines. A short weekly plan can help.", "পড়ার সময় সাধারণত শেষ সময়ের দিকে সরে যায়। ছোট একটা সাপ্তাহিক পরিকল্পনা সাহায্য করবে।", "पढ़ाई का समय अक्सर आख़िरी समय की ओर खिसक जाता है। छोटी साप्ताहिक योजना मदद करेगी।"),
    typical: t("You plan some of your study time and keep up most weeks.", "আপনি পড়ার কিছুটা সময় পরিকল্পনা করেন এবং বেশিরভাগ সপ্তাহে তাল রাখেন।", "आप पढ़ाई का कुछ समय योजना से करते हैं और ज़्यादातर हफ़्तों में बराबर रहते हैं।"),
    higher: t("You plan your week and keep up with your work.", "আপনি সপ্তাহের পরিকল্পনা করেন এবং কাজে তাল রাখেন।", "आप अपने हफ़्ते की योजना बनाते हैं और काम में बराबर रहते हैं।"),
  },
  persistence: {
    lower: t("Hard or dull tasks can be tough to finish. Breaking them into small steps helps.", "কঠিন বা একঘেয়ে কাজ শেষ করা কষ্টের হতে পারে। ছোট ধাপে ভাগ করলে সুবিধা হয়।", "कठिन या उबाऊ काम पूरे करना मुश्किल हो सकता है। छोटे कदमों में बाँटना मदद करता है।"),
    typical: t("You usually keep going, though very hard tasks can slow you down.", "আপনি সাধারণত চালিয়ে যান, যদিও খুব কঠিন কাজে গতি কমে যেতে পারে।", "आप आमतौर पर जुटे रहते हैं, हालाँकि बहुत कठिन काम आपकी रफ़्तार धीमी कर सकते हैं।"),
    higher: t("You keep going when work gets hard and finish what you start.", "কাজ কঠিন হলেও আপনি চালিয়ে যান এবং যা শুরু করেন তা শেষ করেন।", "काम कठिन होने पर भी आप डटे रहते हैं और जो शुरू करते हैं उसे पूरा करते हैं।"),
  },
  helpSeeking: {
    lower: t("You tend to work things out alone. Asking one clear question early can save time.", "আপনি সাধারণত একা সমাধান করার চেষ্টা করেন। আগেভাগে একটা স্পষ্ট প্রশ্ন করলে সময় বাঁচে।", "आप आमतौर पर अकेले हल निकालते हैं। जल्दी एक साफ़ सवाल पूछना समय बचा सकता है।"),
    typical: t("You ask for help when you really need it.", "সত্যিই দরকার হলে আপনি সাহায্য চান।", "जब सच में ज़रूरत होती है, तब आप मदद माँगते हैं।"),
    higher: t("You ask for help readily and can explain what you need.", "আপনি সহজেই সাহায্য চান এবং কী দরকার তা বুঝিয়ে বলতে পারেন।", "आप आसानी से मदद माँगते हैं और बता सकते हैं कि क्या चाहिए।"),
  },
  examStress: {
    lower: t("Tests do not usually worry you much.", "পরীক্ষা সাধারণত আপনাকে খুব একটা চিন্তায় ফেলে না।", "परीक्षाएँ आमतौर पर आपको ज़्यादा चिंतित नहीं करतीं।"),
    typical: t("You feel some nerves before tests, as most students do.", "বেশিরভাগ ছাত্রছাত্রীর মতো পরীক্ষার আগে আপনারও কিছুটা উদ্বেগ হয়।", "ज़्यादातर विद्यार्थियों की तरह परीक्षा से पहले आपको भी कुछ घबराहट होती है।"),
    higher: t("Tests tend to make you anxious. Practice in low-pressure settings can help.", "পরীক্ষা আপনাকে উদ্বিগ্ন করে তোলে। কম চাপের পরিবেশে অনুশীলন সাহায্য করতে পারে।", "परीक्षाएँ आपको चिंतित करती हैं। कम दबाव वाले माहौल में अभ्यास मदद कर सकता है।"),
  },
};

export const interestText: Record<InterestType, Text> = {
  R: t("Working with tools, equipment, plants or outdoors.", "যন্ত্রপাতি, সরঞ্জাম, গাছপালা নিয়ে বা বাইরে কাজ করা।", "औज़ारों, उपकरणों, पौधों के साथ या बाहर काम करना।"),
  I: t("Asking questions, analysing data and finding out why.", "প্রশ্ন করা, তথ্য বিশ্লেষণ করা এবং কারণ খুঁজে বের করা।", "सवाल पूछना, डेटा का विश्लेषण करना और कारण पता करना।"),
  A: t("Writing, design, media and expressing ideas.", "লেখা, ডিজাইন, মিডিয়া এবং ভাবনা প্রকাশ করা।", "लेखन, डिज़ाइन, मीडिया और विचार व्यक्त करना।"),
  S: t("Teaching, helping and working with people.", "পড়ানো, সাহায্য করা এবং মানুষের সঙ্গে কাজ করা।", "पढ़ाना, मदद करना और लोगों के साथ काम करना।"),
  E: t("Leading, persuading and starting new ventures.", "নেতৃত্ব দেওয়া, রাজি করানো এবং নতুন উদ্যোগ শুরু করা।", "नेतृत्व करना, मनाना और नए काम शुरू करना।"),
  C: t("Organising records, data, money and procedures.", "রেকর্ড, তথ্য, অর্থ ও নিয়মকানুন গুছিয়ে রাখা।", "रिकॉर्ड, डेटा, पैसे और प्रक्रियाओं को व्यवस्थित करना।"),
};

export const reasoningText: Record<"building" | "solid" | "strong", Text> = {
  building: t("Patterns and logic puzzles are an area to build. Practice starts with worked examples.", "প্যাটার্ন ও যুক্তির ধাঁধা এমন জায়গা যেখানে আরও দক্ষতা গড়া যায়। অনুশীলন শুরু হবে সমাধান-করা উদাহরণ দিয়ে।", "पैटर्न और तर्क की पहेलियाँ ऐसा क्षेत्र हैं जिसे मज़बूत किया जा सकता है। अभ्यास हल किए उदाहरणों से शुरू होगा।"),
  solid: t("You solved a good share of the puzzles. Practice will mix examples with new problems.", "আপনি বেশ কিছু ধাঁধা সমাধান করেছেন। অনুশীলনে উদাহরণ আর নতুন সমস্যা মিশিয়ে দেওয়া হবে।", "आपने काफ़ी पहेलियाँ हल कीं। अभ्यास में उदाहरण और नई समस्याएँ मिलाकर दी जाएँगी।"),
  strong: t("You solved most of the puzzles. Practice can start with harder, applied problems.", "আপনি বেশিরভাগ ধাঁধা সমাধান করেছেন। অনুশীলন কঠিন, প্রয়োগমূলক সমস্যা দিয়ে শুরু হতে পারে।", "आपने ज़्यादातर पहेलियाँ हल कीं। अभ्यास कठिन, व्यावहारिक समस्याओं से शुरू हो सकता है।"),
};

/** Shown under "How Adhyayaan will adapt". Keys match AiProfile choices. */
export const adaptText = {
  "scaffolding:step-by-step": t("Explanations start with a worked example and go one step at a time.", "ব্যাখ্যা শুরু হবে একটা সমাধান-করা উদাহরণ দিয়ে এবং এক এক ধাপে এগোবে।", "व्याख्या एक हल किए उदाहरण से शुरू होगी और एक-एक कदम आगे बढ़ेगी।"),
  "scaffolding:balanced": t("Explanations mix a short example with a chance to try it yourself.", "ব্যাখ্যায় ছোট উদাহরণের সঙ্গে নিজে চেষ্টা করার সুযোগ থাকবে।", "व्याख्या में छोटे उदाहरण के साथ खुद आज़माने का मौका होगा।"),
  "scaffolding:challenge": t("You will get applied problems early, with hints only if you ask.", "শুরুতেই প্রয়োগমূলক সমস্যা পাবেন, চাইলে তবেই সংকেত।", "आपको जल्दी व्यावहारिक समस्याएँ मिलेंगी, संकेत सिर्फ़ माँगने पर।"),
  "pace:short-chunks": t("Lessons and tasks come in short pieces with clear next steps.", "পাঠ ও কাজ আসবে ছোট ছোট অংশে, স্পষ্ট পরের ধাপসহ।", "पाठ और काम छोटे हिस्सों में, साफ़ अगले कदम के साथ आएँगे।"),
  "pace:steady": t("Tasks are paced to fit your weekly study time.", "কাজের গতি আপনার সাপ্তাহিক পড়ার সময় অনুযায়ী হবে।", "काम आपकी साप्ताहिक पढ़ाई के समय के हिसाब से होंगे।"),
  "tone:reassuring": t("Feedback is calm and reassuring, with practice before anything that counts.", "প্রতিক্রিয়া হবে শান্ত ও আশ্বস্ত করার মতো, গুরুত্বপূর্ণ কিছুর আগে অনুশীলন থাকবে।", "प्रतिक्रिया शांत और भरोसा देने वाली होगी, किसी अहम चीज़ से पहले अभ्यास होगा।"),
  "tone:encouraging": t("Feedback points out what went well before what to improve.", "প্রতিক্রিয়ায় আগে বলা হবে কী ভালো হয়েছে, তারপর কী উন্নত করা যায়।", "प्रतिक्रिया में पहले बताया जाएगा कि क्या अच्छा रहा, फिर क्या सुधारें।"),
  "tone:direct": t("Feedback is brief and direct.", "প্রতিক্রিয়া হবে সংক্ষিপ্ত ও সরাসরি।", "प्रतिक्रिया छोटी और सीधी होगी।"),
  "structure:checklists": t("You will get short checklists and reminders for each task.", "প্রতিটি কাজের জন্য ছোট চেকলিস্ট ও রিমাইন্ডার পাবেন।", "हर काम के लिए छोटी चेकलिस्ट और रिमाइंडर मिलेंगे।"),
  "hints:proactive": t("Adhya will check in when you seem stuck, so you do not have to ask.", "আপনি আটকে গেলে আদ্যা নিজেই খোঁজ নেবে, আপনাকে জিজ্ঞাসা করতে হবে না।", "अटकने पर आद्या खुद हालचाल पूछेगी, आपको पूछना नहीं पड़ेगा।"),
  "selfcheck:prompts": t("Lessons end with a quick “explain it back” check.", "পাঠের শেষে থাকবে একটা দ্রুত “নিজে বুঝিয়ে বলো” যাচাই।", "पाठ के अंत में एक छोटी “खुद समझाकर बताओ” जाँच होगी।"),
  "examples:interests": t("Examples are drawn from the kinds of work you enjoy.", "উদাহরণ নেওয়া হবে আপনার পছন্দের কাজের ধরন থেকে।", "उदाहरण आपके पसंदीदा काम के प्रकारों से लिए जाएँगे।"),
  "language:simple": t("Explanations use simple English and can switch to your language.", "ব্যাখ্যায় সহজ ইংরেজি থাকবে এবং আপনার ভাষায় বদলানো যাবে।", "व्याख्या सरल अंग्रेज़ी में होगी और आपकी भाषा में बदली जा सकेगी।"),
} satisfies Record<string, Text>;
export type AdaptKey = keyof typeof adaptText;

/** First-look questions after sitting 1: "Does this sound like you?" */
export const fitOptions = [
  t("Yes, that is me", "হ্যাঁ, এটা আমি", "हाँ, यह मैं हूँ"),
  t("Partly", "কিছুটা", "कुछ हद तक"),
  t("Not really", "ঠিক নয়", "ज़्यादा नहीं"),
];
