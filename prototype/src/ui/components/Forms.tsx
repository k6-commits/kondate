// 初回設定と「家族と設定」で共通の入力部品。
import { Fragment, useMemo, useState } from 'react';
import type { AgeBand, AllergenId, Catalog, Dish, Exclusion, Household, Ingredient, Protein, TextExclusionTargets, Weekday } from '../../engine';
import { AGE_BAND_LABEL, PROTEIN_LABEL, WEEKDAY_JA, allergensOfText, checkDishSafety, cuisineLevel, textExclusionTargets } from '../../engine';
import { PROTEIN_ART } from '../art';
import type { MemberRole } from '../lib';
import { isRecord, isText, useDraftText } from '../drafts';
import { ROLE_LABEL, ROLE_ORDER, WEEKDAYS_MON_FIRST, cls, normalizeForSearch } from '../lib';
import { Art } from './Art';
import { joined } from './Breaks';
import { Icon } from './Icon';
import { NameText } from './NameText';

export interface MemberDraft {
  nickname: string;
  ageBand: AgeBand;
  role?: MemberRole;
  exclusions: Exclusion[];
}

/** 前の版から受け取った、家族の入力として使えるか（../drafts）。 */
export function isMemberDraft(v: unknown): v is MemberDraft {
  return (
    isRecord(v) &&
    isText(v.nickname) &&
    isText(v.ageBand) &&
    Object.keys(AGE_BAND_LABEL).includes(v.ageBand) &&
    (v.role === undefined || (isText(v.role) && Object.keys(ROLE_LABEL).includes(v.role))) &&
    Array.isArray(v.exclusions) &&
    v.exclusions.every((e) => isRecord(e) && (e.type === 'text' ? isText(e.text) : (e.type === 'allergen' || e.type === 'ingredient') && isText(e.id)))
  );
}

const AGE_BANDS: AgeBand[] = ['adult', 'teen', 'child', 'preschool', 'infant'];

/** 子どもの年齢帯。これを選んだら、続柄の「わたし」「パートナー」は「子ども」に直す。 */
const CHILD_BANDS: AgeBand[] = ['teen', 'child', 'preschool', 'infant'];

/**
 * 年齢を選んだときの入力。続柄が年齢と食い違わないようにする（そのままだと「小学生・パートナー」「大人・子ども」になる）。
 * 子どもの年齢にしたら「わたし」「パートナー」は「子ども」に、大人にしたら「子ども」は「その他」にする。
 * 大人の子どもなら、このあと続柄で「子ども」を選び直せる。
 */
export function withAgeBand(draft: MemberDraft, ageBand: AgeBand): MemberDraft {
  const role = draft.role;
  if (CHILD_BANDS.includes(ageBand) && (!role || role === 'parent' || role === 'partner')) return { ...draft, ageBand, role: 'child' };
  if (ageBand === 'adult' && role === 'child') return { ...draft, ageBand, role: 'other' };
  return { ...draft, ageBand };
}

/** 年齢に合わせて続柄を直したときの覚え：直す前の続柄（from）と、直したあとの続柄（to）。 */
export interface RoleMemo {
  from: MemberRole | undefined;
  to: MemberRole | undefined;
}

/**
 * 年齢を選んだときの入力と、続柄の覚え（入力欄の中だけで持つ）。続柄は、選んであった続柄に withAgeBand を当てて決める。
 * 年齢に合わせて続柄を直したら、直す前の続柄を覚えておき、年齢を選び直して合うようになったら戻す。
 * うっかり押して年齢を戻したとき、続柄も戻るように（はるとを「大人」→「小学生」なら「子ども」、ママを「中高生」→「大人」なら「わたし」）。
 * 続柄を自分で選んだら、覚えは消す（memo を null にする）。
 */
export function pickAgeBand(draft: MemberDraft, ageBand: AgeBand, memo: RoleMemo | null): { draft: MemberDraft; memo: RoleMemo | null } {
  const base = memo && memo.to === draft.role ? memo.from : draft.role;
  const next = withAgeBand({ ...draft, role: base }, ageBand);
  return { draft: next, memo: next.role === base ? null : { from: base, to: next.role } };
}

/**
 * 新しく加える家族の入力の既定（index は何人目か、0 から）。
 * 1人目は「わたし」、2人目は「パートナー」（どちらも大人）、3人目からは「子ども」（小学生）で始める。
 */
export function emptyMemberDraft(index: number): MemberDraft {
  if (index === 0) return { nickname: '', ageBand: 'adult', role: 'parent', exclusions: [] };
  if (index === 1) return { nickname: '', ageBand: 'adult', role: 'partner', exclusions: [] };
  return { nickname: '', ageBand: 'child', role: 'child', exclusions: [] };
}

// ---------------------------------------------------------------------------
// 曜日・数・プラン
// ---------------------------------------------------------------------------

export function WeekdayPicker({
  label,
  value,
  onChange,
  min = 1,
}: {
  label: string;
  value: Weekday[];
  onChange: (next: Weekday[]) => void;
  min?: number;
}) {
  return (
    <div className="weekdays-box">
      <div className="weekdays" role="group" aria-label={label}>
        {WEEKDAYS_MON_FIRST.map((wd) => {
          const on = value.includes(wd);
          const locked = on && value.length <= min;
          return (
            <button
              key={wd}
              type="button"
              className={cls('wd-btn', wd === 0 && 'is-sun', wd === 6 && 'is-sat')}
              aria-pressed={on}
              aria-label={`${WEEKDAY_JA[wd]}曜日`}
              disabled={locked}
              title={locked ? '1つ以上選んでください' : undefined}
              onClick={() => onChange(on ? value.filter((x) => x !== wd) : [...value, wd].sort((a, b) => a - b))}
            >
              {WEEKDAY_JA[wd]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className="seg-btn" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 短い選択肢から1つを選ぶ（国の料理・辛さ・朝ごはん・お昼・調理時間）。見た目は Segmented と同じで、中身は radio
 * （読み上げで「よく出す、ラジオボタン、1/3」と伝わり、矢印キーで選び替えられる）。value がどれにも当たらなければ、どれも選ばない。
 * even：選択肢の幅をそろえる（国の料理の行で、列をそろえるため）。名前は label か、見出しの id（labelledBy）で付ける。
 * options の parts：せまいときに折ってよい所で、label を分けた物（つなぐと label に戻る）。
 */
export function RadioSeg<T extends string | number>({
  name,
  label,
  labelledBy,
  options,
  value,
  onChange,
  even = false,
}: {
  name: string;
  label?: string;
  labelledBy?: string;
  options: readonly { value: T; label: string; parts?: readonly string[]; disabled?: boolean }[];
  value: T | null;
  onChange: (next: T) => void;
  even?: boolean;
}) {
  return (
    <div
      className={cls('seg', 'seg--radio', even && 'seg--even')}
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <label key={String(o.value)} className={cls('seg-opt', on && 'is-on')}>
            <input type="radio" name={name} value={String(o.value)} checked={on} disabled={o.disabled} onChange={() => onChange(o.value)} />
            <span>
              {(o.parts ?? [o.label]).map((part, i) => (
                <Fragment key={i}>
                  {i > 0 ? <wbr /> : null}
                  {joined(part)}
                </Fragment>
              ))}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * 人数を1つずつ増やす・減らす（お弁当・お昼の人数）。押せる所は 44px。端の数では押しても変わらない（押せない印は aria-disabled。
 * disabled にすると、押したボタンからフォーカスが外れるため）。今の数は読み上げにも伝える。
 */
export function CountStepper({
  labelledBy,
  value,
  min,
  max,
  onChange,
}: {
  labelledBy: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  const atMin = value <= min;
  const atMax = value >= max;
  return (
    <div className="count-stepper" role="group" aria-labelledby={labelledBy}>
      <button type="button" className="btn count-btn" aria-label="1人減らす" aria-disabled={atMin} onClick={() => !atMin && onChange(value - 1)}>
        <Icon name="minus" size={20} />
      </button>
      <span className="count-value num" aria-live="polite">
        {value}人分
      </span>
      <button type="button" className="btn count-btn" aria-label="1人増やす" aria-disabled={atMax} onClick={() => !atMax && onChange(value + 1)}>
        <Icon name="plus" size={20} />
      </button>
    </div>
  );
}

export const PLAN_INFO: { id: 'free' | 'paid'; title: string; points: string[] }[] = [
  {
    id: 'free',
    title: '無料',
    points: ['週の献立は、メニューの「今週の献立」で見る', '今日のごはんは、メニューから開く', '家族の反応は、世帯全体として覚える'],
  },
  {
    id: 'paid',
    title: '有料',
    points: [
      '献立ができたら、配信で届く',
      // 日付の進め方（本物の日付・［翌日へ進む］）のどちらでも合う言い方にする（初回設定では、進め方をこのあとで選ぶ）。
      '次の日から、平日の夕方に「今日はこれ」が届く',
      '冷凍の食材を使う日の前日に、解凍の連絡が届く',
      '家族の反応を、一人ずつ覚える',
    ],
  },
];

export function PlanPicker({ name, value, onChange }: { name: string; value: 'free' | 'paid'; onChange: (plan: 'free' | 'paid') => void }) {
  return (
    <div className="plan-cards" role="radiogroup" aria-label="プラン">
      {PLAN_INFO.map((p) => (
        <label key={p.id} className={cls('plan-card', value === p.id && 'is-on')}>
          <span className="plan-top">
            <input type="radio" name={name} value={p.id} checked={value === p.id} onChange={() => onChange(p.id)} />
            <span className="plan-title">{p.title}</span>
          </span>
          <ul className="plan-points">
            {p.points.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </label>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 家族
// ---------------------------------------------------------------------------

export function exclusionSummary(exclusions: Exclusion[], catalog: Catalog): string {
  if (exclusions.length === 0) return '除外なし';
  const names = exclusions.map((e) => {
    if (e.type === 'allergen') {
      const name = catalog.allergens.find((a) => a.id === e.id)?.name ?? e.id;
      return e.severe ? `${name}（重い）` : name;
    }
    if (e.type === 'ingredient') return catalog.ingredientById.get(e.id)?.name ?? e.id;
    return `「${e.text}」`;
  });
  return `除外：${names.join('・')}`;
}

export function memberLine(m: MemberDraft): string {
  return [AGE_BAND_LABEL[m.ageBand], m.role ? ROLE_LABEL[m.role] : null].filter(Boolean).join('・');
}

/**
 * 家族のカードに出す除外の行。乳児（1歳未満）は献立の「食べる人」に含めない（エンジンは乳児の除外で献立を選ばない）ので、
 * 除外があれば、献立には使わないと添える（「除外：卵」とだけ出すと、献立で除いていると思われる）。
 */
export function exclusionLine(m: MemberDraft, catalog: Catalog): string {
  const summary = exclusionSummary(m.exclusions, catalog);
  return m.ageBand === 'infant' && m.exclusions.length > 0 ? `${summary}（1歳未満なので、献立には使いません）` : summary;
}

function shortList(names: string[], max = 5): string {
  return names.length > max ? `${names.slice(0, max).join('・')} ほか${names.length - max}品` : names.join('・');
}

/** 自由入力の除外の語が、何に当たるか（登録する前に見せる）。 */
function textTargetsNote(t: TextExclusionTargets, catalog: Catalog): string {
  const allergens = t.allergenIds.map((id) => catalog.allergens.find((a) => a.id === id)?.name ?? id);
  const ingredients = t.ingredientIds.map((id) => catalog.ingredientById.get(id)?.name ?? id);
  const dishes = t.dishIds.map((id) => catalog.dishById.get(id)?.name ?? id);
  // 「ほうれん草とパクチー」のように1語につないで書くと、どれにも当たらない。区切り方を添える。
  const joined = t.unmatched.some((w) => w.length >= 4 && /[とや]/.test(w));
  const hint = joined ? '（いくつか書くときは「、」で区切ってください）' : '';
  if (allergens.length === 0 && ingredients.length === 0 && dishes.length === 0) return `当たる食材はありません${hint}。`;
  const parts: string[] = [];
  if (allergens.length > 0) parts.push(`アレルゲンとしても除外：${allergens.join('・')}`);
  if (ingredients.length > 0) parts.push(`当たる食材：${shortList(ingredients)}`);
  if (dishes.length > 0) parts.push(`名前で当たる料理：${shortList(dishes)}`);
  if (t.unmatched.length > 0) parts.push(`「${t.unmatched.join('」「')}」に当たる食材はありません${hint}`);
  return `${parts.join('。')}。`;
}

function searchIngredients(catalog: Catalog, query: string, exclude: Set<string>): Ingredient[] {
  const q = normalizeForSearch(query);
  if (!q) return [];
  const scored: { ing: Ingredient; rank: number }[] = [];
  for (const ing of catalog.ingredients) {
    if (exclude.has(ing.id)) continue;
    const names = [ing.name, ...ing.aliases].map(normalizeForSearch);
    if (names.some((n) => n === q)) scored.push({ ing, rank: 0 });
    else if (names.some((n) => n.startsWith(q))) scored.push({ ing, rank: 1 });
    else if (names.some((n) => n.includes(q))) scored.push({ ing, rank: 2 });
  }
  return scored
    .sort((a, b) => a.rank - b.rank || a.ing.name.length - b.ing.name.length)
    .slice(0, 8)
    .map((x) => x.ing);
}

/** 重い食物アレルギーに印を付けたときの注意。本番の版（ホーム画面に置く版と、スマホアプリ）は「プロトタイプ」と言わない。 */
export const SEVERE_NOTE = {
  web: '重い食物アレルギーは、このプロトタイプの対象外です。医師の指示を優先してください。',
  pwa: '重い食物アレルギーは、この試用の対象外です。医師の指示を優先してください。',
} as const;

export function MemberEditor({
  idPrefix,
  value,
  onChange,
  catalog,
  live = false,
}: {
  idPrefix: string;
  value: MemberDraft;
  onChange: (next: MemberDraft) => void;
  catalog: Catalog;
  /** 本番の版（ホーム画面に置く版と、スマホアプリ）の言い方にする。 */
  live?: boolean;
}) {
  const mandatory = catalog.allergens.filter((a) => a.mandatory);
  const recommended = catalog.allergens.filter((a) => !a.mandatory);
  const allergenOf = (id: AllergenId) => value.exclusions.find((e): e is Extract<Exclusion, { type: 'allergen' }> => e.type === 'allergen' && e.id === id);
  const [showMore, setShowMore] = useState(() => recommended.some((a) => allergenOf(a.id)));
  const [query, setQuery] = useDraftText(`${idPrefix}-ing`);
  /** 年齢に合わせて続柄を直したときの、直す前の続柄（年齢を戻したら、続柄も戻す）。 */
  const [roleMemo, setRoleMemo] = useState<RoleMemo | null>(null);
  const excludedIngredientIds = useMemo(
    () => new Set(value.exclusions.flatMap((e) => (e.type === 'ingredient' ? [e.id] : []))),
    [value.exclusions],
  );
  const results = useMemo(() => searchIngredients(catalog, query, excludedIngredientIds), [catalog, query, excludedIngredientIds]);
  const q = normalizeForSearch(query);
  const exact = q && catalog.ingredients.some((i) => [i.name, ...i.aliases].some((n) => normalizeForSearch(n) === q));
  const textTaken = value.exclusions.some((e) => e.type === 'text' && normalizeForSearch(e.text) === q);
  // 「鶏肉」「甲殻類アレルギー」のようなアレルゲンの語なら、アレルゲンとしての除外を候補の先頭に出す（加工品・調味料の分も除ける）。
  const allergenHits = useMemo(
    () => (q ? allergensOfText(query).filter((id) => !value.exclusions.some((e) => e.type === 'allergen' && e.id === id)) : []),
    [q, query, value.exclusions],
  );
  const showFree = !!q && !exact && !textTaken;
  const freeTargets = useMemo(() => (showFree ? textExclusionTargets(query.trim(), catalog) : null), [showFree, query, catalog]);

  const set = (patch: Partial<MemberDraft>) => onChange({ ...value, ...patch });
  const toggleAllergen = (id: AllergenId) => {
    const has = !!allergenOf(id);
    set({
      exclusions: has
        ? value.exclusions.filter((e) => !(e.type === 'allergen' && e.id === id))
        : [...value.exclusions, { type: 'allergen', id }],
    });
  };
  const setSevere = (id: AllergenId, severe: boolean) =>
    set({
      exclusions: value.exclusions.map((e) =>
        e.type === 'allergen' && e.id === id ? (severe ? { type: 'allergen', id, severe: true } : { type: 'allergen', id }) : e,
      ),
    });
  const removeAt = (index: number) => set({ exclusions: value.exclusions.filter((_, i) => i !== index) });
  const selectedAllergens = value.exclusions.filter((e): e is Extract<Exclusion, { type: 'allergen' }> => e.type === 'allergen');

  const allergenChip = (a: { id: AllergenId; name: string }) => (
    <button key={a.id} type="button" className="chip chip--toggle" aria-pressed={!!allergenOf(a.id)} onClick={() => toggleAllergen(a.id)}>
      {allergenOf(a.id) ? <Icon name="check" size={15} /> : null}
      {a.name}
    </button>
  );

  return (
    <div className="member-editor">
      <div className="field">
        <label className="field-label" htmlFor={`${idPrefix}-nick`}>
          ニックネーム
        </label>
        <input
          id={`${idPrefix}-nick`}
          className="text-input"
          type="text"
          value={value.nickname}
          maxLength={12}
          placeholder="例：ママ、はると"
          onChange={(e) => set({ nickname: e.target.value })}
        />
        <p className="field-note">書き込みの「水曜は〇〇が飲み会」などで、この名前を使います。</p>
      </div>

      <fieldset className="field">
        <legend className="field-label">年齢</legend>
        <div className="choice-row">
          {AGE_BANDS.map((b) => (
            <label key={b} className={cls('choice', value.ageBand === b && 'is-on')}>
              <input
                type="radio"
                name={`${idPrefix}-age`}
                checked={value.ageBand === b}
                onChange={() => {
                  const next = pickAgeBand(value, b, roleMemo);
                  setRoleMemo(next.memo);
                  onChange(next.draft);
                }}
              />
              {AGE_BAND_LABEL[b]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend className="field-label">続柄</legend>
        <div className="choice-row">
          {ROLE_ORDER.map((r) => (
            <label key={r} className={cls('choice', value.role === r && 'is-on')}>
              <input
                type="radio"
                name={`${idPrefix}-role`}
                checked={value.role === r}
                // 続柄を自分で選んだら（選んである続柄を押し直したときも）、年齢に合わせて直す前の続柄は忘れる。
                onClick={() => setRoleMemo(null)}
                onChange={() => set({ role: r })}
              />
              {ROLE_LABEL[r]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend className="field-label">除外（アレルギー・食べない物）</legend>
        {value.ageBand === 'infant' ? (
          <p className="field-note">
            1歳未満の子は、献立の「食べる人」に含めません。ここで選んだ除外は、献立には使いません（離乳食は対象外です）。
          </p>
        ) : null}
        <p className="field-note">表示義務のある品目（特定原材料）</p>
        <div className="chip-grid">{mandatory.map(allergenChip)}</div>
        <button type="button" className="text-btn" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
          表示が推奨の品目（{recommended.length}品目）
          <Icon name={showMore ? 'chevronUp' : 'chevronDown'} size={16} />
        </button>
        {showMore ? <div className="chip-grid">{recommended.map(allergenChip)}</div> : null}

        {selectedAllergens.length > 0 ? (
          <ul className="severe-list">
            {selectedAllergens.map((e) => {
              const name = catalog.allergens.find((a) => a.id === e.id)?.name ?? e.id;
              const id = `${idPrefix}-severe-${e.id}`;
              // 行の全体（高さ 44px）を押せるように、チェックボックスを label の中に入れる。
              return (
                <li key={e.id}>
                  <label htmlFor={id} className="severe-item">
                    <input id={id} type="checkbox" checked={!!e.severe} onChange={(ev) => setSevere(e.id, ev.target.checked)} />
                    <span>{name}：重い（アナフィラキシーの経験など）</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}
        {selectedAllergens.some((e) => e.severe) ? (
          <p className="warn-inline">
            <Icon name="alert" size={15} />
            {SEVERE_NOTE[live ? 'pwa' : 'web']}
          </p>
        ) : null}

        <div className="field-sub">
          <label className="field-label field-label--sub" htmlFor={`${idPrefix}-ing`}>
            食材で除外する
          </label>
          <div className="search">
            <Icon name="search" size={18} />
            <input
              id={`${idPrefix}-ing`}
              className="text-input"
              type="search"
              value={query}
              placeholder="例：しいたけ、パクチー"
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {q ? (
            <div className="results" role="group" aria-label="食材の候補">
              {allergenHits.length > 0 ? (
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    set({ exclusions: [...value.exclusions, ...allergenHits.map((id): Exclusion => ({ type: 'allergen', id }))] });
                    if (allergenHits.some((id) => !mandatory.some((a) => a.id === id))) setShowMore(true);
                    setQuery('');
                  }}
                >
                  <Icon name="plus" size={15} />
                  {allergenHits.map((id) => catalog.allergens.find((a) => a.id === id)?.name ?? id).join('・')}
                  （アレルゲン）を除外
                </button>
              ) : null}
              {results.map((ing) => (
                <button
                  key={ing.id}
                  type="button"
                  className="chip"
                  onClick={() => {
                    set({ exclusions: [...value.exclusions, { type: 'ingredient', id: ing.id }] });
                    setQuery('');
                  }}
                >
                  <Icon name="plus" size={15} />
                  {ing.name}
                </button>
              ))}
              {showFree ? (
                <button
                  type="button"
                  className="chip chip--free"
                  onClick={() => {
                    set({ exclusions: [...value.exclusions, { type: 'text', text: query.trim() }] });
                    setQuery('');
                  }}
                >
                  <Icon name="plus" size={15} />「{query.trim()}」を除外する（マスタにない語）
                </button>
              ) : null}
            </div>
          ) : null}
          {allergenHits.length > 0 ? (
            <p className="field-note">アレルゲンとして除外すると、加工品・調味料に入っている分も除きます。</p>
          ) : null}
          {freeTargets ? <p className="field-note">「{query.trim()}」：{textTargetsNote(freeTargets, catalog)}</p> : null}
        </div>
        {value.exclusions.some((e) => e.type !== 'allergen') ? (
          <ul className="removable">
            {value.exclusions.map((e, i) =>
              e.type === 'allergen' ? null : (
                <li key={`${e.type}-${e.type === 'ingredient' ? e.id : e.text}`}>
                  <span>{e.type === 'ingredient' ? (catalog.ingredientById.get(e.id)?.name ?? e.id) : `「${e.text}」`}</span>
                  <button type="button" className="icon-btn" aria-label={`除外から外す：${e.type === 'ingredient' ? (catalog.ingredientById.get(e.id)?.name ?? e.id) : e.text}`} onClick={() => removeAt(i)}>
                    <Icon name="close" size={16} />
                  </button>
                </li>
              ),
            )}
          </ul>
        ) : null}
      </fieldset>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 定番
// ---------------------------------------------------------------------------

const PROTEIN_ORDER: Protein[] = ['chicken', 'pork', 'beef', 'ground', 'fish', 'seafood', 'egg', 'tofu', 'none'];

/**
 * 名前だけで加える定番（マスタにない料理）の判定。エンジンが作る自由入力の定番（材料がわからない主菜、state.ts の customDish）と
 * 同じ形の料理で checkDishSafety を呼ぶ。名前に除外の語（「卵とじ」の卵など）が入っていれば「除外」、アレルギーの除外があれば「要確認」。
 */
export function customDishSafety(name: string, household: Household, catalog: Catalog): 'ok' | 'excluded' | 'uncertain' {
  const dish: Dish = {
    id: 'custom_draft',
    name: name.trim(),
    role: 'main',
    protein: 'none',
    genre: 'wa',
    minutes: 30,
    ingredients: [],
    kidFriendly: true,
    spicy: false,
    tags: ['custom'],
    custom: true,
  };
  return checkDishSafety(dish, household, catalog).status;
}

function SafetyFlag({ status }: { status: 'ok' | 'excluded' | 'uncertain' }) {
  if (status === 'excluded') return <span className="chip-flag">除外</span>;
  if (status === 'uncertain') return <span className="chip-flag">要確認</span>;
  return null;
}

export function DishPicker({
  catalog,
  household,
  selectedIds,
  customNames,
  onChange,
}: {
  catalog: Catalog;
  /** 除外の印を付けるための、入力中の世帯。 */
  household: Household;
  selectedIds: string[];
  customNames: string[];
  onChange: (ids: string[], customNames: string[]) => void;
}) {
  const [query, setQuery] = useDraftText('favorite-search');
  const [showHidden, setShowHidden] = useState(false);
  const q = normalizeForSearch(query);
  const safety = useMemo(() => {
    const map = new Map<string, 'ok' | 'excluded' | 'uncertain'>();
    for (const d of catalog.dishes) map.set(d.id, checkDishSafety(d, household, catalog).status);
    return map;
  }, [catalog, household]);
  // 国の料理の好み（入力中の世帯の設定）。「よく出す」「ときどき」の国の料理を先に出し、「出さない」にした国の料理は、
  // ふだんの一覧から外して下にたたむ（献立は定番を好みより優先するので、定番には選べる）。
  const levelOf = (d: Dish) => cuisineLevel(household.settings, d.genre);
  const rankOf = (d: Dish) => ({ often: 0, sometimes: 1, never: 2 })[levelOf(d)];

  const matches = q
    ? catalog.dishes
        .filter((d) => normalizeForSearch(d.name).includes(q))
        .sort(
          (a, b) =>
            Number(b.role === 'main') - Number(a.role === 'main') || rankOf(a) - rankOf(b) || a.name.length - b.name.length,
        )
    : [];
  const exact = q && catalog.dishes.some((d) => normalizeForSearch(d.name) === q);
  const customTaken = customNames.some((n) => normalizeForSearch(n) === q);
  const total = selectedIds.length + customNames.length;
  // 名前だけで加える料理も、マスタの料理と同じく、除外に当たれば「除外」として加えられないようにする。
  const querySafety = q && !exact && !customTaken ? customDishSafety(query, household, catalog) : 'ok';

  const toggle = (id: string) =>
    onChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id], customNames);

  /** neverNote：「出さない」にした国の料理に、そう添える（名前で探したとき。たたんだ一覧の中では添えない）。 */
  const dishChip = (d: Dish, neverNote = false) => {
    const s = safety.get(d.id) ?? 'ok';
    const on = selectedIds.includes(d.id);
    return (
      <button
        key={d.id}
        type="button"
        className={cls('chip', 'chip--toggle', s !== 'ok' && 'is-flagged')}
        aria-pressed={on}
        disabled={s === 'excluded' && !on}
        onClick={() => toggle(d.id)}
      >
        {on ? <Icon name="check" size={15} /> : null}
        <NameText name={d.name} />
        {s === 'excluded' ? <span className="chip-flag">除外</span> : s === 'uncertain' ? <span className="chip-flag">要確認</span> : null}
        {neverNote && levelOf(d) === 'never' ? <span className="chip-note">出さない国</span> : null}
      </button>
    );
  };

  const mains = catalog.dishes.filter((d) => d.role === 'main');
  const hiddenMains = mains.filter((d) => levelOf(d) === 'never');
  const groups = PROTEIN_ORDER.map((p) => ({
    protein: p,
    // 並びは、よく出す国 → ときどきの国の順（同じなら、マスタの順）。
    dishes: mains.filter((d) => d.protein === p && levelOf(d) !== 'never').sort((a, b) => rankOf(a) - rankOf(b)),
  })).filter((g) => g.dishes.length > 0);

  return (
    <div className="dish-picker">
      <div className="picked" aria-live="polite">
        <p className="picked-count num">
          選んだ定番：<strong>{total}品</strong>
          {total < 5 ? '（5品以上がおすすめです）' : ''}
        </p>
        {total > 0 ? (
          <ul className="removable">
            {selectedIds.map((id) => (
              <li key={id}>
                <span>{catalog.dishById.get(id)?.name ?? id}</span>
                <button type="button" className="icon-btn" aria-label={`定番から外す：${catalog.dishById.get(id)?.name ?? id}`} onClick={() => toggle(id)}>
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
            {customNames.map((n) => (
              <li key={`custom-${n}`}>
                <span>
                  {n}（マスタにない料理）
                  <SafetyFlag status={customDishSafety(n, household, catalog)} />
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`定番から外す：${n}`}
                  onClick={() => onChange(selectedIds, customNames.filter((x) => x !== n))}
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="search">
        <Icon name="search" size={18} />
        <input
          id="favorite-search"
          className="text-input"
          type="search"
          aria-label="料理の名前で探す"
          placeholder="料理の名前で探す（例：生姜焼き）"
          value={query}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {q ? (
        <div className="results" role="group" aria-label="料理の候補">
          {matches.slice(0, 16).map((d) => dishChip(d, true))}
          {!exact && !customTaken ? (
            <button
              type="button"
              className={cls('chip', 'chip--free', querySafety !== 'ok' && 'is-flagged')}
              disabled={querySafety === 'excluded'}
              onClick={() => {
                onChange(selectedIds, [...customNames, query.trim()]);
                setQuery('');
              }}
            >
              <Icon name="plus" size={15} />「{query.trim()}」を追加（マスタにない料理）
              <SafetyFlag status={querySafety} />
            </button>
          ) : null}
          {querySafety === 'excluded' ? (
            <p className="hint">「{query.trim()}」は、名前が家族の除外に当たるので、定番に加えられません。</p>
          ) : matches.length === 0 ? (
            <p className="hint">
              マスタに見つかりませんでした。名前だけで追加できます（材料がわからないので、アレルギーの除外がある家族では「要確認」になり、献立には出ません）。
            </p>
          ) : null}
        </div>
      ) : (
        <div className="dish-groups">
          {groups.map((g) => (
            <section key={g.protein} className="dish-group" aria-label={PROTEIN_LABEL[g.protein]}>
              <h4 className="dish-group-title">
                <Art name={PROTEIN_ART[g.protein]} size={34} />
                {g.protein === 'none' ? 'そのほか' : PROTEIN_LABEL[g.protein]}
              </h4>
              <div className="chip-grid">{g.dishes.map((d) => dishChip(d))}</div>
            </section>
          ))}
          {hiddenMains.length > 0 ? (
            <div className="dish-hidden">
              <button type="button" className="text-btn" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
                出さない国の料理（{hiddenMains.length}品）
                <Icon name={showHidden ? 'chevronUp' : 'chevronDown'} size={16} />
              </button>
              {showHidden ? (
                <>
                  <p className="hint">「国の料理」で「出さない」にした国の料理です。定番に選んだ料理は、献立に出します。</p>
                  <div className="chip-grid" role="group" aria-label="出さない国の料理">
                    {hiddenMains.map((d) => dishChip(d))}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
      <p className="hint">
        「除外」は家族の除外に当たる料理、「要確認」は銘柄で原材料が変わる物を使う料理と、材料がわからない料理（名前だけで加えた料理）です。
      </p>
    </div>
  );
}
