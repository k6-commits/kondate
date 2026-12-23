// 料理の名前。せまい所では、意味の切れ目（nameParts）でだけ折り返す（CSS は .name-text。どこにも入らない長い語だけ、途中で折る）。
import { Fragment } from 'react';
import { nameParts } from '../nameParts';

export function NameText({ name }: { name: string }) {
  return (
    <span className="name-text">
      {nameParts(name).map((part, i) => (
        <Fragment key={i}>
          {i > 0 ? <wbr /> : null}
          {part}
        </Fragment>
      ))}
    </span>
  );
}
