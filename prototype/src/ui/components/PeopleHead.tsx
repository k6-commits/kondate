// 本人の画面の見出し：家族の丸。押すと、その人の画面に替わる。いま見ている人は、名前と、設定のしるし（えんぴつ）を付ける。
import type { Person } from '../personal';
import { ASK_NOTE } from '../personal';
import { cls } from '../lib';
import { Icon } from './Icon';
import { Who } from './Who';

/** 名前も出せる人数（これより多いと、360px の幅に入らない）。 */
const WITH_NAME = 5;

export function PeopleHead({ people, active, onPick, onSet }: { people: Person[]; active: string; onPick: (id: string) => void; onSet: () => void }) {
  return (
    <div className={cls('people-head', people.length > WITH_NAME && 'is-many')} role="group" aria-label="家族">
      {people.map(({ member, mark, ring, ask }) =>
        member.id === active ? (
          <button key={member.id} type="button" className="who-pill" aria-label={`${member.nickname}の設定`} onClick={onSet}>
            <Who mark={mark} ring={ring} dot={!!ask} size={34} />
            <span className="who-name">{member.nickname}</span>
            <Icon name="edit" size={16} />
          </button>
        ) : (
          <button key={member.id} type="button" className="who-btn" aria-label={ask ? `${member.nickname}、${ASK_NOTE}` : member.nickname} onClick={() => onPick(member.id)}>
            <Who mark={mark} ring={ring} dot={!!ask} size={34} />
          </button>
        ),
      )}
    </div>
  );
}
