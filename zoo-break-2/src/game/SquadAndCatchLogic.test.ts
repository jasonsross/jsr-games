import { describe, expect, it } from 'vitest';
import { ANIMAL_ROSTER } from '../types';
import {
  SquadAndCatchState,
  computeFollowerTargetScale,
  computeNetHeadScale,
  computePinningPoleGeometry,
} from './SquadAndCatchLogic';

describe('SquadAndCatchLogic — Squad Trail, Rescue & Reordering', () => {
  it('starts with Monkey leading and Penguin following', () => {
    const s = new SquadAndCatchState();
    expect(s.squadOrder).toEqual(['monkey', 'penguin']);
    expect(s.activeAnimal).toBe('monkey');
    expect(s.elephantRescued).toBe(false);
    expect(s.netEscapes).toBe(3);
    expect(s.maxNetEscapes).toBe(3);
  });

  it('cannot switch to Elephant before rescuing it', () => {
    const s = new SquadAndCatchState();
    expect(s.switchAnimal('elephant')).toBe(false);
    expect(s.activeAnimal).toBe('monkey');
  });

  it('rescuing Elephant appends it to the squad WITHOUT forcibly switching leader and grants 4th escape', () => {
    const s = new SquadAndCatchState();
    expect(s.rescueElephant()).toBe(true);
    expect(s.elephantRescued).toBe(true);
    expect(s.squadOrder).toEqual(['monkey', 'penguin', 'elephant']);
    expect(s.activeAnimal).toBe('monkey');
    expect(s.maxNetEscapes).toBe(4);
    expect(s.netEscapes).toBe(4);
    // Rescuing twice is a no-op
    expect(s.rescueElephant()).toBe(false);
  });

  it('cycling switchAnimal() with 3 squad members rotates through ALL 3 including Elephant', () => {
    const s = new SquadAndCatchState();
    s.rescueElephant();
    expect(s.activeAnimal).toBe('monkey');

    expect(s.switchAnimal()).toBe(true);
    expect(s.activeAnimal).toBe('penguin');
    expect(s.squadOrder).toEqual(['penguin', 'elephant', 'monkey']);

    expect(s.switchAnimal()).toBe(true);
    expect(s.activeAnimal).toBe('elephant');
    expect(s.squadOrder).toEqual(['elephant', 'monkey', 'penguin']);

    expect(s.switchAnimal()).toBe(true);
    expect(s.activeAnimal).toBe('monkey');
    expect(s.squadOrder).toEqual(['monkey', 'penguin', 'elephant']);
  });

  it('direct switchAnimal("elephant") promotes Elephant to index 0 after rescue', () => {
    const s = new SquadAndCatchState();
    s.rescueElephant();
    expect(s.switchAnimal('elephant')).toBe(true);
    expect(s.activeAnimal).toBe('elephant');
    expect(s.squadOrder[0]).toBe('elephant');
    expect(s.squadOrder).toHaveLength(3);
  });

  it('scales EVERY trailing follower strictly smaller than the active leader for visual clarity', () => {
    const monkeyH = ANIMAL_ROSTER.monkey.targetHeight; // 1.28m
    const penguinH = ANIMAL_ROSTER.penguin.targetHeight; // 1.10m
    const elephantH = ANIMAL_ROSTER.elephant.targetHeight; // 1.85m

    // When Monkey leads, trailing Elephant MUST scale down below Monkey!
    const eleScaleBehindMonkey = computeFollowerTargetScale('elephant', 'monkey', true);
    expect(eleScaleBehindMonkey).toBeLessThan(0.6);
    expect(eleScaleBehindMonkey * elephantH).toBeLessThan(monkeyH * 0.85);

    // When Penguin leads, trailing Elephant MUST also scale down below Penguin!
    const eleScaleBehindPenguin = computeFollowerTargetScale('elephant', 'penguin', true);
    expect(eleScaleBehindPenguin * elephantH).toBeLessThan(penguinH * 0.85);

    // When Elephant leads, Elephant is full 1.0x and Monkey/Penguin are smaller followers
    expect(computeFollowerTargetScale('elephant', 'elephant', true)).toBe(1.0);
    expect(computeFollowerTargetScale('monkey', 'elephant', true)).toBeCloseTo(0.66, 2);
    expect(computeFollowerTargetScale('penguin', 'elephant', true)).toBeCloseTo(0.66, 2);
  });
});

describe('SquadAndCatchLogic — Net Swipe Pinning & Tap-to-Escape', () => {
  it('traps the leader, blocks switching while trapped, and breaks free after required taps', () => {
    const s = new SquadAndCatchState();
    expect(s.startTrap()).toBe(true);
    expect(s.isTrapped).toBe(true);
    expect(s.switchAnimal('penguin')).toBe(false);

    for (let i = 1; i < s.trapTarget; i++) {
      const res = s.tapEscape();
      expect(res.escaped).toBe(false);
      expect(res.taps).toBe(i);
      expect(s.isTrapped).toBe(true);
    }

    const finalRes = s.tapEscape();
    expect(finalRes.escaped).toBe(true);
    expect(finalRes.needsSoftReset).toBe(false);
    expect(s.isTrapped).toBe(false);
    expect(s.netEscapes).toBe(2);
  });

  it('triggers gentle soft reset on final escape while preserving rescued Elephant', () => {
    const s = new SquadAndCatchState();
    s.rescueElephant();
    expect(s.netEscapes).toBe(4);

    for (let catchIdx = 0; catchIdx < 4; catchIdx++) {
      s.startTrap();
      let res = { escaped: false, needsSoftReset: false, taps: 0, target: s.trapTarget };
      while (!res.escaped) res = s.tapEscape();
      if (catchIdx < 3) {
        expect(res.needsSoftReset).toBe(false);
      } else {
        expect(res.needsSoftReset).toBe(true);
        expect(s.netEscapes).toBe(4);
        expect(s.elephantRescued).toBe(true);
        expect(s.squadOrder).toContain('elephant');
      }
    }
  });

  it('scales keeper net head dynamically to match caught animal size', () => {
    const monkeyNet = computeNetHeadScale('monkey');
    const penguinNet = computeNetHeadScale('penguin');
    const elephantNet = computeNetHeadScale('elephant');
    expect(elephantNet).toBeGreaterThan(monkeyNet);
    expect(monkeyNet).toBeGreaterThanOrEqual(penguinNet);
    expect(elephantNet).toBeGreaterThanOrEqual(2.5);
  });

  it('centers the pinning hoop directly over the animal and keeps both hands collinear on the pole from any angle', () => {
    const animalPos = { x: 2.5, y: 0.4, z: -1.5 };
    for (const yaw of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.75]) {
      const keeperPos = {
        x: animalPos.x - Math.sin(yaw) * 1.75,
        y: animalPos.y,
        z: animalPos.z - Math.cos(yaw) * 1.75,
      };
      const geom = computePinningPoleGeometry(keeperPos, yaw, animalPos, 'monkey');

      // Hoop center is ALWAYS directly on animalPos XZ!
      expect(geom.hoopCenter.x).toBeCloseTo(animalPos.x, 5);
      expect(geom.hoopCenter.z).toBeCloseTo(animalPos.z, 5);

      // Rim attach point sits at exact hoopRadius from hoopCenter!
      const rimDist = Math.hypot(
        geom.rimAttachPoint.x - geom.hoopCenter.x,
        geom.rimAttachPoint.z - geom.hoopCenter.z
      );
      expect(rimDist).toBeCloseTo(geom.hoopRadius, 5);

      // Left hand grip lies collinearly along the pole from rightHandGrip -> rimAttachPoint!
      const ax = geom.leftHandGrip.x - geom.rightHandGrip.x;
      const ay = geom.leftHandGrip.y - geom.rightHandGrip.y;
      const az = geom.leftHandGrip.z - geom.rightHandGrip.z;
      const bx = geom.rimAttachPoint.x - geom.rightHandGrip.x;
      const by = geom.rimAttachPoint.y - geom.rightHandGrip.y;
      const bz = geom.rimAttachPoint.z - geom.rightHandGrip.z;
      const crossMag = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
      expect(crossMag).toBeLessThan(1e-4);
    }
  });
});
