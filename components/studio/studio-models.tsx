"use client";

import { createContext, useContext } from "react";
import * as THREE from "three";
import type { StudioGeometryDescriptor } from "@/lib/studio/geometry";
import type { StudioConnectionType } from "@/types/studio";
import { STUDIO_CONNECTION_COLORS } from "@/lib/studio/connections";

export type StudioMaterialKey =
  | "board"
  | "metal"
  | "dark"
  | "battery"
  | "wheel"
  | "fastener"
  | "beam"
  | "sensor"
  | "pin";

export type StudioHighlightTone = "fail" | "warning" | "unknown" | "connection" | "snap" | "proposal";

export interface StudioResources {
  box: THREE.BoxGeometry;
  cylinder: THREE.CylinderGeometry;
  cylinder6: THREE.CylinderGeometry;
  sphere: THREE.SphereGeometry;
  octahedron: THREE.OctahedronGeometry;
  cone: THREE.ConeGeometry;
  boxEdges: THREE.EdgesGeometry;
  materials: Record<StudioMaterialKey, THREE.MeshStandardMaterial>;
  selection: THREE.LineBasicMaterial;
  markers: Record<StudioConnectionType, THREE.MeshBasicMaterial>;
  markerRings: Record<StudioConnectionType, THREE.MeshBasicMaterial>;
  highlights: Record<StudioHighlightTone, THREE.LineBasicMaterial>;
  dispose: () => void;
}

/** Scene-level shared geometries and materials, reused by every placed part. */
export function createStudioResources(): StudioResources {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 24);
  const cylinder6 = new THREE.CylinderGeometry(1, 1, 1, 6);
  const sphere = new THREE.SphereGeometry(1, 18, 14);
  const octahedron = new THREE.OctahedronGeometry(1, 0);
  const cone = new THREE.ConeGeometry(1, 1, 16);
  const boxEdges = new THREE.EdgesGeometry(box);
  const materialSpecs: Record<StudioMaterialKey, { color: string; metalness: number; roughness: number }> = {
    board: { color: "#2f7257", metalness: 0.1, roughness: 0.72 },
    metal: { color: "#9ba6b2", metalness: 0.55, roughness: 0.36 },
    dark: { color: "#2b3038", metalness: 0.2, roughness: 0.68 },
    battery: { color: "#48698d", metalness: 0.15, roughness: 0.58 },
    wheel: { color: "#1b1e22", metalness: 0.05, roughness: 0.88 },
    fastener: { color: "#c3a45f", metalness: 0.65, roughness: 0.32 },
    beam: { color: "#7b8794", metalness: 0.45, roughness: 0.48 },
    sensor: { color: "#345773", metalness: 0.2, roughness: 0.55 },
    pin: { color: "#d8b65c", metalness: 0.6, roughness: 0.35 },
  };
  const materials = Object.fromEntries(
    (Object.keys(materialSpecs) as StudioMaterialKey[]).map((key) => {
      const spec = materialSpecs[key];
      return [
        key,
        new THREE.MeshStandardMaterial({
          color: spec.color,
          metalness: spec.metalness,
          roughness: spec.roughness,
        }),
      ];
    }),
  ) as Record<StudioMaterialKey, THREE.MeshStandardMaterial>;
  const selection = new THREE.LineBasicMaterial({ color: "#f08a4b" });
  const connectionTypes = Object.keys(STUDIO_CONNECTION_COLORS) as StudioConnectionType[];
  const markers = Object.fromEntries(
    connectionTypes.map((type) => [
      type,
      new THREE.MeshBasicMaterial({
        color: STUDIO_CONNECTION_COLORS[type],
        depthTest: false,
        transparent: true,
        opacity: 0.96,
      }),
    ]),
  ) as Record<StudioConnectionType, THREE.MeshBasicMaterial>;
  const markerRings = Object.fromEntries(
    connectionTypes.map((type) => [
      type,
      new THREE.MeshBasicMaterial({
        color: "#f4f7fa",
        depthTest: false,
        transparent: true,
        opacity: 0.85,
        wireframe: true,
      }),
    ]),
  ) as Record<StudioConnectionType, THREE.MeshBasicMaterial>;
  const highlightSpecs: Record<StudioHighlightTone, string> = {
    fail: "#ff5f6d",
    warning: "#f2b84b",
    unknown: "#7bb7ff",
    connection: "#5fd3f3",
    snap: "#5fd3f3",
    proposal: "#c39bff",
  };
  const highlights = Object.fromEntries(
    (Object.keys(highlightSpecs) as StudioHighlightTone[]).map((tone) => [
      tone,
      new THREE.LineBasicMaterial({ color: highlightSpecs[tone] }),
    ]),
  ) as Record<StudioHighlightTone, THREE.LineBasicMaterial>;
  return {
    box,
    cylinder,
    cylinder6,
    sphere,
    octahedron,
    cone,
    boxEdges,
    materials,
    selection,
    markers,
    markerRings,
    highlights,
    dispose: () => {
      box.dispose();
      cylinder.dispose();
      cylinder6.dispose();
      sphere.dispose();
      octahedron.dispose();
      cone.dispose();
      boxEdges.dispose();
      selection.dispose();
      for (const material of Object.values(materials)) material.dispose();
      for (const material of Object.values(markers)) material.dispose();
      for (const material of Object.values(markerRings)) material.dispose();
      for (const material of Object.values(highlights)) material.dispose();
    },
  };
}

export const StudioResourcesContext = createContext<StudioResources | null>(null);

export function useStudioResources(): StudioResources {
  const resources = useContext(StudioResourcesContext);
  if (!resources) throw new Error("Studio scene resources are unavailable.");
  return resources;
}

interface PrimitiveProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale: [number, number, number];
  material: StudioMaterialKey;
  geometry?: "box" | "cylinder" | "cylinder6";
}

function Part({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale,
  material,
  geometry = "box",
}: PrimitiveProps) {
  const resources = useStudioResources();
  const geometryObject =
    geometry === "cylinder"
      ? resources.cylinder
      : geometry === "cylinder6"
        ? resources.cylinder6
        : resources.box;
  return (
    <mesh
      position={position}
      rotation={rotation}
      scale={scale}
      geometry={geometryObject}
      material={resources.materials[material]}
      castShadow={false}
      receiveShadow={false}
    />
  );
}

function BoardModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const detailHeight = Math.max(0.035, Math.min(0.18, box.y * 0.45));
  const top = box.y / 2 + detailHeight / 2;
  const chipWidth = Math.max(0.25, Math.min(box.x * 0.26, 1.4));
  const chipDepth = Math.max(0.2, Math.min(box.z * 0.26, 0.85));
  return (
    <group>
      <Part scale={[box.x, box.y, box.z]} material="board" />
      <Part
        position={[-box.x * 0.12, top, -box.z * 0.06]}
        scale={[chipWidth, detailHeight, chipDepth]}
        material="dark"
      />
      <Part
        position={[box.x * 0.24, top, box.z * 0.16]}
        scale={[chipWidth * 0.55, detailHeight * 0.8, chipDepth * 0.6]}
        material="metal"
      />
      <Part
        position={[-box.x * 0.02, top, -box.z * 0.33]}
        scale={[box.x * 0.58, detailHeight * 0.85, Math.max(0.05, box.z * 0.045)]}
        material="pin"
      />
      <Part
        position={[box.x * 0.3, top, -box.z * 0.18]}
        scale={[Math.min(0.35, box.x * 0.08), detailHeight * 0.65, Math.min(0.35, box.x * 0.08)]}
        material="metal"
        geometry="cylinder"
      />
    </group>
  );
}

function BatteryModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const terminalRadius = Math.max(0.08, Math.min(box.x * 0.06, 0.22, box.z * 0.18));
  const terminalHeight = Math.max(0.08, Math.min(0.2, box.y * 0.35));
  const terminalY = box.y / 2 + terminalHeight / 2;
  return (
    <group>
      <Part scale={[box.x, box.y, box.z]} material="battery" />
      <Part
        position={[-box.x * 0.25, terminalY, 0]}
        scale={[terminalRadius, terminalHeight, terminalRadius]}
        material="metal"
        geometry="cylinder"
      />
      <Part
        position={[box.x * 0.25, terminalY, 0]}
        scale={[terminalRadius, terminalHeight, terminalRadius]}
        material="metal"
        geometry="cylinder"
      />
      <Part
        position={[0, box.y / 2 + 0.015, 0]}
        scale={[box.x * 0.56, 0.03, box.z * 0.48]}
        material="dark"
      />
    </group>
  );
}

function MotorModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const radius = Math.min(box.y, box.z) * 0.46;
  const bodyLength = box.x * 0.7;
  const shaftLength = box.x * 0.3;
  const shaftRadius = Math.max(0.06, radius * 0.16);
  const bodyX = -box.x * 0.15;
  const shaftX = box.x * 0.35;
  return (
    <group>
      <Part
        position={[bodyX, 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
        scale={[radius, bodyLength, radius]}
        material="metal"
        geometry="cylinder"
      />
      <Part
        position={[box.x * 0.205, 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
        scale={[radius * 0.72, box.x * 0.03, radius * 0.72]}
        material="dark"
        geometry="cylinder"
      />
      <Part
        position={[shaftX, 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
        scale={[shaftRadius, shaftLength, shaftRadius]}
        material="metal"
        geometry="cylinder"
      />
    </group>
  );
}

function WheelModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const radius = Math.min(box.y, box.z) / 2;
  const hubRadius = Math.max(0.12, radius * 0.34);
  return (
    <group>
      <Part
        rotation={[0, 0, Math.PI / 2]}
        scale={[radius, box.x, radius]}
        material="wheel"
        geometry="cylinder"
      />
      <Part
        rotation={[0, 0, Math.PI / 2]}
        scale={[hubRadius, box.x * 1.06, hubRadius]}
        material="metal"
        geometry="cylinder"
      />
    </group>
  );
}

function BeamModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  return (
    <group>
      <Part scale={[box.x, box.y, box.z]} material="beam" />
      <Part
        position={[0, 0, box.z / 2 + 0.005]}
        scale={[box.x * 0.88, Math.max(0.05, box.y * 0.28), 0.02]}
        material="dark"
      />
    </group>
  );
}

function SensorModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const eyeRadius = Math.max(0.08, Math.min(box.y * 0.2, box.x * 0.16, 0.42));
  const eyeLength = Math.max(0.06, Math.min(0.16, box.z * 0.18));
  const eyeZ = box.z / 2 + eyeLength / 2;
  return (
    <group>
      <Part scale={[box.x, box.y, box.z]} material="sensor" />
      <Part
        position={[-box.x * 0.22, 0, eyeZ]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[eyeRadius, eyeLength, eyeRadius]}
        material="metal"
        geometry="cylinder"
      />
      <Part
        position={[box.x * 0.22, 0, eyeZ]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[eyeRadius, eyeLength, eyeRadius]}
        material="metal"
        geometry="cylinder"
      />
      <Part
        position={[0, box.y / 2 + 0.025, 0]}
        scale={[box.x * 0.34, 0.05, box.z * 0.3]}
        material="dark"
      />
    </group>
  );
}

function FastenerModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const headHeight = Math.max(0.08, Math.min(box.y * 0.22, 0.4));
  const shaftLength = Math.max(0.1, box.y - headHeight);
  const headRadius = box.x / 2;
  return (
    <group>
      <Part
        position={[0, box.y / 2 - headHeight / 2, 0]}
        scale={[headRadius, headHeight, headRadius]}
        material="metal"
        geometry="cylinder6"
      />
      <Part
        position={[0, -headHeight / 2, 0]}
        scale={[headRadius * 0.55, shaftLength, headRadius * 0.55]}
        material="fastener"
        geometry="cylinder"
      />
    </group>
  );
}

function ShaftModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const radius = Math.min(box.y, box.z) / 2;
  return (
    <Part
      rotation={[0, 0, Math.PI / 2]}
      scale={[radius, box.x, radius]}
      material="metal"
      geometry="cylinder"
    />
  );
}

function MechanicalModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const radius = Math.min(box.y, box.z) / 2;
  return (
    <group>
      <Part
        rotation={[0, 0, Math.PI / 2]}
        scale={[radius, box.x, radius]}
        material="metal"
        geometry="cylinder"
      />
      <Part
        rotation={[0, 0, Math.PI / 2]}
        scale={[radius * 0.34, box.x * 1.04, radius * 0.34]}
        material="dark"
        geometry="cylinder"
      />
    </group>
  );
}

function ConnectorModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const pinWidth = Math.max(0.04, box.x * 0.09);
  const pinHeight = Math.max(0.05, box.y * 0.5);
  const positions = [-0.3, -0.1, 0.1, 0.3];
  return (
    <group>
      <Part scale={[box.x, box.y, box.z]} material="dark" />
      {positions.map((fraction) => (
        <Part
          key={fraction}
          position={[box.x * fraction, box.y / 2 + pinHeight / 2, 0]}
          scale={[pinWidth, pinHeight, Math.max(0.04, pinWidth)]}
          material="pin"
        />
      ))}
    </group>
  );
}

function ElectronicModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const legHeight = Math.max(0.08, box.y * 0.35);
  const bodyHeight = Math.max(0.08, box.y - legHeight);
  const legWidth = Math.max(0.04, box.x * 0.12);
  return (
    <group>
      <Part
        position={[0, box.y / 2 - bodyHeight / 2, 0]}
        scale={[box.x, bodyHeight, box.z]}
        material="dark"
      />
      <Part
        position={[-box.x * 0.25, -box.y / 2 + legHeight / 2, 0]}
        scale={[legWidth, legHeight, legWidth]}
        material="metal"
      />
      <Part
        position={[box.x * 0.25, -box.y / 2 + legHeight / 2, 0]}
        scale={[legWidth, legHeight, legWidth]}
        material="metal"
      />
    </group>
  );
}

function GenericModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  return (
    <group>
      <Part scale={[box.x, box.y, box.z]} material="metal" />
      <Part
        position={[0, box.y / 2 + 0.02, 0]}
        scale={[box.x * 0.45, 0.04, box.z * 0.45]}
        material="dark"
      />
    </group>
  );
}

export function ComponentModel({ descriptor }: { descriptor: StudioGeometryDescriptor }) {
  const { boxCm: box } = descriptor;
  switch (descriptor.kind) {
    case "board":
      return <BoardModel box={box} />;
    case "battery":
      return <BatteryModel box={box} />;
    case "motor":
      return <MotorModel box={box} />;
    case "wheel":
      return <WheelModel box={box} />;
    case "beam":
      return <BeamModel box={box} />;
    case "sensor":
      return <SensorModel box={box} />;
    case "fastener":
      return <FastenerModel box={box} />;
    case "shaft":
      return <ShaftModel box={box} />;
    case "mechanical":
      return <MechanicalModel box={box} />;
    case "connector":
      return <ConnectorModel box={box} />;
    case "electronic":
      return <ElectronicModel box={box} />;
    default:
      return <GenericModel box={box} />;
  }
}

/** Selection outline shown only around the active component. */
export function SelectionEdges({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const resources = useStudioResources();
  return (
    <lineSegments
      geometry={resources.boxEdges}
      material={resources.selection}
      scale={[box.x + 0.12, box.y + 0.12, box.z + 0.12]}
      raycast={() => null}
    />
  );
}

/** Colored outline used for issue focus and selected connections. */
export function HighlightEdges({
  box,
  tone,
}: {
  box: StudioGeometryDescriptor["boxCm"];
  tone: StudioHighlightTone;
}) {
  const resources = useStudioResources();
  return (
    <lineSegments
      geometry={resources.boxEdges}
      material={resources.highlights[tone]}
      scale={[box.x + 0.22, box.y + 0.22, box.z + 0.22]}
      raycast={() => null}
    />
  );
}

/** Simple fallback used if a category model fails to render. */
export function FallbackModel({ box }: { box: StudioGeometryDescriptor["boxCm"] }) {
  const resources = useStudioResources();
  return (
    <mesh geometry={resources.box} material={resources.materials.dark} scale={[box.x, box.y, box.z]} />
  );
}
