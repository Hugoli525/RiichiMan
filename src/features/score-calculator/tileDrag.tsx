import { createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  Accessibility,
  defaultPreset,
  Feedback,
  PointerActivationConstraints,
  PointerSensor,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/dom';
import { DragDropProvider, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/react';
import { createHandTile, type HandTile } from '../../mahjong/hand';
import type { HandEdit, TileGroupId, TileInsertion } from '../../mahjong/state';
import type { Translate } from '../../i18n/messages';
import { getTile } from '../../mahjong/tiles';

type TileSource =
  | { kind: 'palette-tile'; tileId: string }
  | { kind: 'selected-tile'; group: TileGroupId; instanceId: string };

type DropDestination = {
  group: TileGroupId;
  insertion?: TileInsertion;
};

const TileDragAccessibility = createContext<{
  'aria-describedby': string;
  'aria-roledescription': string;
} | null>(null);

export function TileDragProvider({ t, onEdit, children }: {
  t: Translate;
  onEdit: (edit: HandEdit) => void;
  children: ReactNode;
}) {
  const instructionsId = useId();
  const accessibility = useMemo(() => ({
    'aria-describedby': instructionsId,
    'aria-roledescription': t('draggable'),
  }), [instructionsId, t]);
  const plugins = useTileDragPlugins(t);

  return (
    <DragDropProvider
      plugins={plugins}
      sensors={(defaults) => [
        ...defaults.filter((sensor) => sensor !== PointerSensor),
        PointerSensor.configure({
          activationConstraints() {
            return [new PointerActivationConstraints.Distance({ value: 5 })];
          },
          preventActivation(event, source) {
            // Mobile browsers can redirect a touch in a gap to a nearby button.
            if (event.pointerType !== 'touch' || !source.element) return false;
            const { left, right, top, bottom } = source.element.getBoundingClientRect();
            return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
          },
        }),
      ]}
      onDragEnd={(event, manager) => {
        const edit = editForDrop(event);
        const feedback = manager.plugins.find((plugin) => plugin instanceof Feedback);
        if (feedback) {
          // The drop animation reserves the tile's old space until it finishes.
          feedback.dropAnimation = edit?.type === 'remove-tile' ? null : undefined;
          const draggedTile = event.operation.source?.element;
          if (draggedTile && edit?.type === 'move-tile' && edit.from !== edit.to) {
            // After React renders the edit, a rejected transfer still has its original tile element.
            void manager.renderer.rendering.then(() => {
              if (!draggedTile.isConnected) feedback.dropAnimation = null;
            });
          }
        }
        if (edit) onEdit(edit);
      }}
    >
      <TileDragAccessibility.Provider value={accessibility}>
        <span id={instructionsId} hidden>
          {t('Press Space to pick up a tile. Use the arrow keys to move it, Space to drop it, or Escape to cancel.')}
        </span>
        {children}
      </TileDragAccessibility.Provider>
    </DragDropProvider>
  );
}

export function useWallTileDrag(tileId: string) {
  const accessibility = useContext(TileDragAccessibility);
  const { ref, isDragging } = useDraggable({
    id: `palette-${tileId}`,
    type: 'palette-tile',
    data: { kind: 'palette-tile', tileId },
  });
  return { elementProps: { ...accessibility, ref }, isDragging };
}

export function usePlacedTileDrag(group: TileGroupId, { instanceId, tileId }: HandTile) {
  const accessibility = useContext(TileDragAccessibility);
  const { ref: dragRef, isDragging } = useDraggable({
    id: group === null ? `hand-source-${instanceId}` : `meld-source-${group}-${instanceId}`,
    type: 'selected-tile',
    data: { kind: 'selected-tile', group, instanceId, tileId },
  });
  const { drop, attributes } = useTileDropTarget(group, instanceId);
  const dropRef = drop.ref;
  const ref = useCallback((element: HTMLElement | null) => {
    dragRef(element);
    dropRef(element);
  }, [dragRef, dropRef]);

  return { elementProps: { ...accessibility, ...attributes, ref }, isDragging };
}

export function useTileGroupDrop(group: TileGroupId) {
  const { drop, attributes } = useTileDropTarget(group);
  return { elementProps: { ...attributes, ref: drop.ref }, isDropTarget: drop.isDropTarget };
}

function useTileDragPlugins(translate: Translate) {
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

function useTileDropTarget(group: TileGroupId, instanceId?: string) {
  const data = { group, instanceId };
  const drop = useDroppable({
    id: JSON.stringify(['tile-target', group, instanceId]),
    accept: ['palette-tile', 'selected-tile'],
    data,
  });

  return {
    drop,
    attributes: {
      'data-tile-drop-group': group ?? '',
      'data-tile-drop-instance': instanceId,
    },
  };
}

function insertionInRow(group: HTMLElement, x: number, y: number, draggedElement?: Element): TileInsertion | undefined {
  // The drag feedback moves the source element and leaves a placeholder in the row.
  const tiles = Array.from(group.querySelectorAll<HTMLElement>('[data-tile-drop-instance]'))
    .filter((tile) => tile !== draggedElement)
    .map((tile) => ({ instanceId: tile.dataset.tileDropInstance!, bounds: tile.getBoundingClientRect() }));
  if (!tiles.length) return undefined;

  const distanceToRow = ({ top, bottom }: DOMRect) => Math.max(top - y, y - bottom, 0);
  const nearest = tiles.reduce((closest, tile) =>
    distanceToRow(tile.bounds) < distanceToRow(closest.bounds) ? tile : closest);
  const row = tiles.filter(({ bounds }) => bounds.top < nearest.bounds.bottom && bounds.bottom > nearest.bounds.top);
  const next = row.find(({ bounds }) => x < bounds.left + bounds.width / 2);
  if (next) return { targetInstanceId: next.instanceId, placement: 'before' };

  const last = row.at(-1);
  return last && { targetInstanceId: last.instanceId, placement: 'after' };
}

function pointerDestination(event: MouseEvent, draggedElement?: Element): DropDestination | null {
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  const target = hit?.closest<HTMLElement>('[data-tile-drop-group]');
  if (!target) return null;

  const group = target.dataset.tileDropGroup || null;
  const instanceId = target.dataset.tileDropInstance;
  if (!instanceId) {
    return { group, insertion: insertionInRow(target, event.clientX, event.clientY, draggedElement) };
  }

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
function readTileDrop(event: Parameters<DragEndEvent>[0]) {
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
    return { source, destination: pointerDestination(nativeEvent, event.operation.source?.element) };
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

function editForDrop(event: Parameters<DragEndEvent>[0]): HandEdit | null {
  const drop = readTileDrop(event);
  if (!drop) return null;
  const { source, destination } = drop;

  if (source.kind === 'palette-tile') {
    return destination && { type: 'place-tile', tile: createHandTile(source.tileId), ...destination };
  }
  if (!destination) {
    return { type: 'remove-tile', group: source.group, instanceId: source.instanceId, dropped: true };
  }

  const { group, insertion } = destination;
  return { type: 'move-tile', instanceId: source.instanceId, from: source.group, to: group, insertion };
}
