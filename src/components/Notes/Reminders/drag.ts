import {closestCenter, type CollisionDetection, type KeyboardCoordinateGetter, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors} from '@dnd-kit/core';

import type {LaneId} from './model';

/** Columns are places to drop on as well; their ids can't be mistaken for a reminder's. */
export const laneKey = (lane: LaneId) => `lane:${lane}`;
export const laneIn = (key: unknown) => (typeof key === 'string' && key.startsWith('lane:') ? (key.slice(5) as LaneId) : null);

/** How far beside a column still counts as on it */
const NEAR = 40;

/** For a finger: slow enough to stop at the next column */
export const SLOWLY = {acceleration: 2.5};

/** The column the pointer is over or right beside, and of its cards the one closest by. */
export const nearest: CollisionDetection = args => {
  const {collisionRect: box, droppableContainers, droppableRects, pointerCoordinates} = args;
  const {x, y} = pointerCoordinates || {x: box.left + box.width / 2, y: box.top + box.height / 2};
  const [lane] = droppableContainers
    .flatMap(({id}) => {
      const at = laneIn(id) ? droppableRects.get(id) : null;
      return at && y >= at.top - NEAR && y <= at.bottom + NEAR ? [{far: Math.max(at.left - x, 0, x - at.right), id}] : [];
    })
    .filter(({far}) => far <= NEAR)
    .sort((a, b) => a.far - b.far);
  if (!lane) return [];
  const cards = droppableContainers.filter(each => !laneIn(each.id) && laneKey(each.data.current?.lane) === lane.id);
  const [card] = closestCenter({...args, droppableContainers: cards});
  return card ? [card, {id: lane.id}] : [{id: lane.id}];
};

/** With the arrows: up and down past the other cards, left and right to the columns beside it. */
const byArrows: KeyboardCoordinateGetter = (e, {context: {collisionRect: box, droppableContainers, droppableRects}}) => {
  const by = {ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1]}[e.code];
  if (!by || !box) return;
  e.preventDefault();
  const centre = {x: box.left + box.width / 2, y: box.top + box.height / 2};
  const places = droppableContainers.getEnabled().flatMap(({data, id}) => {
    const at = droppableRects.get(id);
    return at ? [{at, id, lane: (laneIn(id) || data.current?.lane) as LaneId}] : [];
  });
  const lanes = places.filter(({id}) => laneIn(id)).sort((a, b) => a.at.left - b.at.left);
  const here = lanes.findIndex(({at}) => centre.x >= at.left && centre.x <= at.right);
  if (by[0]) {
    const to = lanes[here + by[0]]?.at;
    return to && {x: to.left + (to.width - box.width) / 2, y: Math.max(to.top, Math.min(box.top, to.bottom - box.height))};
  }
  const cards = places.filter(({id, lane}) => !laneIn(id) && lane === lanes[here]?.lane).map(({at}) => at.top + at.height / 2);
  const next = by[1] > 0 ? Math.min(...cards.filter(y => y > centre.y + 1)) : Math.max(...cards.filter(y => y < centre.y - 1));
  return Number.isFinite(next) ? {x: box.left, y: next - box.height / 2} : undefined;
};

/** With the mouse after a few pixels, with a finger after holding it, with the keyboard by the space bar. */
export function useDragging() {
  return useSensors(
    useSensor(MouseSensor, {activationConstraint: {distance: 8}}),
    useSensor(TouchSensor, {activationConstraint: {delay: 250, tolerance: 8}}),
    useSensor(KeyboardSensor, {coordinateGetter: byArrows, keyboardCodes: {cancel: ['Escape'], end: ['Space', 'Enter', 'Tab'], start: ['Space']}}),
  );
}
