// 料理の名前。せまい所では、意味の切れ目（nameParts）でだけ折り返す（CSS は .name-text。どこにも入らない長い語だけ、途中で折る）。
import { Fragment } from 'react';
import { nameParts } from '../nameParts';
import { joined } from './Breaks';

/**
 * これ以上の長さの言葉（「（ダウソットカー）」「スパゲッティ」など）は、せまい所では1行に入らないことがある。そのまま折ると、行のはじめに
 * 「）」や「ー」だけが落ちるので、中ではふつうの文の折り方をする箱に入れる（.name-long。入る所では、折れない）。
 */
const LONG = 6;

export function NameText({ name }: { name: string }) {
  return (
    <span className="name-text">
      {nameParts(name).map((part, i) => (
        <Fragment key={i}>
          {i > 0 ? <wbr /> : null}
          {part.length < LONG ? joined(part) : <span className="name-long">{joined(part)}</span>}
        </Fragment>
      ))}
    </span>
  );
}

/**
 * 1食の料理の名前。主菜の下に、ほかの料理を小さく並べる。「／」でつないで1つの文にすると、せまい所で語の途中や「／」の前で折れて、
 * どこからが次の料理か分かりにくい（「／」は、読み上げのための区切りとしてだけ残す）。
 */
export function MealNames({ names }: { names: string[] }) {
  return (
    <span className="meal-names">
      <NameText name={names[0] ?? ''} />
      {names.length > 1 ? (
        <>
          <span className="sr-only">／</span>
          <span className="meal-sides">
            <NameText name={names.slice(1).join('・')} />
          </span>
        </>
      ) : null}
    </span>
  );
}
