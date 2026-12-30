// 体の情報（身長・体重・目的・食べた記録）は、スマホの中だけ。AI にも、サーバーにも、LINE にも、おためしの記録にも入れない。
import { describe, expect, it } from 'vitest';
import type { AppState, Body } from '../engine';
import { createInitialState, defaultOsusumeWish, formatTrialReport, osusumePlans, trialReport } from '../engine';
import { osusumeAiPrompt, osusumeAiRequest, osusumeAskRequest } from '../engine/osusume-ai';
import { DEMO_ONBOARDING, defaultCatalog as catalog } from '../data';
import { buildAiInstruction, maskNames, serverParseBody } from '../ui/ai';
import { buildRequest } from '../../server/llm';

const MON = '2026-11-09';
/** ほかの所に出てこない値にしておく。 */
const BODY: Body = {
  sex: 'female', age: 73, ageOn: '2026-10-07', heightCm: 157, weightKg: 61.7, activity: 'high', goal: 'health', window: { start: 9, hours: 12 }, rice: 0.83,
  usual: { lunch: { foods: ['ramen'], size: 'l', from: '2026-10-08' } }, log: { [MON]: { snack: { foods: ['icecream'] } } }, weights: [{ date: '2026-10-07', kg: 62.9 }],
  care: 'nursing', careOn: '2026-10-09', checked: true, slimKg: 63.8, sizeOn: '2026-10-10',
};
const SECRET = /61\.7|62\.9|63\.8|0\.83|heightCm|weightKg|"body"|activity|"goal"|"usual"|"weights"|"care|nursing|"checked"|slimKg|sizeOn|icecream|2026-10-(07|08|09|10)|健康|授乳/;

const state = (): AppState => createInitialState({ ...DEMO_ONBOARDING, members: DEMO_ONBOARDING.members.map((m, i) => (i === 0 ? { ...m, body: BODY } : m)) }, catalog, MON);

describe('体の情報を、外に出さない', () => {
  const s = state();
  const wish = defaultOsusumeWish(s);
  const result = osusumePlans(s, catalog, wish);
  const mask = (t: string) => maskNames(t, s.household.members);
  const plansRequest = osusumeAiRequest(s, catalog, wish, result);
  const askRequest = osusumeAskRequest(s, catalog, wish, result.plans[0], 'もっとさっぱり', mask);
  const text = '今日はママが外食';

  it('体の情報は、記録の中にある', () => {
    expect(s.household.members[0].body).toEqual(BODY);
    expect(JSON.stringify(s)).toMatch(SECRET);
  });

  it.each([
    ['書き込みを読むサーバー', () => serverParseBody(text, s)],
    ['書き込みを読む AI（デモ版）', () => buildAiInstruction(mask(text), s, catalog)],
    ['書き込みを読む AI（サーバー・LINE）', () => buildRequest({ text, today: MON, members: s.household.members, customDishes: s.household.customDishes }, catalog, 'x').messages],
    ['今週のおすすめのサーバー', () => plansRequest],
    ['今週のおすすめの AI', () => plansRequest && osusumeAiPrompt(plansRequest, catalog).user],
    ['おすすめを直すサーバー', () => askRequest],
    ['おすすめを直す AI', () => askRequest && osusumeAiPrompt(askRequest, catalog).user],
    ['おためしの記録', () => formatTrialReport(trialReport(s, catalog))],
  ])('%s', (_, make) => {
    const sent = make();
    expect(sent).toBeTruthy();
    expect(typeof sent === 'string' ? sent : JSON.stringify(sent)).not.toMatch(SECRET);
  });
});
