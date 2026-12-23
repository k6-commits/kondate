// 食べものの絵（src/ui/art）。絵は名前の文字に添えるもので、名前の代わりにはしない（読み上げは文字だけ。alt は空）。
import { artUrl } from '../art';
import { cls } from '../lib';

/** 絵ひとつ。size は画面での大きさ（px）。絵がなければ何も出さない。 */
export function Art({ name, size, className }: { name: string | null; size: number; className?: string }) {
  const url = name ? artUrl(name) : undefined;
  if (!url) return null;
  return <img className={cls('art', className)} src={url} alt="" width={size} height={size} decoding="async" draggable={false} />;
}

/** 料理の絵：いちばん主なものを大きく、ほかの2つまでを、手前に小さく重ねる。 */
export function ArtCluster({ names, size, className }: { names: string[]; size: number; className?: string }) {
  const shown = names.filter((n) => artUrl(n)).slice(0, 3);
  if (shown.length === 0) return null;
  return (
    <span className={cls('art-cluster', className)} data-count={shown.length} style={{ width: size, height: size }} aria-hidden="true">
      {shown.map((n) => (
        <Art key={n} name={n} size={size} />
      ))}
    </span>
  );
}
