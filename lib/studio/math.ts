/**
 * Small pure 3D math helpers for Studio validation and connection snapping.
 * They follow the same coordinate and Euler XYZ conventions as the Three.js scene.
 */

import type { StudioComponentInstance, StudioVector3 } from "@/types/studio";

export const STUDIO_EPSILON = 0.0001;
const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

export interface StudioQuaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface StudioAabb {
  min: StudioVector3;
  max: StudioVector3;
}

export function roundNumber(value: number, digits = 3): number {
  const factor = 10 ** digits;
  const result = Math.round(value * factor) / factor;
  return Object.is(result, -0) ? 0 : result;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function vectorAdd(a: StudioVector3, b: StudioVector3): StudioVector3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vectorSubtract(a: StudioVector3, b: StudioVector3): StudioVector3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vectorScale(a: StudioVector3, scale: number): StudioVector3 {
  return { x: a.x * scale, y: a.y * scale, z: a.z * scale };
}

export function vectorDot(a: StudioVector3, b: StudioVector3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vectorCross(a: StudioVector3, b: StudioVector3): StudioVector3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vectorLength(a: StudioVector3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function vectorDistance(a: StudioVector3, b: StudioVector3): number {
  return vectorLength(vectorSubtract(a, b));
}

export function normalizeVector(a: StudioVector3): StudioVector3 {
  const length = vectorLength(a);
  if (length < STUDIO_EPSILON) return { x: 0, y: 0, z: 0 };
  return { x: a.x / length, y: a.y / length, z: a.z / length };
}

export function vectorMidpoint(a: StudioVector3, b: StudioVector3): StudioVector3 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

/** Quaternion for Three.js XYZ Euler order, angles in degrees. */
export function eulerDegreesToQuaternion(euler: StudioVector3): StudioQuaternion {
  const x = euler.x * DEG_TO_RAD;
  const y = euler.y * DEG_TO_RAD;
  const z = euler.z * DEG_TO_RAD;
  const c1 = Math.cos(x / 2);
  const c2 = Math.cos(y / 2);
  const c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2);
  const s2 = Math.sin(y / 2);
  const s3 = Math.sin(z / 2);
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 + s1 * s2 * c3,
    w: c1 * c2 * c3 - s1 * s2 * s3,
  };
}

/** Euler degrees in XYZ order from a unit quaternion. */
export function quaternionToEulerDegrees(quaternion: StudioQuaternion): StudioVector3 {
  const { x, y, z, w } = quaternion;
  const m11 = 1 - 2 * (y * y + z * z);
  const m12 = 2 * (x * y - w * z);
  const m13 = 2 * (x * z + w * y);
  const m22 = 1 - 2 * (x * x + z * z);
  const m23 = 2 * (y * z - w * x);
  const m32 = 2 * (y * z + w * x);
  const m33 = 1 - 2 * (x * x + y * y);
  const sy = clamp(m13, -1, 1);
  const ey = Math.asin(sy);
  let ex: number;
  let ez: number;
  if (Math.abs(sy) < 0.999999) {
    ex = Math.atan2(-m23, m33);
    ez = Math.atan2(-m12, m11);
  } else {
    ex = Math.atan2(m32, m22);
    ez = 0;
  }
  return {
    x: roundNumber(ex * RAD_TO_DEG, 2),
    y: roundNumber(ey * RAD_TO_DEG, 2),
    z: roundNumber(ez * RAD_TO_DEG, 2),
  };
}

export function multiplyQuaternions(a: StudioQuaternion, b: StudioQuaternion): StudioQuaternion {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function normalizeQuaternion(q: StudioQuaternion): StudioQuaternion {
  const length = Math.hypot(q.x, q.y, q.z, q.w);
  if (length < STUDIO_EPSILON) return { x: 0, y: 0, z: 0, w: 1 };
  return { x: q.x / length, y: q.y / length, z: q.z / length, w: q.w / length };
}

export function rotateVectorByQuaternion(v: StudioVector3, q: StudioQuaternion): StudioVector3 {
  const { x, y, z, w } = q;
  const ix = w * v.x + y * v.z - z * v.y;
  const iy = w * v.y + z * v.x - x * v.z;
  const iz = w * v.z + x * v.y - y * v.x;
  const iw = -x * v.x - y * v.y - z * v.z;
  return {
    x: ix * w + iw * -x + iy * -z - iz * -y,
    y: iy * w + iw * -y + iz * -x - ix * -z,
    z: iz * w + iw * -z + ix * -y - iy * -x,
  };
}

/** Shortest-arc quaternion rotating unit vector `from` to unit vector `to`. */
export function quaternionFromUnitVectors(
  from: StudioVector3,
  to: StudioVector3,
): StudioQuaternion {
  const a = normalizeVector(from);
  const b = normalizeVector(to);
  const dot = vectorDot(a, b);
  if (dot < -0.999999) {
    const axisSeed = Math.abs(a.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 };
    const axis = normalizeVector(vectorCross(a, axisSeed));
    return { x: axis.x, y: axis.y, z: axis.z, w: 0 };
  }
  const cross = vectorCross(a, b);
  return normalizeQuaternion({ x: cross.x, y: cross.y, z: cross.z, w: 1 + dot });
}

/** Rotate a vector using Euler degrees in Three.js XYZ order. */
export function rotateVectorByEuler(v: StudioVector3, rotation: StudioVector3): StudioVector3 {
  return rotateVectorByQuaternion(v, eulerDegreesToQuaternion(rotation));
}

/** Convert a local point/vector on an instance to world coordinates (cm). */
export function transformInstancePoint(
  instance: Pick<StudioComponentInstance, "position" | "rotation" | "scale">,
  localPoint: StudioVector3,
): StudioVector3 {
  const scaled = vectorScale(localPoint, instance.scale);
  const rotated = rotateVectorByEuler(scaled, instance.rotation);
  return vectorAdd(instance.position, rotated);
}

/** Convert a local direction on an instance to a normalized world direction. */
export function transformInstanceDirection(
  instance: Pick<StudioComponentInstance, "rotation">,
  localDirection: StudioVector3,
): StudioVector3 {
  return normalizeVector(rotateVectorByEuler(localDirection, instance.rotation));
}

/** World-space axis-aligned bounds of a rotated box centered on the instance. */
export function aabbFromBox(
  position: StudioVector3,
  rotation: StudioVector3,
  box: { x: number; y: number; z: number },
): StudioAabb {
  const half = { x: box.x / 2, y: box.y / 2, z: box.z / 2 };
  const corners: StudioVector3[] = [];
  for (const x of [-half.x, half.x]) {
    for (const y of [-half.y, half.y]) {
      for (const z of [-half.z, half.z]) {
        const rotated = rotateVectorByEuler({ x, y, z }, rotation);
        corners.push({
          x: position.x + rotated.x,
          y: position.y + rotated.y,
          z: position.z + rotated.z,
        });
      }
    }
  }
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const corner of corners) {
    min.x = Math.min(min.x, corner.x);
    min.y = Math.min(min.y, corner.y);
    min.z = Math.min(min.z, corner.z);
    max.x = Math.max(max.x, corner.x);
    max.y = Math.max(max.y, corner.y);
    max.z = Math.max(max.z, corner.z);
  }
  return { min, max };
}

export function aabbDimensions(aabb: StudioAabb): { x: number; y: number; z: number } {
  return {
    x: aabb.max.x - aabb.min.x,
    y: aabb.max.y - aabb.min.y,
    z: aabb.max.z - aabb.min.z,
  };
}

export function aabbCenter(aabb: StudioAabb): StudioVector3 {
  return {
    x: (aabb.min.x + aabb.max.x) / 2,
    y: (aabb.min.y + aabb.max.y) / 2,
    z: (aabb.min.z + aabb.max.z) / 2,
  };
}

export function aabbVolume(aabb: StudioAabb): number {
  return (
    Math.max(0, aabb.max.x - aabb.min.x) *
    Math.max(0, aabb.max.y - aabb.min.y) *
    Math.max(0, aabb.max.z - aabb.min.z)
  );
}

export interface AabbOverlap {
  overlaps: boolean;
  overlap: StudioVector3;
  volume: number;
  center: StudioVector3 | null;
}

/** Intersection volume and center of two axis-aligned boxes. */
export function aabbOverlap(a: StudioAabb, b: StudioAabb): AabbOverlap {
  const x = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
  const y = Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y);
  const z = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
  if (x <= 0 || y <= 0 || z <= 0) {
    return { overlaps: false, overlap: { x: 0, y: 0, z: 0 }, volume: 0, center: null };
  }
  return {
    overlaps: true,
    overlap: { x, y, z },
    volume: x * y * z,
    center: {
      x: (Math.max(a.min.x, b.min.x) + Math.min(a.max.x, b.max.x)) / 2,
      y: (Math.max(a.min.y, b.min.y) + Math.min(a.max.y, b.max.y)) / 2,
      z: (Math.max(a.min.z, b.min.z) + Math.min(a.max.z, b.max.z)) / 2,
    },
  };
}

/** Shortest gap between two axis-aligned boxes. Zero when they touch or overlap. */
export function aabbGap(a: StudioAabb, b: StudioAabb): number {
  const dx = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const dy = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
  const dz = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return Math.hypot(dx, dy, dz);
}

export function combineAabbs(boxes: ReadonlyArray<StudioAabb>): StudioAabb | null {
  if (boxes.length === 0) return null;
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const box of boxes) {
    min.x = Math.min(min.x, box.min.x);
    min.y = Math.min(min.y, box.min.y);
    min.z = Math.min(min.z, box.min.z);
    max.x = Math.max(max.x, box.max.x);
    max.y = Math.max(max.y, box.max.y);
    max.z = Math.max(max.z, box.max.z);
  }
  return { min, max };
}
