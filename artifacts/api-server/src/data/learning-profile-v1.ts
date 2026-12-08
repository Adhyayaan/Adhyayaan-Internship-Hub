/**
 * Learning profile item bank, version 1.
 *
 * Sources:
 * - "How you work" uses 30 IPIP Big-Five factor markers (public domain, ipip.ori.org; Goldberg et al., 2006,
 *   J. Research in Personality 40, 84–96). Wording is lightly adapted for Indian college students.
 * - "How you learn", "How you think", "What you enjoy" and the scenarios are written in-house. They follow
 *   self-regulated learning constructs, ICAR-style reasoning formats and Holland's RIASEC interest types,
 *   but reuse no copyrighted items. Their reliability is checked on platform data before norms are set.
 *
 * Bengali and Hindi text is a draft translation. It needs review by native speakers (forward and back
 * translation) before the pilot. `reviewed` records that status per language.
 */

export const LANGS = ["en", "bn", "hi"] as const;
export type Lang = (typeof LANGS)[number];
export type Text = Record<Lang, string>;
const t = (en: string, bn: string, hi: string): Text => ({ en, bn, hi });

export const bankVersion = 1;
export const reviewed: Record<Lang, boolean> = { en: true, bn: false, hi: false };

export type PersonalityScale = "extraversion" | "agreeableness" | "conscientiousness" | "steadiness" | "openness";
export type LearningScale = "selfEfficacy" | "curiosity" | "selfMonitoring" | "planning" | "persistence" | "helpSeeking" | "examStress";
export type InterestType = "R" | "I" | "A" | "S" | "E" | "C";
export type ReasoningSkill = "number" | "letter" | "verbal" | "logic";
export type ScaleId = PersonalityScale | LearningScale;

export type LikertItem = { id: string; kind: "likert"; scale: ScaleId; reverse?: boolean; text: Text };
export type CheckItem = { id: string; kind: "check"; expect: number; text: Text };
export type InterestItem = { id: string; kind: "interest"; type: InterestType; text: Text };
export type ReasoningItem = { id: string; kind: "reasoning"; skill: ReasoningSkill; difficulty: 1 | 2 | 3; text: Text; options: Text[]; correct: number; explanation: Text };
export type ScenarioItem = { id: string; kind: "scenario"; theme: "study" | "team" | "career" | "feedback" | "pressure" | "integrity"; text: Text; options: Text[]; tags: string[] };
export type Item = LikertItem | CheckItem | InterestItem | ReasoningItem | ScenarioItem;

export type ResponseScale = "likeMe" | "interest" | "choice";
export type Part = {
  id: "work" | "learn" | "think" | "enjoy" | "scenarios";
  sitting: 1 | 2;
  title: Text;
  intro: Text;
  responseScale: ResponseScale;
  minutes: number;
  /** Soft limit shown as a timer. Unanswered items count as not answered when it runs out. */
  timeLimitSec?: number;
  /** Items are shuffled per attempt unless the order matters (reasoning runs easy to hard). */
  shuffle: boolean;
  items: Item[];
};

/** Five-point labels, index 0–4. */
export const scaleLabels: Record<Exclude<ResponseScale, "choice">, Text[]> = {
  likeMe: [
    t("Not like me at all", "একদমই আমার মতো নয়", "बिल्कुल मेरे जैसा नहीं"),
    t("Not much like me", "খুব একটা আমার মতো নয়", "ज़्यादा मेरे जैसा नहीं"),
    t("Somewhat like me", "কিছুটা আমার মতো", "कुछ हद तक मेरे जैसा"),
    t("Like me", "আমার মতো", "मेरे जैसा"),
    t("Very much like me", "একদম আমার মতো", "बिल्कुल मेरे जैसा"),
  ],
  interest: [
    t("Strongly dislike", "একদম পছন্দ নয়", "बिल्कुल पसंद नहीं"),
    t("Dislike", "পছন্দ নয়", "पसंद नहीं"),
    t("Not sure", "নিশ্চিত নই", "पक्का नहीं"),
    t("Like", "পছন্দ", "पसंद"),
    t("Strongly like", "খুব পছন্দ", "बहुत पसंद"),
  ],
};

const like = (id: string, scale: ScaleId, text: Text, reverse = false): LikertItem => ({ id, kind: "likert", scale, text, ...(reverse ? { reverse } : {}) });
const enjoy = (id: string, type: InterestType, text: Text): InterestItem => ({ id, kind: "interest", type, text });

const work: Part = {
  id: "work", sitting: 1, responseScale: "likeMe", minutes: 4, shuffle: true,
  title: t("How you work", "আপনি কীভাবে কাজ করেন", "आप कैसे काम करते हैं"),
  intro: t(
    "Read each statement and choose how much it describes you as you generally are now. There are no right or wrong answers.",
    "প্রতিটি বাক্য পড়ুন এবং বেছে নিন এটি এখন সাধারণভাবে আপনাকে কতটা বর্ণনা করে। কোনো উত্তর ঠিক বা ভুল নয়।",
    "हर वाक्य पढ़ें और चुनें कि यह आम तौर पर अभी आपको कितना बताता है। कोई उत्तर सही या गलत नहीं है।",
  ),
  items: [
    like("p-e1", "extraversion", t("I feel comfortable around people.", "মানুষের মধ্যে আমি স্বচ্ছন্দ বোধ করি।", "लोगों के बीच मैं सहज महसूस करता/करती हूँ।")),
    like("p-e2", "extraversion", t("I start conversations.", "আমি নিজে থেকে কথা শুরু করি।", "मैं खुद बातचीत शुरू करता/करती हूँ।")),
    like("p-e3", "extraversion", t("I talk to a lot of different people at gatherings.", "অনুষ্ঠানে আমি অনেক আলাদা আলাদা মানুষের সঙ্গে কথা বলি।", "समारोहों में मैं कई अलग-अलग लोगों से बात करता/करती हूँ।")),
    like("p-e4", "extraversion", t("I don't talk a lot.", "আমি বেশি কথা বলি না।", "मैं ज़्यादा बात नहीं करता/करती।"), true),
    like("p-e5", "extraversion", t("I keep in the background.", "আমি সাধারণত আড়ালে থাকি।", "मैं आमतौर पर पीछे रहता/रहती हूँ।"), true),
    like("p-e6", "extraversion", t("I am quiet around strangers.", "অচেনা মানুষের সামনে আমি চুপচাপ থাকি।", "अजनबियों के सामने मैं चुप रहता/रहती हूँ।"), true),

    like("p-a1", "agreeableness", t("I am interested in people.", "মানুষের প্রতি আমার আগ্রহ আছে।", "मुझे लोगों में रुचि है।")),
    like("p-a2", "agreeableness", t("I feel for others when they are upset.", "কেউ মন খারাপ করলে আমি তার কষ্ট অনুভব করি।", "कोई परेशान हो तो मैं उसकी भावना समझता/समझती हूँ।")),
    like("p-a3", "agreeableness", t("I take time out for others.", "অন্যদের জন্য আমি সময় বের করি।", "मैं दूसरों के लिए समय निकालता/निकालती हूँ।")),
    like("p-a4", "agreeableness", t("I make people feel at ease.", "আমি মানুষকে স্বস্তি দিই।", "मैं लोगों को सहज महसूस कराता/कराती हूँ।")),
    like("p-a5", "agreeableness", t("I feel little concern for others.", "অন্যদের নিয়ে আমি খুব একটা ভাবি না।", "मुझे दूसरों की ज़्यादा परवाह नहीं होती।"), true),
    like("p-a6", "agreeableness", t("I am not interested in other people's problems.", "অন্যদের সমস্যায় আমার আগ্রহ নেই।", "मुझे दूसरों की समस्याओं में रुचि नहीं है।"), true),

    like("p-c1", "conscientiousness", t("I am always prepared.", "আমি সবসময় প্রস্তুত থাকি।", "मैं हमेशा तैयार रहता/रहती हूँ।")),
    like("p-c2", "conscientiousness", t("I pay attention to details.", "আমি খুঁটিনাটির দিকে নজর দিই।", "मैं छोटी-छोटी बातों पर ध्यान देता/देती हूँ।")),
    like("p-c3", "conscientiousness", t("I get tasks done right away.", "আমি কাজ সঙ্গে সঙ্গে শেষ করি।", "मैं काम तुरंत पूरा करता/करती हूँ।")),
    like("p-c4", "conscientiousness", t("I follow a schedule.", "আমি একটা রুটিন মেনে চলি।", "मैं एक समय-सारिणी का पालन करता/करती हूँ।")),
    like("p-c5", "conscientiousness", t("I leave my belongings around.", "আমি জিনিসপত্র এদিক-ওদিক ফেলে রাখি।", "मैं अपना सामान इधर-उधर छोड़ देता/देती हूँ।"), true),
    like("p-c6", "conscientiousness", t("I make a mess of things.", "আমি কাজ গুলিয়ে ফেলি।", "मैं चीज़ें बिगाड़ देता/देती हूँ।"), true),

    like("p-s1", "steadiness", t("I am relaxed most of the time.", "বেশিরভাগ সময় আমি শান্ত থাকি।", "ज़्यादातर समय मैं शांत रहता/रहती हूँ।")),
    like("p-s2", "steadiness", t("I seldom feel low.", "আমার কমই মন খারাপ হয়।", "मेरा मन कम ही उदास होता है।")),
    like("p-s3", "steadiness", t("I get stressed out easily.", "আমি সহজেই চাপে পড়ে যাই।", "मैं जल्दी तनाव में आ जाता/जाती हूँ।"), true),
    like("p-s4", "steadiness", t("I worry about things.", "আমি নানা বিষয়ে দুশ্চিন্তা করি।", "मैं बातों को लेकर चिंता करता/करती हूँ।"), true),
    like("p-s5", "steadiness", t("I get upset easily.", "আমি সহজেই বিচলিত হই।", "मैं जल्दी परेशान हो जाता/जाती हूँ।"), true),
    like("p-s6", "steadiness", t("My mood changes a lot.", "আমার মেজাজ ঘন ঘন বদলায়।", "मेरा मूड बार-बार बदलता है।"), true),

    like("p-o1", "openness", t("I have a vivid imagination.", "আমার কল্পনাশক্তি প্রখর।", "मेरी कल्पनाशक्ति तेज़ है।")),
    like("p-o2", "openness", t("I have excellent ideas.", "আমার মাথায় ভালো ভালো ভাবনা আসে।", "मेरे पास बढ़िया विचार आते हैं।")),
    like("p-o3", "openness", t("I am quick to understand things.", "আমি দ্রুত জিনিস বুঝে ফেলি।", "मैं चीज़ें जल्दी समझ लेता/लेती हूँ।")),
    like("p-o4", "openness", t("I spend time reflecting on things.", "আমি বিভিন্ন বিষয় নিয়ে ভেবে সময় কাটাই।", "मैं चीज़ों पर सोचने में समय लगाता/लगाती हूँ।")),
    like("p-o5", "openness", t("I have difficulty understanding abstract ideas.", "বিমূর্ত ধারণা বুঝতে আমার অসুবিধা হয়।", "अमूर्त विचारों को समझने में मुझे कठिनाई होती है।"), true),
    like("p-o6", "openness", t("I am not interested in abstract ideas.", "বিমূর্ত ধারণায় আমার আগ্রহ নেই।", "मुझे अमूर्त विचारों में रुचि नहीं है।"), true),

    { id: "p-check", kind: "check", expect: 4, text: t(
      "To show you are reading carefully, choose “Very much like me” for this statement.",
      "আপনি মন দিয়ে পড়ছেন তা দেখাতে এই বাক্যের জন্য “একদম আমার মতো” বেছে নিন।",
      "यह दिखाने के लिए कि आप ध्यान से पढ़ रहे हैं, इस वाक्य के लिए “बिल्कुल मेरे जैसा” चुनें।",
    ) },
  ],
};

const learn: Part = {
  id: "learn", sitting: 1, responseScale: "likeMe", minutes: 4, shuffle: true,
  title: t("How you learn", "আপনি কীভাবে শেখেন", "आप कैसे सीखते हैं"),
  intro: t(
    "These statements are about studying and your course. Choose how much each one describes you.",
    "এই বাক্যগুলো পড়াশোনা ও আপনার কোর্স নিয়ে। প্রতিটি আপনাকে কতটা বর্ণনা করে তা বেছে নিন।",
    "ये वाक्य पढ़ाई और आपके कोर्स के बारे में हैं। चुनें कि हर वाक्य आपको कितना बताता है।",
  ),
  items: [
    like("l-se1", "selfEfficacy", t("I am confident I can understand difficult material in my course.", "আমি নিশ্চিত যে আমার কোর্সের কঠিন বিষয়ও আমি বুঝতে পারব।", "मुझे भरोसा है कि मैं अपने कोर्स की कठिन सामग्री समझ सकता/सकती हूँ।")),
    like("l-se2", "selfEfficacy", t("If I keep practising, I can get better at hard topics.", "অনুশীলন চালিয়ে গেলে আমি কঠিন বিষয়েও ভালো হতে পারি।", "अगर मैं अभ्यास करता/करती रहूँ, तो कठिन विषयों में बेहतर हो सकता/सकती हूँ।")),
    like("l-se3", "selfEfficacy", t("I expect to do well in my internship.", "আমি আশা করি ইন্টার্নশিপে ভালো করব।", "मुझे उम्मीद है कि मैं अपनी इंटर्नशिप में अच्छा करूँगा/करूँगी।")),
    like("l-se4", "selfEfficacy", t("When a topic looks hard, I feel I will not be able to learn it.", "কোনো বিষয় কঠিন মনে হলে আমার মনে হয় আমি এটা শিখতে পারব না।", "जब कोई विषय कठिन लगता है, तो मुझे लगता है कि मैं इसे नहीं सीख पाऊँगा/पाऊँगी।"), true),

    like("l-cu1", "curiosity", t("I prefer tasks that make me curious, even if they are harder.", "যে কাজ আমার কৌতূহল জাগায়, কঠিন হলেও আমি সেটাই বেশি পছন্দ করি।", "जो काम मेरी जिज्ञासा जगाए, वह कठिन हो तब भी मुझे ज़्यादा पसंद है।")),
    like("l-cu2", "curiosity", t("Understanding a topic well matters more to me than marks.", "নম্বরের চেয়ে বিষয়টা ভালো করে বোঝা আমার কাছে বেশি জরুরি।", "अंकों से ज़्यादा मेरे लिए विषय को अच्छी तरह समझना ज़रूरी है।")),
    like("l-cu3", "curiosity", t("I think what I learn in my course will be useful to me.", "আমি মনে করি কোর্সে যা শিখছি তা আমার কাজে লাগবে।", "मुझे लगता है कि कोर्स में जो सीख रहा/रही हूँ वह मेरे काम आएगा।")),
    like("l-cu4", "curiosity", t("I study only because I have to.", "আমি শুধু বাধ্য হয়ে পড়াশোনা করি।", "मैं सिर्फ़ इसलिए पढ़ता/पढ़ती हूँ क्योंकि पढ़ना पड़ता है।"), true),

    like("l-sm1", "selfMonitoring", t("Before I start studying, I decide what I want to learn.", "পড়া শুরু করার আগে আমি ঠিক করি কী শিখতে চাই।", "पढ़ाई शुरू करने से पहले मैं तय करता/करती हूँ कि क्या सीखना है।")),
    like("l-sm2", "selfMonitoring", t("While I read, I stop and check whether I have understood.", "পড়ার সময় আমি থেমে দেখে নিই বুঝেছি কি না।", "पढ़ते समय मैं रुककर जाँचता/जाँचती हूँ कि मैंने समझा या नहीं।")),
    like("l-sm3", "selfMonitoring", t("When something confuses me, I go back and work it out.", "কিছু গুলিয়ে গেলে আমি ফিরে গিয়ে সেটা বুঝে নিই।", "जब कुछ समझ में न आए, तो मैं वापस जाकर उसे सुलझाता/सुलझाती हूँ।")),
    like("l-sm4", "selfMonitoring", t("I often finish reading a chapter without knowing what it was about.", "প্রায়ই অধ্যায় পড়া শেষ করেও বুঝি না সেটা কী নিয়ে ছিল।", "अक्सर अध्याय पढ़ लेने के बाद भी मुझे पता नहीं होता कि वह किस बारे में था।"), true),

    like("l-pl1", "planning", t("I make a weekly plan for my studies.", "আমি পড়াশোনার জন্য সাপ্তাহিক পরিকল্পনা করি।", "मैं अपनी पढ़ाई के लिए साप्ताहिक योजना बनाता/बनाती हूँ।")),
    like("l-pl2", "planning", t("I have a regular place where I can study without distractions.", "আমার পড়ার একটা নির্দিষ্ট জায়গা আছে যেখানে মন বিক্ষিপ্ত হয় না।", "मेरे पास पढ़ने की एक तय जगह है जहाँ ध्यान नहीं भटकता।")),
    like("l-pl3", "planning", t("I keep up with my work so that I do not fall behind.", "আমি নিয়মিত কাজ করে যাই যাতে পিছিয়ে না পড়ি।", "मैं अपना काम समय पर करता/करती हूँ ताकि पीछे न रह जाऊँ।")),
    like("l-pl4", "planning", t("I leave most of my studying until just before a deadline.", "বেশিরভাগ পড়া আমি একেবারে শেষ সময়ের জন্য রেখে দিই।", "मैं ज़्यादातर पढ़ाई आख़िरी समय तक टाल देता/देती हूँ।"), true),

    like("l-pe1", "persistence", t("When work is dull, I keep going until I finish it.", "কাজ একঘেয়ে হলেও আমি শেষ না করা পর্যন্ত চালিয়ে যাই।", "काम उबाऊ हो तब भी मैं उसे पूरा होने तक करता/करती रहता/रहती हूँ।")),
    like("l-pe2", "persistence", t("Even when I get things wrong, I keep trying.", "ভুল হলেও আমি চেষ্টা চালিয়ে যাই।", "गलती होने पर भी मैं कोशिश करता/करती रहता/रहती हूँ।")),
    like("l-pe3", "persistence", t("I finish what I start, even if it takes longer than planned.", "পরিকল্পনার চেয়ে বেশি সময় লাগলেও যা শুরু করি তা শেষ করি।", "योजना से ज़्यादा समय लगे तब भी जो शुरू करता/करती हूँ उसे पूरा करता/करती हूँ।")),
    like("l-pe4", "persistence", t("When a task gets difficult, I give up or do only the easy parts.", "কাজ কঠিন হলে আমি হাল ছেড়ে দিই বা শুধু সহজ অংশগুলো করি।", "काम कठिन होने पर मैं हार मान लेता/लेती हूँ या सिर्फ़ आसान हिस्से करता/करती हूँ।"), true),

    like("l-hs1", "helpSeeking", t("When I do not understand something, I ask a teacher or mentor.", "কিছু না বুঝলে আমি শিক্ষক বা মেন্টরকে জিজ্ঞাসা করি।", "जब कुछ समझ नहीं आता, तो मैं शिक्षक या मेंटर से पूछता/पूछती हूँ।")),
    like("l-hs2", "helpSeeking", t("I ask classmates for help when I need it.", "দরকার হলে আমি সহপাঠীদের সাহায্য চাই।", "ज़रूरत होने पर मैं सहपाठियों से मदद माँगता/माँगती हूँ।")),
    like("l-hs3", "helpSeeking", t("I can say clearly what I need help with.", "কোন বিষয়ে সাহায্য দরকার তা আমি স্পষ্ট বলতে পারি।", "मुझे किस बात में मदद चाहिए, यह मैं साफ़ बता सकता/सकती हूँ।")),
    like("l-hs4", "helpSeeking", t("I would rather stay stuck than ask someone for help.", "কারও সাহায্য চাওয়ার চেয়ে আটকে থাকাই আমি বেশি পছন্দ করি।", "किसी से मदद माँगने के बजाय मैं अटके रहना पसंद करता/करती हूँ।"), true),

    like("l-ex1", "examStress", t("During tests, I think about how badly I might do.", "পরীক্ষার সময় আমি ভাবি কতটা খারাপ করতে পারি।", "परीक्षा के दौरान मैं सोचता/सोचती हूँ कि मैं कितना खराब कर सकता/सकती हूँ।")),
    like("l-ex2", "examStress", t("I feel nervous and uneasy when I take a test.", "পরীক্ষা দেওয়ার সময় আমি ঘাবড়ে যাই ও অস্বস্তি বোধ করি।", "परीक्षा देते समय मैं घबराहट और बेचैनी महसूस करता/करती हूँ।")),
    like("l-ex3", "examStress", t("Worrying about tests makes it hard for me to focus.", "পরীক্ষার দুশ্চিন্তায় আমার মনোযোগ দিতে অসুবিধা হয়।", "परीक्षा की चिंता से मुझे ध्यान लगाने में मुश्किल होती है।")),
    like("l-ex4", "examStress", t("I stay calm during exams.", "পরীক্ষার সময় আমি শান্ত থাকি।", "परीक्षा के दौरान मैं शांत रहता/रहती हूँ।"), true),

    { id: "l-check", kind: "check", expect: 0, text: t(
      "Please choose “Not like me at all” for this statement.",
      "এই বাক্যের জন্য অনুগ্রহ করে “একদমই আমার মতো নয়” বেছে নিন।",
      "कृपया इस वाक्य के लिए “बिल्कुल मेरे जैसा नहीं” चुनें।",
    ) },
  ],
};

const reason = (id: string, skill: ReasoningSkill, difficulty: 1 | 2 | 3, text: Text, options: Text[], correct: number, explanation: Text): ReasoningItem =>
  ({ id, kind: "reasoning", skill, difficulty, text, options, correct, explanation });
const same = (value: string): Text => t(value, value, value);

const think: Part = {
  id: "think", sitting: 2, responseScale: "choice", minutes: 10, timeLimitSec: 600, shuffle: false,
  title: t("How you think", "আপনি কীভাবে ভাবেন", "आप कैसे सोचते हैं"),
  intro: t(
    "16 short puzzles: number and letter patterns, word links and logic. They get harder as you go. You have about 10 minutes. If you are unsure, make your best guess and move on.",
    "১৬টি ছোট ধাঁধা: সংখ্যা ও অক্ষরের প্যাটার্ন, শব্দের সম্পর্ক এবং যুক্তি। এগুলো ক্রমশ কঠিন হয়। প্রায় ১০ মিনিট সময় আছে। নিশ্চিত না হলে সবচেয়ে ভালো অনুমানটি বেছে এগিয়ে যান।",
    "16 छोटी पहेलियाँ: संख्या और अक्षरों के पैटर्न, शब्दों का संबंध और तर्क। ये धीरे-धीरे कठिन होती हैं। लगभग 10 मिनट हैं। पक्का न हो तो सबसे अच्छा अनुमान चुनें और आगे बढ़ें।",
  ),
  items: [
    reason("r-n1", "number", 1, t("What number comes next? 2, 4, 8, 16, …", "এরপর কোন সংখ্যা আসবে? 2, 4, 8, 16, …", "अगली संख्या क्या होगी? 2, 4, 8, 16, …"),
      ["32", "24", "30", "34"].map(same), 0,
      t("Each number doubles. 16 × 2 = 32.", "প্রতিটি সংখ্যা দ্বিগুণ হয়। 16 × 2 = 32।", "हर संख्या दोगुनी होती है। 16 × 2 = 32।")),
    reason("r-l1", "letter", 1, t("Which letter comes next? A, C, E, G, …", "এরপর কোন অক্ষর আসবে? A, C, E, G, …", "अगला अक्षर कौन-सा होगा? A, C, E, G, …"),
      ["H", "I", "J", "K"].map(same), 1,
      t("Skip one letter each time: G, (H), I.", "প্রতিবার একটি অক্ষর বাদ যায়: G, (H), I।", "हर बार एक अक्षर छूटता है: G, (H), I।")),
    reason("r-v1", "verbal", 1, t("A book is used for reading. A fork is used for …", "বই পড়ার জন্য ব্যবহার হয়। কাঁটাচামচ ব্যবহার হয় …", "किताब पढ़ने के काम आती है। काँटा (फ़ोर्क) काम आता है …"),
      [t("writing", "লেখার জন্য", "लिखने के"), t("sleeping", "ঘুমের জন্য", "सोने के"), t("sewing", "সেলাইয়ের জন্য", "सिलाई के"), t("eating", "খাওয়ার জন্য", "खाने के")], 3,
      t("Each object is matched with what it is used for. A fork is used for eating.", "প্রতিটি জিনিসকে তার ব্যবহারের সঙ্গে মেলানো হয়েছে। কাঁটাচামচ খাওয়ার জন্য।", "हर चीज़ को उसके उपयोग से जोड़ा गया है। काँटा खाने के काम आता है।")),
    reason("r-g1", "logic", 1, t("All the students in Room 4 passed the test. Rina is in Room 4. What must be true?", "৪ নম্বর ঘরের সব ছাত্রছাত্রী পরীক্ষায় পাস করেছে। রিনা ৪ নম্বর ঘরে আছে। কোনটি অবশ্যই সত্য?", "कमरा 4 के सभी विद्यार्थी परीक्षा में पास हुए। रीना कमरा 4 में है। क्या ज़रूर सच है?"),
      [t("Rina passed the test.", "রিনা পরীক্ষায় পাস করেছে।", "रीना परीक्षा में पास हुई।"), t("Rina got the top mark.", "রিনা সবচেয়ে বেশি নম্বর পেয়েছে।", "रीना ने सबसे ज़्यादा अंक पाए।"), t("Only Rina passed.", "শুধু রিনা পাস করেছে।", "सिर्फ़ रीना पास हुई।"), t("Rina did not take the test.", "রিনা পরীক্ষা দেয়নি।", "रीना ने परीक्षा नहीं दी।")], 0,
      t("The rule covers every student in Room 4, including Rina.", "নিয়মটি ৪ নম্বর ঘরের প্রত্যেকের জন্য, রিনাও তার মধ্যে।", "नियम कमरा 4 के हर विद्यार्थी पर लागू है, रीना पर भी।")),

    reason("r-n2", "number", 2, t("What number comes next? 3, 5, 9, 15, 23, …", "এরপর কোন সংখ্যা আসবে? 3, 5, 9, 15, 23, …", "अगली संख्या क्या होगी? 3, 5, 9, 15, 23, …"),
      ["29", "31", "33", "35"].map(same), 2,
      t("The gaps are 2, 4, 6, 8, so the next gap is 10. 23 + 10 = 33.", "ফাঁকগুলো 2, 4, 6, 8, তাই পরের ফাঁক 10। 23 + 10 = 33।", "अंतर 2, 4, 6, 8 हैं, तो अगला अंतर 10 है। 23 + 10 = 33।")),
    reason("r-l2", "letter", 2, t("Which letter comes next? B, E, H, K, …", "এরপর কোন অক্ষর আসবে? B, E, H, K, …", "अगला अक्षर कौन-सा होगा? B, E, H, K, …"),
      ["N", "L", "M", "O"].map(same), 0,
      t("Each letter moves three places forward: K, L, M, N.", "প্রতিটি অক্ষর তিন ঘর এগোয়: K, L, M, N।", "हर अक्षर तीन स्थान आगे बढ़ता है: K, L, M, N।")),
    reason("r-v2", "verbal", 2, t("A doctor works in a hospital. A teacher works in a …", "ডাক্তার কাজ করেন হাসপাতালে। শিক্ষক কাজ করেন …", "डॉक्टर अस्पताल में काम करते हैं। शिक्षक काम करते हैं …"),
      [t("student", "ছাত্রে", "विद्यार्थी में"), t("school", "স্কুলে", "स्कूल में"), t("book", "বইয়ে", "किताब में"), t("lesson", "পাঠে", "पाठ में")], 1,
      t("Each person is matched with their workplace.", "প্রত্যেক ব্যক্তিকে তার কর্মস্থলের সঙ্গে মেলানো হয়েছে।", "हर व्यक्ति को उसके कार्यस्थल से जोड़ा गया है।")),
    reason("r-g2", "logic", 2, t("Arun is taller than Bina. Bina is taller than Chitra. Who is the shortest?", "অরুণ বীণার চেয়ে লম্বা। বীণা চিত্রার চেয়ে লম্বা। সবচেয়ে বেঁটে কে?", "अरुण बीना से लंबा है। बीना चित्रा से लंबी है। सबसे छोटा कौन है?"),
      [t("Arun", "অরুণ", "अरुण"), t("Bina", "বীণা", "बीना"), t("Chitra", "চিত্রা", "चित्रा"), t("You cannot tell", "বলা যায় না", "बताया नहीं जा सकता")], 2,
      t("Arun > Bina > Chitra, so Chitra is the shortest.", "অরুণ > বীণা > চিত্রা, তাই চিত্রা সবচেয়ে বেঁটে।", "अरुण > बीना > चित्रा, इसलिए चित्रा सबसे छोटी है।")),

    reason("r-n3", "number", 2, t("What number comes next? 81, 27, 9, 3, …", "এরপর কোন সংখ্যা আসবে? 81, 27, 9, 3, …", "अगली संख्या क्या होगी? 81, 27, 9, 3, …"),
      ["0", "2", "6", "1"].map(same), 3,
      t("Each number is divided by 3. 3 ÷ 3 = 1.", "প্রতিটি সংখ্যাকে 3 দিয়ে ভাগ করা হয়। 3 ÷ 3 = 1।", "हर संख्या को 3 से भाग दिया जाता है। 3 ÷ 3 = 1।")),
    reason("r-l3", "letter", 2, t("Which letter comes next? Z, X, U, Q, …", "এরপর কোন অক্ষর আসবে? Z, X, U, Q, …", "अगला अक्षर कौन-सा होगा? Z, X, U, Q, …"),
      ["K", "L", "M", "N"].map(same), 1,
      t("The letters move back 2, 3, 4, then 5 places: Q back 5 is L.", "অক্ষরগুলো 2, 3, 4, তারপর 5 ঘর পিছোয়: Q থেকে 5 ঘর পিছনে L।", "अक्षर 2, 3, 4 और फिर 5 स्थान पीछे जाते हैं: Q से 5 पीछे L।")),
    reason("r-v3", "verbal", 2, t("A seed grows into a tree. An egg grows into a …", "বীজ থেকে গাছ হয়। ডিম থেকে হয় …", "बीज से पेड़ बनता है। अंडे से बनता है …"),
      [t("nest", "বাসা", "घोंसला"), t("shell", "খোলস", "खोल"), t("bird", "পাখি", "पक्षी"), t("feather", "পালক", "पंख")], 2,
      t("Each pair shows what something grows into.", "প্রতিটি জোড়া দেখায় কোনো কিছু বড় হয়ে কী হয়।", "हर जोड़ी बताती है कि कोई चीज़ बढ़कर क्या बनती है।")),
    reason("r-g3", "logic", 2, t("Some interns are designers. All designers use computers. What must be true?", "কিছু ইন্টার্ন ডিজাইনার। সব ডিজাইনার কম্পিউটার ব্যবহার করে। কোনটি অবশ্যই সত্য?", "कुछ इंटर्न डिज़ाइनर हैं। सभी डिज़ाइनर कंप्यूटर इस्तेमाल करते हैं। क्या ज़रूर सच है?"),
      [t("All interns use computers.", "সব ইন্টার্ন কম্পিউটার ব্যবহার করে।", "सभी इंटर्न कंप्यूटर इस्तेमाल करते हैं।"), t("Some interns use computers.", "কিছু ইন্টার্ন কম্পিউটার ব্যবহার করে।", "कुछ इंटर्न कंप्यूटर इस्तेमाल करते हैं।"), t("Everyone who uses a computer is a designer.", "যারা কম্পিউটার ব্যবহার করে তারা সবাই ডিজাইনার।", "कंप्यूटर इस्तेमाल करने वाला हर व्यक्ति डिज़ाइनर है।"), t("No interns use computers.", "কোনো ইন্টার্ন কম্পিউটার ব্যবহার করে না।", "कोई इंटर्न कंप्यूटर इस्तेमाल नहीं करता।")], 1,
      t("The interns who are designers use computers, so at least some interns do.", "যে ইন্টার্নরা ডিজাইনার তারা কম্পিউটার ব্যবহার করে, তাই অন্তত কিছু ইন্টার্ন করে।", "जो इंटर्न डिज़ाइनर हैं वे कंप्यूटर इस्तेमाल करते हैं, तो कम से कम कुछ इंटर्न करते हैं।")),

    reason("r-n4", "number", 3, t("What number comes next? 1, 2, 6, 24, 120, …", "এরপর কোন সংখ্যা আসবে? 1, 2, 6, 24, 120, …", "अगली संख्या क्या होगी? 1, 2, 6, 24, 120, …"),
      ["240", "600", "840", "720"].map(same), 3,
      t("Multiply by 2, 3, 4, 5, then 6. 120 × 6 = 720.", "2, 3, 4, 5, তারপর 6 দিয়ে গুণ। 120 × 6 = 720।", "2, 3, 4, 5 और फिर 6 से गुणा। 120 × 6 = 720।")),
    reason("r-l4", "letter", 3, t("What comes next? A1, C3, F6, J10, …", "এরপর কী আসবে? A1, C3, F6, J10, …", "आगे क्या आएगा? A1, C3, F6, J10, …"),
      ["N14", "O14", "O15", "P16"].map(same), 2,
      t("The number is the letter's place in the alphabet, and the gaps grow by one (2, 3, 4, then 5). J is 10th, so next is the 15th letter: O15.", "সংখ্যাটি বর্ণমালায় অক্ষরের স্থান, আর ফাঁক একে একে বাড়ে (2, 3, 4, তারপর 5)। J দশম, তাই পরেরটি ১৫তম অক্ষর: O15।", "संख्या वर्णमाला में अक्षर का स्थान है, और अंतर एक-एक बढ़ता है (2, 3, 4, फिर 5)। J दसवाँ है, तो अगला 15वाँ अक्षर: O15।")),
    reason("r-v4", "verbal", 3, t("A thermometer measures temperature. A weighing scale measures …", "থার্মোমিটার তাপমাত্রা মাপে। ওজন-যন্ত্র মাপে …", "थर्मामीटर तापमान मापता है। तराज़ू मापता है …"),
      [t("weight", "ওজন", "वज़न"), t("length", "দৈর্ঘ্য", "लंबाई"), t("heat", "তাপ", "गर्मी"), t("time", "সময়", "समय")], 0,
      t("Each tool is matched with what it measures.", "প্রতিটি যন্ত্রকে তার মাপার বিষয়ের সঙ্গে মেলানো হয়েছে।", "हर उपकरण को उससे जोड़ा गया है जो वह मापता है।")),
    reason("r-g4", "logic", 3, t("If it rains, the match is cancelled. The match was not cancelled. What must be true?", "বৃষ্টি হলে খেলা বাতিল হয়। খেলা বাতিল হয়নি। কোনটি অবশ্যই সত্য?", "अगर बारिश होती है, तो मैच रद्द होता है। मैच रद्द नहीं हुआ। क्या ज़रूर सच है?"),
      [t("It rained.", "বৃষ্টি হয়েছিল।", "बारिश हुई।"), t("It did not rain.", "বৃষ্টি হয়নি।", "बारिश नहीं हुई।"), t("The match was played indoors.", "খেলা ঘরের ভিতরে হয়েছিল।", "मैच अंदर खेला गया।"), t("You cannot tell.", "বলা যায় না।", "बताया नहीं जा सकता।")], 1,
      t("If it had rained, the match would have been cancelled. It was not cancelled, so it did not rain.", "বৃষ্টি হলে খেলা বাতিল হতো। বাতিল হয়নি, তাই বৃষ্টি হয়নি।", "बारिश होती तो मैच रद्द होता। रद्द नहीं हुआ, इसलिए बारिश नहीं हुई।")),
  ],
};

const enjoyPart: Part = {
  id: "enjoy", sitting: 2, responseScale: "interest", minutes: 3, shuffle: true,
  title: t("What you enjoy", "আপনি কী করতে ভালোবাসেন", "आपको क्या करना पसंद है"),
  intro: t(
    "How much would you like doing each activity? Do not worry about whether you have the skills or training. Think only about whether you would enjoy it.",
    "প্রতিটি কাজ করতে আপনার কতটা ভালো লাগবে? দক্ষতা বা প্রশিক্ষণ আছে কি না তা নিয়ে ভাববেন না। শুধু ভাবুন কাজটা আপনার ভালো লাগবে কি না।",
    "हर काम करना आपको कितना पसंद आएगा? कौशल या प्रशिक्षण है या नहीं, इसकी चिंता न करें। बस सोचें कि क्या आपको यह अच्छा लगेगा।",
  ),
  items: [
    enjoy("i-r1", "R", t("Repair a broken household appliance", "নষ্ট হয়ে যাওয়া ঘরের যন্ত্র সারানো", "खराब घरेलू उपकरण ठीक करना")),
    enjoy("i-r2", "R", t("Set up and test sound or electrical equipment for an event", "অনুষ্ঠানের জন্য সাউন্ড বা বৈদ্যুতিক যন্ত্র বসানো ও পরীক্ষা করা", "किसी कार्यक्रम के लिए साउंड या बिजली के उपकरण लगाना और जाँचना")),
    enjoy("i-r3", "R", t("Grow plants or vegetables in a garden or nursery", "বাগান বা নার্সারিতে গাছ বা সবজি চাষ করা", "बगीचे या नर्सरी में पौधे या सब्ज़ियाँ उगाना")),
    enjoy("i-r4", "R", t("Use tools to build something useful, like a shelf", "যন্ত্রপাতি দিয়ে দরকারি কিছু বানানো, যেমন একটা তাক", "औज़ारों से कुछ उपयोगी बनाना, जैसे एक शेल्फ़")),
    enjoy("i-r5", "R", t("Work outdoors on a field survey or site visit", "মাঠ সমীক্ষা বা সাইট পরিদর্শনে বাইরে কাজ করা", "फ़ील्ड सर्वे या साइट विज़िट पर बाहर काम करना")),
    enjoy("i-r6", "R", t("Operate equipment in a laboratory or workshop", "পরীক্ষাগার বা ওয়ার্কশপে যন্ত্র চালানো", "प्रयोगशाला या वर्कशॉप में उपकरण चलाना")),

    enjoy("i-i1", "I", t("Find patterns in a table of survey results", "সমীক্ষার ফলাফলের সারণিতে প্যাটার্ন খোঁজা", "सर्वे के नतीजों की तालिका में पैटर्न ढूँढना")),
    enjoy("i-i2", "I", t("Do an experiment to test an idea", "একটা ধারণা যাচাই করতে পরীক্ষা করা", "किसी विचार को जाँचने के लिए प्रयोग करना")),
    enjoy("i-i3", "I", t("Read research articles to understand a problem", "কোনো সমস্যা বুঝতে গবেষণাপত্র পড়া", "किसी समस्या को समझने के लिए शोध लेख पढ़ना")),
    enjoy("i-i4", "I", t("Work out why a machine or process is not working", "কোনো যন্ত্র বা প্রক্রিয়া কেন কাজ করছে না তা খুঁজে বের করা", "पता लगाना कि कोई मशीन या प्रक्रिया क्यों काम नहीं कर रही")),
    enjoy("i-i5", "I", t("Analyse data to answer a question", "কোনো প্রশ্নের উত্তর পেতে তথ্য বিশ্লেষণ করা", "किसी सवाल का जवाब पाने के लिए डेटा का विश्लेषण करना")),
    enjoy("i-i6", "I", t("Study how the human body, plants or animals work", "মানুষের শরীর, গাছপালা বা প্রাণী কীভাবে কাজ করে তা পড়া", "मानव शरीर, पौधे या जानवर कैसे काम करते हैं, यह पढ़ना")),

    enjoy("i-a1", "A", t("Write a story, article or poem", "গল্প, প্রবন্ধ বা কবিতা লেখা", "कहानी, लेख या कविता लिखना")),
    enjoy("i-a2", "A", t("Design a poster, logo or web page", "পোস্টার, লোগো বা ওয়েবপেজ ডিজাইন করা", "पोस्टर, लोगो या वेब पेज डिज़ाइन करना")),
    enjoy("i-a3", "A", t("Take photographs or make short videos", "ছবি তোলা বা ছোট ভিডিও বানানো", "फ़ोटो खींचना या छोटे वीडियो बनाना")),
    enjoy("i-a4", "A", t("Perform music, dance or theatre", "গান, নাচ বা নাটক পরিবেশন করা", "संगीत, नृत्य या नाटक प्रस्तुत करना")),
    enjoy("i-a5", "A", t("Rewrite content in a fresh, creative way", "কোনো লেখা নতুন, সৃজনশীলভাবে আবার লেখা", "किसी सामग्री को नए, रचनात्मक ढंग से दोबारा लिखना")),
    enjoy("i-a6", "A", t("Plan the look and layout of a magazine or exhibition", "পত্রিকা বা প্রদর্শনীর চেহারা ও বিন্যাস পরিকল্পনা করা", "किसी पत्रिका या प्रदर्शनी का रूप और लेआउट तय करना")),

    enjoy("i-s1", "S", t("Teach a topic to a small group of students", "ছোট একদল ছাত্রছাত্রীকে কোনো বিষয় পড়ানো", "छात्रों के छोटे समूह को कोई विषय पढ़ाना")),
    enjoy("i-s2", "S", t("Help someone solve a personal or study problem", "কাউকে ব্যক্তিগত বা পড়াশোনার সমস্যা মেটাতে সাহায্য করা", "किसी की निजी या पढ़ाई की समस्या सुलझाने में मदद करना")),
    enjoy("i-s3", "S", t("Volunteer on a community or NGO project", "কোনো সামাজিক বা এনজিও প্রকল্পে স্বেচ্ছাসেবক হওয়া", "किसी सामुदायिक या एनजीओ परियोजना में स्वयंसेवा करना")),
    enjoy("i-s4", "S", t("Interview people about their needs and experiences", "মানুষের প্রয়োজন ও অভিজ্ঞতা নিয়ে সাক্ষাৎকার নেওয়া", "लोगों से उनकी ज़रूरतों और अनुभवों के बारे में बात करना")),
    enjoy("i-s5", "S", t("Look after the health or wellbeing of others", "অন্যদের স্বাস্থ্য বা ভালো থাকার দেখাশোনা করা", "दूसरों के स्वास्थ्य या भलाई का ध्यान रखना")),
    enjoy("i-s6", "S", t("Guide new students through their first weeks", "নতুন ছাত্রছাত্রীদের প্রথম কয়েক সপ্তাহে পথ দেখানো", "नए विद्यार्थियों को उनके पहले हफ़्तों में राह दिखाना")),

    enjoy("i-e1", "E", t("Start a small business or online shop", "ছোট ব্যবসা বা অনলাইন দোকান শুরু করা", "छोटा व्यवसाय या ऑनलाइन दुकान शुरू करना")),
    enjoy("i-e2", "E", t("Persuade people to support an idea or product", "কোনো ভাবনা বা পণ্যের পক্ষে মানুষকে রাজি করানো", "लोगों को किसी विचार या उत्पाद के समर्थन के लिए मनाना")),
    enjoy("i-e3", "E", t("Lead a team to reach a goal", "একটা লক্ষ্যে পৌঁছাতে দলকে নেতৃত্ব দেওয়া", "किसी लक्ष्य तक पहुँचने के लिए टीम का नेतृत्व करना")),
    enjoy("i-e4", "E", t("Organise an event and manage its budget", "অনুষ্ঠান আয়োজন করা ও তার বাজেট সামলানো", "कोई कार्यक्रम आयोजित करना और उसका बजट सँभालना")),
    enjoy("i-e5", "E", t("Negotiate a deal or settle a disagreement", "কোনো চুক্তি নিয়ে দর কষাকষি বা মতবিরোধ মেটানো", "कोई सौदा तय करना या असहमति सुलझाना")),
    enjoy("i-e6", "E", t("Speak in public to represent a group", "কোনো দলের হয়ে সবার সামনে বক্তব্য রাখা", "किसी समूह की ओर से सबके सामने बोलना")),

    enjoy("i-c1", "C", t("Keep accurate records of accounts or stock", "হিসাব বা মজুতের সঠিক রেকর্ড রাখা", "हिसाब या स्टॉक का सही रिकॉर्ड रखना")),
    enjoy("i-c2", "C", t("Check documents for errors and missing details", "নথিতে ভুল ও বাদ পড়া তথ্য খুঁজে দেখা", "दस्तावेज़ों में गलतियाँ और छूटी जानकारी जाँचना")),
    enjoy("i-c3", "C", t("Organise files and data in a spreadsheet", "স্প্রেডশিটে ফাইল ও তথ্য গুছিয়ে রাখা", "स्प्रेडशीट में फ़ाइलें और डेटा व्यवस्थित करना")),
    enjoy("i-c4", "C", t("Follow set procedures to process applications", "নির্দিষ্ট নিয়ম মেনে আবেদনপত্র প্রক্রিয়া করা", "तय प्रक्रिया से आवेदनों को निपटाना")),
    enjoy("i-c5", "C", t("Prepare a timetable or schedule for a team", "দলের জন্য সময়সূচি তৈরি করা", "टीम के लिए समय-सारिणी बनाना")),
    enjoy("i-c6", "C", t("Calculate GST, wages or bills", "জিএসটি, মজুরি বা বিল হিসাব করা", "जीएसटी, वेतन या बिल की गणना करना")),
  ],
};

const scenario = (id: string, theme: ScenarioItem["theme"], text: Text, options: Text[], tags: string[]): ScenarioItem =>
  ({ id, kind: "scenario", theme, text, options, tags });

const scenarios: Part = {
  id: "scenarios", sitting: 2, responseScale: "choice", minutes: 2, shuffle: false,
  title: t("Work scenarios", "কাজের পরিস্থিতি", "काम की स्थितियाँ"),
  intro: t(
    "Choose what you would most likely do first. These have no right or wrong answer and are not scored.",
    "আপনি সবচেয়ে আগে কী করবেন তা বেছে নিন। এগুলোর কোনো ঠিক-ভুল উত্তর নেই এবং নম্বর দেওয়া হয় না।",
    "चुनें कि आप सबसे पहले क्या करेंगे। इनका कोई सही या गलत उत्तर नहीं है और अंक नहीं दिए जाते।",
  ),
  items: [
    scenario("s-study", "study",
      t("You read a chapter, but you cannot explain its main idea. What would you try first?", "আপনি একটা অধ্যায় পড়লেন, কিন্তু মূল ভাবনাটা বুঝিয়ে বলতে পারছেন না। প্রথমে কী করবেন?", "आपने एक अध्याय पढ़ा, लेकिन उसका मुख्य विचार नहीं समझा पा रहे। पहले क्या करेंगे?"),
      [t("Close the book, explain what I remember, then check what I missed.", "বই বন্ধ করে যা মনে আছে বলব, তারপর কী বাদ গেল দেখব।", "किताब बंद करके जो याद है बताऊँगा/बताऊँगी, फिर देखूँगा/देखूँगी कि क्या छूटा।"),
        t("Read a worked example, then explain the idea in my own words.", "একটা সমাধান-করা উদাহরণ পড়ে নিজের ভাষায় ভাবনাটা বলব।", "एक हल किया हुआ उदाहरण पढ़कर विचार अपने शब्दों में बताऊँगा/बताऊँगी।"),
        t("Ask a teacher or classmate one clear question.", "শিক্ষক বা সহপাঠীকে একটা স্পষ্ট প্রশ্ন করব।", "शिक्षक या सहपाठी से एक साफ़ सवाल पूछूँगा/पूछूँगी।"),
        t("Take a short break, then return to one part of the chapter.", "একটু বিরতি নিয়ে অধ্যায়ের একটা অংশে ফিরে যাব।", "थोड़ा ब्रेक लेकर अध्याय के एक हिस्से पर लौटूँगा/लौटूँगी।")],
      ["self-check", "example-first", "ask-for-help", "pause-and-chunk"]),
    scenario("s-team", "team",
      t("A teammate misses a deadline and did not tell the group. What would you do first?", "দলের একজন সময়সীমা পেরিয়ে গেছে, কিন্তু দলকে জানায়নি। প্রথমে কী করবেন?", "टीम का एक साथी समय-सीमा चूक गया और उसने टीम को नहीं बताया। पहले क्या करेंगे?"),
      [t("Ask what happened, then agree on the next step together.", "কী হয়েছে জিজ্ঞাসা করে একসঙ্গে পরের ধাপ ঠিক করব।", "पूछूँगा/पूछूँगी क्या हुआ, फिर साथ मिलकर अगला कदम तय करेंगे।"),
        t("Tell the group what is still needed and make a recovery plan.", "দলকে জানাব কী বাকি আছে এবং সামলে নেওয়ার পরিকল্পনা করব।", "टीम को बताऊँगा/बताऊँगी कि क्या बाकी है और भरपाई की योजना बनाऊँगा/बनाऊँगी।"),
        t("Speak with the teammate privately before changing anything.", "কিছু বদলানোর আগে তার সঙ্গে একান্তে কথা বলব।", "कुछ बदलने से पहले साथी से अकेले में बात करूँगा/करूँगी।"),
        t("Do the missing part myself so the work is not late.", "কাজ যাতে দেরি না হয় তাই বাকি অংশটা নিজেই করে দেব।", "काम में देर न हो, इसलिए बाकी हिस्सा खुद कर दूँगा/दूँगी।")],
      ["collaborative", "organiser", "considerate", "takes-over"]),
    scenario("s-career", "career",
      t("You like a subject, but you do not know what people in that field do each day. What would you try?", "একটা বিষয় আপনার ভালো লাগে, কিন্তু সেই ক্ষেত্রে মানুষ রোজ কী করে জানেন না। কী করবেন?", "आपको एक विषय पसंद है, पर आप नहीं जानते कि उस क्षेत्र में लोग रोज़ क्या करते हैं। क्या करेंगे?"),
      [t("Read a few real job or internship descriptions.", "কয়েকটা আসল চাকরি বা ইন্টার্নশিপের বিবরণ পড়ব।", "कुछ असली नौकरी या इंटर्नशिप विवरण पढ़ूँगा/पढ़ूँगी।"),
        t("Ask someone in the field what a normal workday is like.", "ওই ক্ষেত্রের কাউকে জিজ্ঞাসা করব সাধারণ কাজের দিন কেমন।", "उस क्षेत्र के किसी व्यक्ति से पूछूँगा/पूछूँगी कि सामान्य कामकाजी दिन कैसा होता है।"),
        t("Try a small project that uses a skill from the field.", "ওই ক্ষেত্রের একটা দক্ষতা লাগে এমন ছোট প্রকল্প করে দেখব।", "उस क्षेत्र का कौशल इस्तेमाल करने वाला छोटा प्रोजेक्ट करके देखूँगा/देखूँगी।"),
        t("Talk with a teacher or counsellor about ways to explore it.", "কীভাবে খোঁজ নেওয়া যায় তা নিয়ে শিক্ষক বা কাউন্সেলরের সঙ্গে কথা বলব।", "इसे जानने के तरीकों पर शिक्षक या काउंसलर से बात करूँगा/करूँगी।")],
      ["researcher", "networker", "hands-on", "guided"]),
    scenario("s-feedback", "feedback",
      t("Your guide says your report needs a lot of changes. What do you do first?", "আপনার গাইড বললেন রিপোর্টে অনেক বদল দরকার। প্রথমে কী করবেন?", "आपके गाइड कहते हैं कि आपकी रिपोर्ट में बहुत बदलाव चाहिए। पहले क्या करेंगे?"),
      [t("List each comment and fix them one by one.", "প্রতিটি মন্তব্যের তালিকা করে একে একে ঠিক করব।", "हर टिप्पणी की सूची बनाकर एक-एक करके ठीक करूँगा/करूँगी।"),
        t("Ask the guide which change matters most.", "গাইডকে জিজ্ঞাসা করব কোন বদলটা সবচেয়ে জরুরি।", "गाइड से पूछूँगा/पूछूँगी कि कौन-सा बदलाव सबसे ज़रूरी है।"),
        t("Look at a good example report before I start.", "শুরু করার আগে একটা ভালো রিপোর্টের উদাহরণ দেখব।", "शुरू करने से पहले एक अच्छी रिपोर्ट का उदाहरण देखूँगा/देखूँगी।"),
        t("Take a break first, then come back to it.", "আগে একটু বিরতি নেব, তারপর ফিরে আসব।", "पहले थोड़ा ब्रेक लूँगा/लूँगी, फिर लौटूँगा/लौटूँगी।")],
      ["systematic", "clarifies-priority", "example-first", "needs-recovery"]),
    scenario("s-pressure", "pressure",
      t("You have two assignments due tomorrow and time for only one done well. What do you do?", "কাল দুটো অ্যাসাইনমেন্ট জমা, কিন্তু ভালোভাবে একটা করার সময় আছে। কী করবেন?", "कल दो असाइनमेंट जमा करने हैं, पर अच्छी तरह एक ही करने का समय है। क्या करेंगे?"),
      [t("Do the one that counts more well, and a basic version of the other.", "যেটার গুরুত্ব বেশি সেটা ভালো করে করব, অন্যটার একটা সাধারণ রূপ জমা দেব।", "जिसका महत्व ज़्यादा है उसे अच्छे से करूँगा/करूँगी, दूसरे का साधारण रूप दूँगा/दूँगी।"),
        t("Ask one teacher for a short extension.", "একজন শিক্ষকের কাছে অল্প সময় বাড়ানোর অনুরোধ করব।", "एक शिक्षक से थोड़ा और समय माँगूँगा/माँगूँगी।"),
        t("Stay up late and try to finish both.", "রাত জেগে দুটোই শেষ করার চেষ্টা করব।", "देर रात तक जागकर दोनों पूरे करने की कोशिश करूँगा/करूँगी।"),
        t("Split the time equally between both.", "দুটোর মধ্যে সময় সমানভাবে ভাগ করব।", "दोनों में समय बराबर बाँटूँगा/बाँटूँगी।")],
      ["prioritiser", "negotiator", "pushes-through", "even-split"]),
    scenario("s-integrity", "integrity",
      t("A classmate offers to share last year's finished project so you can copy parts of it. What do you do?", "এক সহপাঠী গত বছরের শেষ করা প্রকল্প দিতে চায় যাতে আপনি কিছু অংশ নকল করতে পারেন। কী করবেন?", "एक सहपाठी पिछले साल का पूरा प्रोजेक्ट देने को कहता है ताकि आप उसके हिस्से नकल कर सकें। क्या करेंगे?"),
      [t("Say no and do my own work.", "না বলব এবং নিজের কাজ নিজে করব।", "मना करूँगा/करूँगी और अपना काम खुद करूँगा/करूँगी।"),
        t("Look at it only to understand the structure, then write my own.", "শুধু কাঠামো বুঝতে দেখব, তারপর নিজেরটা লিখব।", "सिर्फ़ ढाँचा समझने के लिए देखूँगा/देखूँगी, फिर अपना लिखूँगा/लिखूँगी।"),
        t("Ask my guide what kind of help is allowed.", "কী ধরনের সাহায্য নেওয়া যায় তা গাইডকে জিজ্ঞাসা করব।", "गाइड से पूछूँगा/पूछूँगी कि किस तरह की मदद की अनुमति है।"),
        t("Use a few parts if I am short of time.", "সময় কম থাকলে কিছু অংশ ব্যবহার করব।", "समय कम हो तो कुछ हिस्से इस्तेमाल करूँगा/करूँगी।")],
      ["independent", "learns-from-models", "checks-rules", "needs-integrity-support"]),
  ],
};

export const parts: Part[] = [work, learn, think, enjoyPart, scenarios];
export const partsForSitting = (sitting: 1 | 2) => parts.filter((p) => p.sitting === sitting);
export const itemById = new Map(parts.flatMap((p) => p.items.map((item) => [item.id, item] as const)));
export const partOfItem = new Map(parts.flatMap((p) => p.items.map((item) => [item.id, p.id] as const)));

export const scaleTitles: Record<ScaleId, Text> = {
  extraversion: t("Social energy", "সামাজিক উদ্যম", "सामाजिक ऊर्जा"),
  agreeableness: t("Warmth and cooperation", "আন্তরিকতা ও সহযোগিতা", "आत्मीयता और सहयोग"),
  conscientiousness: t("Organisation and reliability", "গোছানো স্বভাব ও নির্ভরযোগ্যতা", "व्यवस्था और विश्वसनीयता"),
  steadiness: t("Emotional steadiness", "আবেগের স্থিরতা", "भावनात्मक स्थिरता"),
  openness: t("Curiosity for ideas", "ভাবনার প্রতি কৌতূহল", "विचारों के प्रति जिज्ञासा"),
  selfEfficacy: t("Learning confidence", "শেখার আত্মবিশ্বাস", "सीखने का आत्मविश्वास"),
  curiosity: t("Interest in learning", "শেখার আগ্রহ", "सीखने में रुचि"),
  selfMonitoring: t("Checking your understanding", "নিজের বোঝা যাচাই করা", "अपनी समझ जाँचना"),
  planning: t("Planning study time", "পড়ার সময়ের পরিকল্পনা", "पढ़ाई के समय की योजना"),
  persistence: t("Sticking with hard work", "কঠিন কাজে লেগে থাকা", "कठिन काम में डटे रहना"),
  helpSeeking: t("Asking for help", "সাহায্য চাওয়া", "मदद माँगना"),
  examStress: t("Exam stress", "পরীক্ষার চাপ", "परीक्षा का तनाव"),
};

export const interestTitles: Record<InterestType, Text> = {
  R: t("Hands-on", "হাতে-কলমে কাজ", "हाथ से काम"),
  I: t("Investigating", "অনুসন্ধান", "खोजबीन"),
  A: t("Creating", "সৃজনশীল কাজ", "रचनात्मक काम"),
  S: t("Helping", "সাহায্য ও সেবা", "मदद और सेवा"),
  E: t("Leading", "নেতৃত্ব", "नेतृत्व"),
  C: t("Organising", "গোছানো ও হিসাব", "व्यवस्था और हिसाब"),
};

export const skillTitles: Record<ReasoningSkill, Text> = {
  number: t("Number patterns", "সংখ্যার প্যাটার্ন", "संख्या पैटर्न"),
  letter: t("Letter patterns", "অক্ষরের প্যাটার্ন", "अक्षर पैटर्न"),
  verbal: t("Word links", "শব্দের সম্পর্ক", "शब्दों का संबंध"),
  logic: t("Logic", "যুক্তি", "तर्क"),
};
