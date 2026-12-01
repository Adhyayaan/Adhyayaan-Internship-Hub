export type JobhuntSourceSeed = {
  id: string;
  name: string;
  authority: string;
  governmentLevel: "Central" | "State" | "Union Territory";
  state: string | null;
  sourceUrl: string;
  sourceType: "html" | "rss" | "atom";
};

const stateSources: Array<[string, string, string]> = [
  ["Andhra Pradesh", "Andhra Pradesh Public Service Commission", "https://psc.ap.gov.in/"],
  ["Arunachal Pradesh", "Arunachal Pradesh Public Service Commission", "https://appsc.gov.in/Index/institute_home/ins/RECINS001"],
  ["Assam", "Assam Public Service Commission", "https://apsc.nic.in/"],
  ["Bihar", "Bihar Public Service Commission", "https://bpsc.bihar.gov.in/"],
  ["Chhattisgarh", "Chhattisgarh Public Service Commission", "https://psc.cg.gov.in/"],
  ["Goa", "Goa Public Service Commission", "https://gpsc.goa.gov.in/"],
  ["Gujarat", "Gujarat Public Service Commission", "https://gpsc.gujarat.gov.in/"],
  ["Haryana", "Haryana Public Service Commission", "https://hpsc.gov.in/en-us/"],
  ["Himachal Pradesh", "Himachal Pradesh Public Service Commission", "https://hppsc.hp.gov.in/"],
  ["Jharkhand", "Jharkhand Public Service Commission", "https://jpsc.gov.in/"],
  ["Karnataka", "Karnataka Public Service Commission", "https://kpsc.kar.nic.in/"],
  ["Kerala", "Kerala Public Service Commission", "https://www.keralapsc.gov.in/"],
  ["Madhya Pradesh", "Madhya Pradesh Public Service Commission", "https://mppsc.mp.gov.in/"],
  ["Maharashtra", "Maharashtra Public Service Commission", "https://mpsc.gov.in/home"],
  ["Manipur", "Manipur Public Service Commission", "https://mpscmanipur.gov.in/"],
  ["Meghalaya", "Meghalaya Public Service Commission", "https://mpsc.meghalaya.gov.in/"],
  ["Mizoram", "Mizoram Public Service Commission", "https://mpsc.mizoram.gov.in/"],
  ["Nagaland", "Nagaland Public Service Commission", "https://npsc.nagaland.gov.in/"],
  ["Odisha", "Odisha Public Service Commission", "https://www.opsc.gov.in/Public/OPSC/Default.aspx"],
  ["Punjab", "Punjab Public Service Commission", "https://www.ppsc.gov.in/"],
  ["Rajasthan", "Rajasthan Public Service Commission", "https://rpsc.rajasthan.gov.in/"],
  ["Sikkim", "Sikkim Public Service Commission", "https://spsc.sikkim.gov.in/"],
  ["Tamil Nadu", "Tamil Nadu Public Service Commission", "https://www.tnpsc.gov.in/"],
  ["Telangana", "Telangana Public Service Commission", "https://www.tgpsc.gov.in/"],
  ["Tripura", "Tripura Public Service Commission", "https://tpsc.tripura.gov.in/"],
  ["Uttar Pradesh", "Uttar Pradesh Public Service Commission", "https://uppsc.up.nic.in/"],
  ["Uttarakhand", "Uttarakhand Public Service Commission", "https://psc.uk.gov.in/"],
  ["West Bengal", "West Bengal Public Service Commission", "https://psc.wb.gov.in/"],
];

const territorySources: Array<[string, string, string]> = [
  ["Andaman and Nicobar Islands", "Andaman and Nicobar Administration Recruitment", "https://erecruitment.andaman.gov.in/"],
  ["Chandigarh", "Chandigarh Administration", "https://chandigarh.gov.in/"],
  ["Dadra and Nagar Haveli and Daman and Diu", "Dadra and Nagar Haveli and Daman and Diu Administration", "https://dnh.gov.in/"],
  ["Delhi", "Delhi Subordinate Services Selection Board", "https://dsssb.delhi.gov.in/"],
  ["Jammu and Kashmir", "Jammu and Kashmir Public Service Commission", "https://jkpsc.nic.in/"],
  ["Ladakh", "Ladakh Administration", "https://ladakh.gov.in/"],
  ["Lakshadweep", "Lakshadweep Administration", "https://lakshadweep.gov.in/"],
  ["Puducherry", "Puducherry Recruitment Portal", "https://recruitment.py.gov.in/"],
];

export const jobhuntSourceSeeds: JobhuntSourceSeed[] = [
  {
    id: "source-central-upsc",
    name: "Union Public Service Commission",
    authority: "Union Public Service Commission",
    governmentLevel: "Central",
    state: null,
    sourceUrl: "https://upsc.gov.in/",
    sourceType: "html",
  },
  {
    id: "source-central-ssc",
    name: "Staff Selection Commission",
    authority: "Staff Selection Commission",
    governmentLevel: "Central",
    state: null,
    sourceUrl: "https://ssc.gov.in/",
    sourceType: "html",
  },
  {
    id: "source-central-rrb",
    name: "Railway Recruitment Boards",
    authority: "Railway Recruitment Boards",
    governmentLevel: "Central",
    state: null,
    sourceUrl: "https://rrcb.gov.in/",
    sourceType: "html",
  },
  {
    id: "source-central-employment-news",
    name: "Employment News",
    authority: "Directorate of Employment",
    governmentLevel: "Central",
    state: null,
    sourceUrl: "https://employmentnews.gov.in/",
    sourceType: "html",
  },
  ...stateSources.map(([state, authority, sourceUrl]) => ({
    id: `source-state-${state.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`,
    name: authority,
    authority,
    governmentLevel: "State" as const,
    state,
    sourceUrl,
    sourceType: "html" as const,
  })),
  ...territorySources.map(([state, authority, sourceUrl]) => ({
    id: `source-ut-${state.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`,
    name: authority,
    authority,
    governmentLevel: "Union Territory" as const,
    state,
    sourceUrl,
    sourceType: "html" as const,
  })),
];
