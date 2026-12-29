// 句読点の所でだけ折り返す文。CSS の word-break: keep-all（言葉の途中で折らない）の箱に入れる文は、これで出す。
//
// iPhone の keep-all は、「、」や「：」のあとでも折らず、空白と <wbr> の所だけで折る（iOS 16.4〜26.5 で確かめた。Chrome は「、」のあとで折る）。
// 何も置かないと、文の全体がひとつの長い言葉になって、行の終わりの1文字だけが次の行に落ちたり、箱からはみ出したりする。
// 料理の名前は NameText、作り方の文は CookSheet の Phrases で分ける。
import { Fragment } from 'react';

/** 「、」「。」「：」「・」のあとと、「（」「［」の前で分ける（つなげると、もとの文と同じ）。閉じるかっこの前では分けない。 */
export function breakParts(text: string): string[] {
  return text
    .replace(/[、。：・](?![」』）］])/g, '$&\n')
    .replace(/[（［]/g, '\n$&')
    .split('\n')
    .filter((part) => part !== '');
}

export function Breaks({ text }: { text: string }) {
  return breakParts(text).map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}
