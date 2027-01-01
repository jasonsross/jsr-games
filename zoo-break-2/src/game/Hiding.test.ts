import { describe, expect, it } from 'vitest';
import { ANIMAL_ROSTER } from '../types';
import { doorTowards, farthestDoor, findDoors, isPushingInto, nearestDoor } from './Hiding';

// A path runs along x; the bush stands just above it.
const spot = { x: 0, z: 1, r: 0.6 };
const bush = { ...spot, doors: findDoors(spot, 0.46, (_, z) => z < 0.2) };

it('small animals fit in a bush, the elephant does not', () => {
  expect(ANIMAL_ROSTER.monkey.canHide).toBe(true);
  expect(ANIMAL_ROSTER.penguin.canHide).toBe(true);
  expect(ANIMAL_ROSTER.elephant.canHide).toBe(false);
});

describe('getting in', () => {
  it('needs you to push into the bush, not just brush past', () => {
    expect(isPushingInto(spot, 0, -0.08, 0, 1, 0.46)).toBe(true);
    expect(isPushingInto(spot, 0, -0.08, 1, 0, 0.46)).toBe(false);
    expect(isPushingInto(spot, 0, -0.08, 0, 0, 0.46)).toBe(false);
    expect(isPushingInto(spot, 0, -1, 0, 1, 0.46)).toBe(false);
  });
});

describe('getting out', () => {
  it('only offers places you can stand', () => {
    expect(bush.doors.length).toBeGreaterThan(3);
    expect(bush.doors.every((d) => d.z < 0.2)).toBe(true);
  });

  it('follows where you steer, and stays put if you keep pushing in', () => {
    expect(doorTowards(bush, 0, -1)!.z).toBeLessThan(0);
    expect(doorTowards(bush, 1, -1)!.x).toBeGreaterThan(0);
    expect(doorTowards(bush, 0, 1)).toBeNull();
  });

  it('tumbles out on the side away from the keeper', () => {
    const keeper = { x: 2, z: 0 };
    expect(farthestDoor(bush, keeper).x).toBeLessThan(0);
    expect(nearestDoor(bush, keeper).x).toBeGreaterThan(0);
  });
});
