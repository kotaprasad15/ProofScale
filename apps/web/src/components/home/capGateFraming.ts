import { PerspectiveCamera, Vector3 } from 'three';

export interface SceneWindow { x: number; y: number; width: number; height: number }
export const CAMERA_AIM = new Vector3(.35, 0, 0);
export const CAMERA_ANGLES = [.77, .84, .91] as const;
export const REQUEST_RADIUS = 1.85;
export const OVERFLOW_SPREAD = .45;
export const OVERFLOW_TRAVEL = 3.2;

/** Bound the actual stream, rejected branch, rotating box and label anchors. */
export function createFrameProbes() {
  const probes: Vector3[] = [];
  const branchRadius = REQUEST_RADIUS + OVERFLOW_SPREAD * OVERFLOW_TRAVEL;
  for (const [x, radius] of [[-9, REQUEST_RADIUS], [-4, REQUEST_RADIUS], [0, 2.55], [OVERFLOW_TRAVEL * .35, branchRadius], [5, REQUEST_RADIUS], [7.3, REQUEST_RADIUS], [8.4, REQUEST_RADIUS]]) {
    for (let i = 0; i < 24; i++) {
      const angle = i / 24 * Math.PI * 2;
      probes.push(new Vector3(x, Math.cos(angle) * radius, Math.sin(angle) * radius));
    }
  }
  probes.push(new Vector3(-6.5, 2.8, 0), new Vector3(0, 3.3, 0), new Vector3(7.3, 2.6, 0), new Vector3(0, -3.3, 0));
  return probes;
}

export function positionCamera(camera: PerspectiveCamera, distance: number, angle: number) {
  camera.position.set(CAMERA_AIM.x + Math.sin(angle) * distance, distance * .14, Math.cos(angle) * distance);
  camera.lookAt(CAMERA_AIM);
  camera.updateMatrixWorld();
}

/** Fit once on resize, including the most oblique point of the animation. */
export function fitCapGateCamera(camera: PerspectiveCamera, width: number, height: number, slot: SceneWindow, probes = createFrameProbes()) {
  camera.aspect = width / height;
  camera.fov = width < 760 ? 55 : 38;
  // Around -20% x on desktop; on mobile x is centered and y shifts down.
  // Deriving the offset from the slot also handles ultrawide and short screens.
  const centerX = slot.x + slot.width / 2, centerY = slot.y + slot.height / 2;
  const offsetX = width / 2 - centerX, offsetY = height / 2 - centerY;
  camera.setViewOffset(width, height, offsetX, offsetY, width, height);
  camera.updateProjectionMatrix();
  const marginX = Math.min(28, slot.width * .08);
  const marginY = Math.min(18, slot.height * .05);
  const projected = new Vector3();
  const bounds = (distance: number) => {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, inDepth = true;
    for (const angle of CAMERA_ANGLES) {
      positionCamera(camera, distance, angle);
      for (const point of probes) {
        projected.copy(point).project(camera);
        const x = (projected.x + 1) * width / 2, y = (1 - projected.y) * height / 2;
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
        inDepth &&= projected.z > -1 && projected.z < 1;
      }
    }
    return { left, right, top, bottom, inDepth };
  };
  const fits = (distance: number) => {
    const frame = bounds(distance);
    return frame.inDepth && frame.right - frame.left <= slot.width - marginX * 2 && frame.bottom - frame.top <= slot.height - marginY * 2;
  };
  let near = 12, far = 32;
  while (!fits(far) && far < 1024) far *= 2;
  for (let i = 0; i < 26; i++) {
    const middle = (near + far) / 2;
    if (fits(middle)) far = middle; else near = middle;
  }
  // Center the projected geometry, rather than its world origin. Perspective
  // made the previous fixed-origin fit zoom out and leave unused room.
  const frame = bounds(far);
  camera.setViewOffset(width, height, offsetX + (frame.left + frame.right) / 2 - centerX, offsetY + (frame.top + frame.bottom) / 2 - centerY, width, height);
  camera.updateProjectionMatrix();
  positionCamera(camera, far, CAMERA_ANGLES[0]);
  return far;
}
