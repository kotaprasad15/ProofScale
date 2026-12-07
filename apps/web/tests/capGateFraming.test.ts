import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA_ANGLES, createFrameProbes, fitCapGateCamera, positionCamera, type SceneWindow } from '../src/components/home/capGateFraming';

const cases: { name: string; width: number; height: number; slot: SceneWindow }[] = [
  { name: 'small mobile', width: 320, height: 1180, slot: { x: 16, y: 600, width: 288, height: 320 } },
  { name: 'mobile', width: 390, height: 1100, slot: { x: 16, y: 530, width: 358, height: 320 } },
  { name: 'below mobile breakpoint', width: 759, height: 1080, slot: { x: 32, y: 380, width: 695, height: 460 } },
  { name: 'tablet desktop split', width: 760, height: 900, slot: { x: 330, y: 127, width: 414, height: 360 } },
  { name: 'desktop', width: 1440, height: 840, slot: { x: 612, y: 127, width: 805, height: 440 } },
  { name: 'ultrawide', width: 2560, height: 840, slot: { x: 1176, y: 127, width: 1368, height: 440 } },
];

for (const { name, width, height, slot } of cases) {
  test(`full stream, rejection branch and target fit: ${name}`, () => {
    const camera = new PerspectiveCamera(38, 1, .1, 2048);
    const probes = createFrameProbes();
    const distance = fitCapGateCamera(camera, width, height, slot, probes);
    assert.ok(Number.isFinite(distance) && distance > 12);
    assert.equal(camera.view?.width, width, 'use the whole hero canvas');
    assert.equal(camera.view?.height, height);
    for (const angle of CAMERA_ANGLES) {
      positionCamera(camera, distance, angle);
      for (const point of probes) {
        const p = new Vector3().copy(point).project(camera);
        const x = (p.x + 1) * width / 2, y = (1 - p.y) * height / 2;
        assert.ok(x >= slot.x && x <= slot.x + slot.width, `x=${x} clipped`);
        assert.ok(y >= slot.y && y <= slot.y + slot.height, `y=${y} clipped`);
        assert.ok(p.z > -1 && p.z < 1, 'within camera depth range');
      }
    }
    if (width < 760) assert.ok(camera.view!.offsetY < 0, 'shift the scene below the copy');
    else assert.ok(camera.view!.offsetX < 0, 'shift the scene to the right');
  });
}

test('desktop framing makes the gate visibly larger, without growing the hero', () => {
  const camera = new PerspectiveCamera(38, 1, .1, 2048);
  const distance = fitCapGateCamera(camera, 1440, 840, { x: 612, y: 127, width: 805, height: 440 });
  positionCamera(camera, distance, .84);
  const ring = Array.from({ length: 97 }, (_, i) => new Vector3(0, Math.cos(i / 96 * Math.PI * 2) * 2.2, Math.sin(i / 96 * Math.PI * 2) * 2.2).project(camera));
  const height = (Math.max(...ring.map(p => p.y)) - Math.min(...ring.map(p => p.y))) * 840 / 2;
  // Previously 155px at this desktop size; increasing empty space isn't enough.
  assert.ok(height >= 205, `gate is only ${height}px tall`);
});
