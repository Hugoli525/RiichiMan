import type { TileDefinition } from '../mahjong/tiles';
import { useLanguage } from '../i18n/language';

export default function TileFace({
  tile,
  compact = false,
  decorative = true,
}: {
  tile: TileDefinition;
  compact?: boolean;
  decorative?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <span className={`tile-face${compact ? ' compact' : ''}`} aria-hidden={decorative || undefined}>
      <img src={tile.imageSrc} alt={decorative ? '' : t(tile.label)} />
    </span>
  );
}
