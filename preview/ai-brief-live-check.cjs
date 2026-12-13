// Run from the repository root while ng serve is listening on port 4200.
// Uses synthetic event data, the production prompts and parsers, and writes no API records.
const fs = require('fs');
const path = require('path');
const Module = require('module');
const esbuild = require('esbuild');
const { environment } = require('../src/environments/environment.ts');
function load(relative) {
  const filename = path.resolve(relative);
  const code = esbuild.buildSync({ entryPoints: [filename], bundle: true, write: false, platform: 'node', format: 'cjs' }).outputFiles[0].text;
  const loaded = new Module(filename, module);
  loaded.paths = module.paths;
  loaded._compile(code, filename);
  return loaded.exports;
}
async function main() {
  const tools = load('src/app/features/ai/data-access/event-ai-tools.ts');
  const budget = load('src/app/features/events/data-access/budget-planner.ts');
  const event = { name: 'Brief audit meeting', eventType: 'conference', guestsCount: 20, budget: 1000, startDate: '2027-05-20', endDate: '2027-05-21', requirements: [], location: { city: 'Amman' }, schedule: [], venueDimensions: { lengthM: 20, widthM: 12, heightM: 3 }, status: 'planning' };
  const schedule = { startTime: '09:00', endTime: '12:00', sessions: 2, breaks: 1, speakers: 'Amal', notes: 'A short planning conference' };
  const room = { lengthM: 20, widthM: 12, guests: 20, seating: 'theater', needs: ['stage', 'screen'], accessible: true };
  const facts = tools.eventFacts(event);
  const checks = [
    ['schedule', tools.SCHEDULE_PROMPT, tools.scheduleRequest(event, schedule), raw => tools.parseSchedule(raw, schedule)],
    ['feasibility', tools.FEASIBILITY_PROMPT, JSON.stringify({ event: facts, committedJod: 0, bookingsCount: 0, stock: [] }), tools.parseFeasibility],
    ['layout', tools.LAYOUT_PROMPT, JSON.stringify({ event: facts, room, plan: tools.buildLayout(room) }), raw => tools.parseLayout(raw, room)],
    ['risks', tools.RISK_PROMPT, JSON.stringify({ event: facts, schedule: [], orders: [], rentals: [], bookings: [], teamSize: 0 }), tools.parseRisks],
    ['sustainability', tools.SUSTAINABILITY_PROMPT, JSON.stringify(facts), tools.parseSustainability],
    ['budget', budget.BUDGET_SYSTEM_PROMPT, budget.budgetUserPrompt(event, '20 chairs and meeting refreshments'), raw => budget.validateBudgetPlan(raw, 1000)],
  ];
  const results = [];
  for (let i = 0; i < checks.length; i += 2) {
    await Promise.all(checks.slice(i, i + 2).map(async ([name, prompt, input, parse]) => {
      const started = Date.now();
      let result;
      try {
        const response = await fetch('http://localhost:4200/ai-api/chat/completions', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(45000),
          body: JSON.stringify({ model: environment.ai.model, temperature: 0.2, max_tokens: 2500, response_format: { type: 'json_object' }, chat_template_kwargs: { enable_thinking: false }, messages: [{ role: 'system', content: prompt + '\nReply with one JSON object only.' }, { role: 'user', content: input }] }),
        });
        const answer = await response.json();
        if (!response.ok) throw Error(`AI endpoint returned ${response.status}`);
        const text = answer.choices?.[0]?.message?.content || '';
        const parsed = parse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
        result = { name, valid: true, status: response.status, ms: Date.now() - started, parsed };
      } catch (error) { result = { name, valid: false, ms: Date.now() - started, error: error.message }; }
      results.push(result);
      console.log(JSON.stringify({ ...result, parsed: undefined }));
    }));
  }
  fs.writeFileSync('preview/ai-brief-live-results.json', JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2));
  if (results.some(result => !result.valid)) process.exitCode = 1;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
