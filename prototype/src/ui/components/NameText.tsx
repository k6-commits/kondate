// 料理の名前。せまい所では、意味の切れ目（nameParts）でだけ折り返す（CSS は .name-text。どこにも入らない長い語だけ、途中で折る）。
import { Fragment } from 'react';
import { nameParts } from '../nameParts';
import { joined } from './Breaks';

export function NameText({ name }: { name: string }) {
  return (
    <span className="name-text">
      {nameParts(name).map((part, i) => (
        <Fragment key={i}>
          {i > 0 ? <wbr /> : null}
          {joined(part)}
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
