import { describe, expect, it } from 'vitest';
import { Road } from '../src/drive.ts';

const drive = (road: Road, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) road.update(1 / 60, 1);
};

describe('the road', () => {
  it('never decides for the player, however long they think', () => {
    const road = new Road();
    road.order('start');
    drive(road, 5);
    road.order('man');
    drive(road, 600);
    expect(road.man).toBeGreaterThan(14);
    expect(road.behind).toBe(0);
    road.order('slow');
    drive(road, 600);
    expect(road.man).toBeGreaterThan(9);
  });

  it('drives past, then keeps him in the mirror', () => {
    const road = new Road();
    road.order('start');
    road.order('man');
    drive(road, 20);
    road.order('go');
    drive(road, 6);
    expect(road.man).toBe(-1);
    expect(road.behind).toBeGreaterThan(5);
  });

  it('comes to a full stop before him', () => {
    const road = new Road();
    road.order('start');
    road.order('man');
    drive(road, 8);
    road.order('stop');
    drive(road, 4);
    expect(road.speed).toBe(0);
    expect(road.man).toBeGreaterThan(0);
  });
});
