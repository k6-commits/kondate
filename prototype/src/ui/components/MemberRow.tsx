// 家族と設定の、1人分の行：丸（今日の輪）と名前と、目的・除外の絵。押すと、その人の画面が開く（まだなら、体の設定から）。
import type { Catalog, Exclusion, Member } from '../../engine';
import { ingredientArt } from '../art';
import { GOAL_ART, GOAL_LABEL, allergenArt, allergenShort, eatsWithUs } from '../personal';
import type { Person } from '../personal';
import { cls } from '../lib';
import { Art } from './Art';
import { exclusionLine, memberLine } from './Forms';
import { Who } from './Who';

/** 行に出す除外の札の数（多い人は「＋3」にまとめる）。 */
const MAX_CHIPS = 4;

function chipOf(e: Exclusion, catalog: Catalog): { key: string; name: string; art: string | null; severe: boolean } {
  if (e.type === 'allergen') {
    const a = catalog.allergens.find((x) => x.id === e.id);
    return { key: `a-${e.id}`, name: a ? allergenShort(a) : e.id, art: allergenArt(e.id), severe: !!e.severe };
  }
  if (e.type === 'ingredient') return { key: `i-${e.id}`, name: catalog.ingredientById.get(e.id)?.name ?? e.id, art: ingredientArt(e.id), severe: false };
  return { key: `t-${e.text}`, name: e.text, art: null, severe: false };
}

export function MemberRow({ member, person, mark, catalog, onOpen }: { member: Member; person: Person | undefined; mark: Person['mark']; catalog: Catalog; onOpen?: () => void }) {
  const chips = member.exclusions.map((e) => chipOf(e, catalog));
  const goal = member.body && member.body.goal !== 'keep' ? member.body.goal : null;
  // 1歳未満の除外は、献立には使わない。絵だけだと「除いている」と読めるので、その文を見せる。
  const unused = !eatsWithUs(member) && chips.length > 0;
  const inside = (
    <>
      <Who mark={mark} ring={person?.ring} size={44} />
      <span className="member-main">
        <span className="member-name">{member.nickname}</span>
        <span className="sr-only member-sub">{memberLine(member)}</span>
        <span className={cls('member-ex', !unused && 'sr-only')}>{exclusionLine(member, catalog)}</span>
        {goal ? <span className="sr-only">目的：{GOAL_LABEL[goal]}</span> : null}
        {!unused && (goal || chips.length > 0) ? (
          <span className="member-chips" aria-hidden="true">
            {goal ? <Art name={GOAL_ART[goal]} size={26} /> : null}
            {chips.slice(0, MAX_CHIPS).map((c) => (
              <span key={c.key} className={cls('member-chip', c.severe && 'is-severe')}>
                {c.art ? <Art name={c.art} size={20} /> : null}
                {c.name}
              </span>
            ))}
            {chips.length > MAX_CHIPS ? <span className="member-chip">＋{chips.length - MAX_CHIPS}</span> : null}
          </span>
        ) : null}
      </span>
    </>
  );
  return onOpen && eatsWithUs(member) ? (
    <button type="button" className="member-open" onClick={onOpen}>
      {inside}
    </button>
  ) : (
    <div className="member-open">{inside}</div>
  );
}
