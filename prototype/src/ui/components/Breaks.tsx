// 句読点の所でだけ折り返す文。CSS の word-break: keep-all（言葉の途中で折らない）の箱に入れる文は、これで出す。
//
// iPhone の keep-all は、「、」や「：」のあとでも折らず、空白と <wbr> の所だけで折る（iOS 16.4〜26.5 で確かめた。Chrome は「、」のあとで折る）。
// 何も置かないと、文の全体がひとつの長い言葉になって、行の終わりの1文字だけが次の行に落ちたり、箱からはみ出したりする。
// 料理の名前は NameText、作り方の文は CookSheet の Phrases で分ける。
//
// 新しい WebKit（macOS 27 で確かめた）は、逆に、句読点とかっこのあとなら、どこでも折る（「夕食なし（」「約1,」で行が終わる。
// https://bugs.webkit.org/show_bug.cgi?id=312099）。文字のかたまり（テキストノード）の最後の文字のあとでは折らないので、joined で分けて出す。
import { Fragment } from 'react';
import type { ReactNode } from 'react';

/** 「、」「。」「：」「・」のあとと、「（」「［」の前で分ける（つなげると、もとの文と同じ）。閉じるかっこの前では分けない。 */
export function breakParts(text: string): string[] {
  return text
    .replace(/[、。：・](?![」』）］])/g, '$&\n')
    .replace(/[（［]/g, '\n$&')
    .split('\n')
    .filter((part) => part !== '');
}

/**
 * 折ってはいけない言葉（breakParts などで分けた1つ、日付、金額）を、句読点とかっこのあとで分ける。並べて出すと、もとの文と同じに見える。
 * 「約1,420円」「1.5cm角」のような、数の中に点のある言葉は、分けずに、折れない箱に入れる（分けると、読み上げで数が2つに切れる）。
 */
export function joined(text: string): ReactNode[] {
  return text.split(/(\S*\d[.,/:]\d\S*)/).flatMap<ReactNode>((piece, i) =>
    i % 2 === 1
      ? [
          <span key={i} className="together">
            {piece}
          </span>,
        ]
      : piece.replace(/[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}](?=\S)/gu, '$&\n').split('\n'),
  );
}

export function Breaks({ text }: { text: string }) {
  return breakParts(text).map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? <wbr /> : null}
      {joined(part)}
    </Fragment>
  ));
}
