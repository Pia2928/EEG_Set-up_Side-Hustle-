// All participant-facing text and the instructions for the AI condition live here.
// Edit this file to change wording; nothing else needs to change.

export const REST_SECONDS = 30;

// Ten canvas boxes. "Existing alternatives" is inserted after "Solution".
// q  = question shown in BOTH conditions ({project} is replaced by the participant's own project)
// ai = what the AI text should help with in the AI condition
export const BOXES = [
  { key: 'problem',      title: 'Problem',            q: 'Think about the problem your customers face with {project}: who has it, why they struggle, and when.', ai: 'the problem customers face: who has it, why they struggle, and when' },
  { key: 'segments',     title: 'Customer segments',  q: 'Who would be the first customers of {project}?', ai: 'who the first customers could be and which group to focus on first' },
  { key: 'uvp',          title: 'Unique value',       q: 'In one clear sentence, why is {project} different and worth attention?', ai: 'a single clear message about what makes the project different and worth attention' },
  { key: 'solution',     title: 'Solution',           q: 'What are the top features or steps of your solution for {project}?', ai: 'the few most important features or steps of a first version' },
  { key: 'alternatives', title: 'Existing alternatives', q: 'What alternatives do your customers have today for solving this problem?', ai: 'what customers currently do instead (existing products, workarounds, doing nothing)' },
  { key: 'channels',     title: 'Channels',           q: 'How would you reach your first customers?', ai: 'concrete ways to reach the first customers' },
  { key: 'revenue',      title: 'Revenue streams',    q: 'How would {project} make money?', ai: 'possible ways the project could earn money and what customers would pay for' },
  { key: 'costs',        title: 'Cost structure',     q: 'What would be your main costs in the first months?', ai: 'the main costs of getting started' },
  { key: 'metrics',      title: 'Key metrics',        q: 'Which numbers would tell you that {project} is working?', ai: 'a few numbers that show whether the project is working' },
  { key: 'advantage',    title: 'Unfair advantage',   q: 'What do you have that others cannot easily copy or buy?', ai: 'what the founder could have that others cannot easily copy or buy' },
];

export const TEXT = {
  welcome: 'Welcome. You will develop a project of your own in ten short steps. Reply to each prompt in your own words. After each reply there is a short quiet pause; please look at your answer and stay still.',
  askProject: 'Which project would you like to work on? Describe it in one or two sentences.',
  noAiSuffix: 'Think about it, then write down your answer.',
  aiSuffix: 'Now write down your answer.',
  rest: '30 s rest: please look at your answer quietly',
  ratingHappy: 'How happy are you with your answer?',
  ratingMotivated: 'How much do you want to keep working on this project?',
  scaleLow: 'not at all',
  scaleHigh: 'very much',
  thanks: 'Thank you. This part of the study is finished. Please stay seated and wait for the experimenter.',
};

// ---- AI condition -----------------------------------------------------------
// The AI text appears as part of the study page. It never introduces itself.
export const SYSTEM_PROMPT = `You write one short block of text that appears inside a study page for a person who is developing their own project idea.

Rules:
- Write in plain, neutral English. Do not introduce yourself, do not mention being an AI, a model or an assistant, and do not address the reader as "you" more than once or twice.
- Give concrete, specific content that fits the person's project and the topic they are working on now. Be useful, not generic.
- Do NOT invent statistics, percentages, studies, sources or named organisations. Only use widely known, general facts, and phrase them with care ("often", "many", "typically").
- Format: one short lead-in sentence ending with a colon, then 2 or 3 bullet points (each starting with "- "), then one final sentence starting with "So you should probably focus on" that names one clear direction.
- Maximum 110 words in total. No headings, no bold, no emojis, no questions.
- Do not repeat the participant's earlier answers back to them word for word.`;

export function aiUserPrompt(session, i) {
  const box = BOXES[i];
  const prev = BOXES.slice(0, i)
    .map((b, k) => ({ b, a: session.boxes?.[k]?.answer }))
    .filter(x => x.a)
    .map(x => `- ${x.b.title}: ${x.a}`)
    .join('\n');
  return `The participant's project: ${session.project}

Topic now (${i + 1} of ${BOXES.length}): ${box.title}. Help them think about ${box.ai}.

${prev ? `What they have written so far:\n${prev}\n` : ''}Write the block now.`;
}

export const MOCK_TEXT = 'When looking at this part of the project, a few things usually matter:\n- people often start with a small, concrete case rather than the whole problem\n- the first users tend to be those who feel the problem most often\n- a simple first version is easier to test than a complete one\nSo you should probably focus on the smallest group that feels this most strongly.';
