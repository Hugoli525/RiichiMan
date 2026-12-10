import { useLayoutEffect, useMemo, useRef } from 'react';
import { Accessibility, defaultPreset, type DragOverEvent, type DragStartEvent } from '@dnd-kit/dom';
import { useDroppable, type DragEndEvent } from '@dnd-kit/react';
import type { TileGroupId, TileInsertion } from '../../mahjong/state';
import type { Translate } from '../../i18n/messages';
import { getTile } from '../../mahjong/tiles';

type TileSource =
  | { kind: 'palette-tile'; tileId: string }
  | { kind: 'selected-tile'; group: TileGroupId; instanceId: string };

type DropDestination = {
  group: TileGroupId;
  insertion?: TileInsertion;
};

export function useTileDragPlugins(translate: Translate) {
  const currentTranslation = useRef(translate);
  useLayoutEffect(() => {
    currentTranslation.current = translate;
  }, [translate]);

  return useMemo(() => {
    // The library registers announcement callbacks once. Read the current language when they run.
    const t: Translate = (message, values) => currentTranslation.current(message, values);
    const tileName = (tileId: unknown) => t((typeof tileId === 'string' && getTile(tileId)?.label) || 'Tile');
    const destinationName = (group: unknown) => t(group === null ? 'the hand area' : 'a meld');

    return [
      ...defaultPreset.plugins.filter((plugin) => plugin !== Accessibility),
      Accessibility.configure({
        announcements: {
          dragstart({ operation: { source } }: Parameters<DragStartEvent>[0]) {
            if (source) return t('Picked up {tile}.', { tile: tileName(source.data.tileId) });
          },
          dragover({ operation: { source, target } }: Parameters<DragOverEvent>[0]) {
            if (!source) return;
            const tile = tileName(source.data.tileId);
            if (!target) return t('{tile} is outside the hand and melds.', { tile });
            const destination = destinationName(target.data.group);
            return t('{tile} is over {destination}.', { tile, destination });
          },
          dragend({ operation: { source, target }, canceled }: Parameters<DragEndEvent>[0]) {
            if (!source) return;
            const tile = tileName(source.data.tileId);
            if (canceled) return t('Cancelled dragging {tile}.', { tile });
            if (!target) return t('Dropped {tile}.', { tile });
            const destination = destinationName(target.data.group);
            return t('Dropped {tile} in {destination}.', { tile, destination });
          },
        },
      }),
    ];
  }, []);
}

export function useTileDropTarget(group: TileGroupId, instanceId?: string) {
  const data = { group, instanceId };
  const drop = useDroppable({
    id: JSON.stringify(['tile-target', group, instanceId]),
    accept: ['palette-tile', 'selected-tile'],
    data,
  });

  return {
    ...drop,
    attributes: {
      'data-tile-drop-group': group ?? '',
      'data-tile-drop-instance': instanceId,
    },
  };
}

function pointerDestination(event: MouseEvent): DropDestination | null {
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  const target = hit?.closest<HTMLElement>('[data-tile-drop-group]');
  if (!target) return null;

  const group = target.dataset.tileDropGroup || null;
  const instanceId = target.dataset.tileDropInstance;
  if (!instanceId) return { group };

  const { left, width } = target.getBoundingClientRect();
  return {
    group,
    insertion: {
      targetInstanceId: instanceId,
      placement: event.clientX < left + width / 2 ? 'before' : 'after',
    },
  };
}

// Use the rendered drop area under the pointer. Collision detection can also
// report an overlapping tile when the pointer itself is outside the group.
export function readTileDrop(event: Parameters<DragEndEvent>[0]) {
  if (event.canceled) return null;

  const data = event.operation.source?.data;
  let source: TileSource;
  if (data?.kind === 'palette-tile' && typeof data.tileId === 'string') {
    source = { kind: data.kind, tileId: data.tileId };
  } else if (
    data?.kind === 'selected-tile' &&
    typeof data.instanceId === 'string' &&
    (typeof data.group === 'string' || data.group === null)
  ) {
    source = { kind: data.kind, group: data.group, instanceId: data.instanceId };
  } else {
    return null;
  }

  const { nativeEvent } = event;
  if (nativeEvent instanceof MouseEvent && typeof document.elementFromPoint === 'function') {
    return { source, destination: pointerDestination(nativeEvent) };
  }

  // The keyboard sensor supplies a registered target instead of pointer coordinates.
  const target = event.operation.target?.data;
  if (target?.group !== null && typeof target?.group !== 'string') return { source, destination: null };
  const destination: DropDestination = { group: target.group };
  if (typeof target.instanceId === 'string') {
    destination.insertion = { targetInstanceId: target.instanceId, placement: 'before' };
  }
  return { source, destination };
}
