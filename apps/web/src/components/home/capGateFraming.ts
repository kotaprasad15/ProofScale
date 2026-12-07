import { PerspectiveCamera, Vector3 } from 'three';

export interface SceneWindow { x: number; y: number; width: number; height: number }
export const CAMERA_AIM = new Vector3(.35, 0, 0);
export const CAMERA_ANGLES = [.77, .84, .91] as const;

/** Bound the actual stream, rejected branch, rotating box and label anchors. */
export function createFrameProbes() {
  const probes: Vector3[] = [];
  for (const [x, radius] of [[-9, 1.95], [-4, 1.95], [0, 3.3], [1.2, 4.8], [5, 1.95], [7.3, 1.95], [8.9, 1.95]]) {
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
  camera.setViewOffset(width, height, width / 2 - (slot.x + slot.width / 2), height / 2 - (slot.y + slot.height / 2), width, height);
  camera.updateProjectionMatrix();
  const marginX = Math.min(64, slot.width * .13);
  const marginY = Math.min(32, slot.height * .09);
  const projected = new Vector3();
  const fits = (distance: number) => CAMERA_ANGLES.every(angle => {
    positionCamera(camera, distance, angle);
    return probes.every(point => {
      projected.copy(point).project(camera);
      const x = (projected.x + 1) * width / 2;
      const y = (1 - projected.y) * height / 2;
      return x >= slot.x + marginX && x <= slot.x + slot.width - marginX && y >= slot.y + marginY && y <= slot.y + slot.height - marginY && projected.z < 1;
    });
  });
  let near = 12, far = 32;
  while (!fits(far) && far < 1024) far *= 2;
  for (let i = 0; i < 26; i++) {
    const middle = (near + far) / 2;
    if (fits(middle)) far = middle; else near = middle;
  }
  positionCamera(camera, far, CAMERA_ANGLES[0]);
  return far;
}
