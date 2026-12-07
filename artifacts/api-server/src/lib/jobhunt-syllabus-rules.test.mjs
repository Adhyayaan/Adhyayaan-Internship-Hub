import test from "node:test";
import assert from "node:assert/strict";
import { areaFor, checkSyllabus, combineSyllabi, topicKey } from "./jobhunt-syllabus-rules.ts";

test("a syllabus counts as printed in the notice only when quotes back it", () => {
  const raw = {
    printedInNotice: true, examName: "  Combined   Graduate Level ", note: "See Annexure II.",
    sections: [{ title: "Reasoning", topics: ["Analogies", "analogies", " Coding-Decoding "] }, { title: "Empty", topics: [] }],
    stages: [{ name: "Tier I", detail: "100 questions, 200 marks, 60 minutes" }, { name: "", detail: "dropped" }],
    evidence: ["Syllabus for Tier I: General Intelligence and Reasoning"],
  };
  const checked = checkSyllabus(raw);
  assert.equal(checked.source, "official_notice");
  assert.equal(checked.examName, "Combined Graduate Level");
  assert.deepEqual(checked.sections, [{ title: "Reasoning", topics: ["Analogies", "Coding-Decoding"] }]);
  assert.equal(checked.stages.length, 1);
  assert.equal(checkSyllabus({ ...raw, evidence: [] }).source, "ai_outline");
  assert.equal(checkSyllabus({ ...raw, printedInNotice: false }).source, "ai_outline");
  assert.deepEqual(checkSyllabus({ ...raw, printedInNotice: false }).evidence, []);
  assert.throws(() => checkSyllabus({ ...raw, sections: [] }));
  assert.throws(() => checkSyllabus(null));
});

test("section names map to common study areas", () => {
  assert.equal(areaFor("Numerical Ability"), "Quantitative Aptitude");
  assert.equal(areaFor("General Intelligence & Reasoning"), "Reasoning");
  assert.equal(areaFor("General Studies and Current Affairs"), "General Awareness");
  assert.equal(areaFor("English Comprehension"), "English Language");
  assert.equal(areaFor("civil engineering"), "Civil Engineering");
  assert.equal(areaFor("Botany / Sericulture (post subject)"), areaFor("Botany / Sericulture Subject"));
  assert.equal(areaFor("Paper II: Microbiology or Bacteriology"), "Microbiology or Bacteriology");
  assert.equal(areaFor("Paper I"), "");
  assert.equal(areaFor("Stenography Proficiency Test (English)"), "Skill Tests");
  assert.equal(areaFor("Paper II: Concerned Subject"), "");
  assert.equal(topicKey("Time & Work"), topicKey("time and work"));
});

test("saved syllabi merge into areas ordered by how many posts share them", () => {
  const combined = combineSyllabi([
    { jobId: "a", sections: [{ title: "Quantitative Aptitude", topics: ["Percentage", "Time & Work"] }, { title: "Civil Engineering", topics: ["Surveying"] }] },
    { jobId: "b", sections: [{ title: "Numerical Ability", topics: ["percentage", "Profit and Loss"] }] },
    { jobId: "c", sections: [{ title: "Arithmetic", topics: ["Percentage"] }, { title: "English", topics: ["Grammar"] }] },
  ]);
  assert.equal(combined.areas[0].area, "Quantitative Aptitude");
  const byPaper = combineSyllabi([{ jobId: "d", sections: [{ title: "Paper I", topics: ["General English", "Office Procedure"] }] }]);
  assert.deepEqual(byPaper.areas.map((area) => area.area).sort(), ["English Language", "Post Subject"]);
  assert.deepEqual(combined.areas[0].jobIds.sort(), ["a", "b", "c"]);
  assert.deepEqual(combined.areas[0].topics[0], { topic: "Percentage", jobIds: ["a", "b", "c"] });
  assert.equal(combined.topicCount, 5);
  assert.equal(combined.sharedTopicCount, 1);
  assert.deepEqual(combineSyllabi([]), { areas: [], topicCount: 0, sharedTopicCount: 0 });
});
