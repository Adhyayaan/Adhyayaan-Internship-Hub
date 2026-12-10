import { useState } from 'react';
import './survey-html.css';

export function AuthoredStudySection({ html }: { html: string }) {
  // The API canonicalizes lesson HTML; images named /study/<name> load from the image library.
  return <div className="study-authored" data-content-type="html" dangerouslySetInnerHTML={{ __html: html.replaceAll(' src="/study/', ` src="${import.meta.env.BASE_URL}api/study-images/`) }} />;
}

const decisions = [
  {
    title: 'The invitation',
    situation: 'Mou is testing her invitation with a classmate playing a resident. The classmate says, “I suppose I have to answer if the college sent you.”',
    options: [
      { text: 'Start recording answers because the resident said yes.', feedback: 'A person who thinks they have to take part has not made a free choice. Pause and explain that participation is optional.' },
      { text: 'Explain that the survey is optional and give them time to decide.', feedback: 'That gives the resident a real choice. Check that they understand what will happen before asking again.' },
      { text: 'Ask the ward office to agree on the resident’s behalf.', feedback: 'Permission to work at a site is separate from the resident’s decision to take part.' },
    ],
  },
  {
    title: 'The refusal',
    situation: 'After hearing the invitation, the resident says, “I’d rather not take part.”',
    options: [
      { text: 'Thank them and end the conversation.', feedback: 'A refusal is a decision to respect. Thank the resident and leave without asking for an explanation.' },
      { text: 'Offer to leave out their name and try to persuade them.', feedback: 'Removing a name does not change their decision. Thank them and move on.' },
      { text: 'Record the answers you already guessed while talking.', feedback: 'A guess is not a response. The person declined, so leave their answers out.' },
    ],
  },
];

export function SurveyConsentPractice() {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const decision = decisions[step]!;
  const last = step === decisions.length - 1;

  return <section className="study-authored fieldbook-practice" aria-label="Consent rehearsal">
    <p className="fieldbook-label">Consent rehearsal</p>
    <h2>{decision.title}</h2>
    <p>{decision.situation}</p>
    <fieldset>
      <legend>What should Mou do?</legend>
      <div className="fieldbook-options">
        {decision.options.map((option, index) => <button key={option.text} type="button" aria-pressed={index === answer}
          onClick={() => setAnswer(index)}>{option.text}</button>)}
      </div>
    </fieldset>
    <div aria-live="polite" className="fieldbook-feedback">
      {answer !== null && <p>{decision.options[answer]!.feedback}</p>}
    </div>
    {answer !== null && <button type="button" className="fieldbook-next" onClick={() => {
      setStep(last ? 0 : step + 1);
      setAnswer(null);
    }}>{last ? 'Restart rehearsal' : 'Next situation'}</button>}
  </section>;
}
