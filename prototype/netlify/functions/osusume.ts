// ホーム画面に置く版（Netlify）の、「今週のおすすめ」を AI に選んでもらう口（POST /api/osusume）。中身は server/osusume-api.ts。
// - 鍵・モデル・つなぎ先の決まりは parse.ts と同じ（KIMETOKU_ANTHROPIC_API_KEY・KIMETOKU_MODEL。Netlify の AI Gateway は使わない）。
//   使えるかどうかは、画面が /api/parse の GET で聞く（鍵が同じなので、口を分けて聞かない）。
// - 同じ人（IP）からは1分に10回まで（Netlify のレート制限。無料のプランで決められるのは2つまでで、parse.ts とここで使い切る）。
import Anthropic from '@anthropic-ai/sdk';
import { defaultCatalog } from '../../src/data/index';
import { consoleLogger } from '../../server/log';
import { createOsusumeHandler } from '../../server/osusume-api';
import { createOsusumeChooser, type OsusumeChooser } from '../../server/osusume-llm';

let cached: OsusumeChooser | null | undefined;

function chooser(): OsusumeChooser | null {
  if (cached !== undefined) return cached;
  const apiKey = process.env.KIMETOKU_ANTHROPIC_API_KEY?.trim();
  cached = apiKey
    ? createOsusumeChooser({
        client: new Anthropic({ apiKey, baseURL: 'https://api.anthropic.com' }),
        catalog: defaultCatalog,
        model: process.env.KIMETOKU_MODEL,
        logger: consoleLogger,
      })
    : null;
  return cached;
}

export default createOsusumeHandler({ chooser, catalog: defaultCatalog, logger: consoleLogger });

export const config = {
  path: '/api/osusume',
  method: ['POST'],
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
