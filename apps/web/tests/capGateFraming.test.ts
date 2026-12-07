import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA_ANGLES, createFrameProbes, fitCapGateCamera, positionCamera, type SceneWindow } from '../src/components/home/capGateFraming';

const cases: { name: string; width: number; height: number; slot: SceneWindow }[] = [
  { name: 'small mobile', width: 320, height: 1240, slot: { x: 16, y: 640, width: 288, height: 280 } },
  { name: 'mobile', width: 390, height: 1120, slot: { x: 16, y: 560, width: 358, height: 280 } },
  { name: 'below mobile breakpoint', width: 759, height: 1080, slot: { x: 32, y: 420, width: 695, height: 400 } },
  { name: 'tablet desktop split', width: 760, height: 900, slot: { x: 330, y: 200, width: 398, height: 320 } },
  { name: 'desktop', width: 1440, height: 880, slot: { x: 624, y: 200, width: 688, height: 360 } },
  { name: 'ultrawide', width: 2560, height: 880, slot: { x: 1168, y: 200, width: 712, height: 360 } },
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
