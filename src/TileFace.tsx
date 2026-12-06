import type { TileDefinition } from './tiles';

export default function TileFace({
  tile,
  compact = false,
  decorative = true,
}: {
  tile: TileDefinition;
  compact?: boolean;
  decorative?: boolean;
}) {
  return (
    <span className={`tile-face${compact ? ' compact' : ''}`} aria-hidden={decorative || undefined}>
      <img src={tile.imageSrc} alt={decorative ? '' : tile.label} />
    </span>
  );
}
