"use client";

import {
  Component,
  memo,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { GizmoHelper, GizmoViewport, Line, OrbitControls, TransformControls } from "@react-three/drei";
import * as THREE from "three";
import type {
  StudioComponentInstance,
  StudioConnection,
  StudioConnectionPoint,
  StudioConnectionStatus,
  StudioToolMode,
  StudioVector3,
  StudioViewPreset,
} from "@/types/studio";
import {
  findConnectionPoint,
  getConnectionPointWorldPose,
  getConnectionPointsForInstance,
  type StudioConnectionSnapCandidate,
} from "@/lib/studio/connections";
import { describeStudioGeometry } from "@/lib/studio/geometry";
import { getStudioCatalogComponent } from "@/lib/studio/library";
import { radiansToDegrees } from "@/lib/studio/design";
import { clamp, quaternionFromUnitVectors } from "@/lib/studio/math";
import {
  ComponentModel,
  FallbackModel,
  HighlightEdges,
  SelectionEdges,
  StudioResourcesContext,
  createStudioResources,
  useStudioResources,
  type StudioHighlightTone,
} from "./studio-models";

export interface StudioViewRequest {
  preset: StudioViewPreset;
  nonce: number;
}

export interface StudioFocusRequest {
  center: StudioVector3;
  radiusCm: number;
  nonce: number;
}

export interface StudioSceneProps {
  components: ReadonlyArray<StudioComponentInstance>;
  connections: ReadonlyArray<StudioConnection>;
  connectionStatuses: Readonly<Record<string, StudioConnectionStatus | "invalid">>;
  selectedId: string | null;
  selectedConnectionId: string | null;
  selectedPointId: string | null;
  visiblePointInstanceIds: ReadonlyArray<string>;
  snapTargetPointId: string | null;
  snapPreview: StudioConnectionSnapCandidate | null;
  highlightedInstanceIds: ReadonlyArray<string>;
  highlightTone: StudioHighlightTone | null;
  focusRequest: StudioFocusRequest | null;
  toolMode: StudioToolMode;
  connectionMode: boolean;
  previewMode: boolean;
  /** Allow selecting parts in a read-only preview without showing edit controls. */
  inspectable?: boolean;
  snapEnabled: boolean;
  snapIncrement: number;
  viewRequest: StudioViewRequest;
  onSelect: (instanceId: string | null) => void;
  onSelectConnection: (connectionId: string) => void;
  onConnectionPointClick: (instanceId: string, pointId: string) => void;
  onTransformStart: () => void;
  onTransformLive: (
    instanceId: string,
    patch: { position: StudioVector3; rotation: StudioVector3 },
  ) => void;
  onTransformEnd: (
    instanceId: string,
    patch?: { position: StudioVector3; rotation: StudioVector3 },
  ) => void;
}

interface PlacedComponentProps {
  instance: StudioComponentInstance;
  selected: boolean;
  previewMode: boolean;
  inspectable: boolean;
  highlightTone: StudioHighlightTone | null;
  groupRef?: RefObject<THREE.Group | null>;
  onSelect: (instanceId: string) => void;
}

const ModelBoundary = class ModelBoundary extends Component<
  { box: { x: number; y: number; z: number }; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) return <FallbackModel box={this.props.box} />;
    return this.props.children;
  }
};

const PlacedComponent = memo(function PlacedComponent({
  instance,
  selected,
  previewMode,
  inspectable,
  highlightTone,
  groupRef,
  onSelect,
}: PlacedComponentProps) {
  const catalog = getStudioCatalogComponent(instance.catalogComponentId);
  const geometry = useMemo(() => describeStudioGeometry(catalog), [catalog]);
  const position: [number, number, number] = [
    instance.position.x,
    instance.position.y,
    instance.position.z,
  ];
  const rotation: [number, number, number] = [
    THREE.MathUtils.degToRad(instance.rotation.x),
    THREE.MathUtils.degToRad(instance.rotation.y),
    THREE.MathUtils.degToRad(instance.rotation.z),
  ];
  return (
    <group
      ref={groupRef}
      name={`studio-part-${instance.id}`}
      position={position}
      rotation={rotation}
      scale={instance.scale}
      onClick={(event) => {
        if (previewMode && !inspectable) return;
        event.stopPropagation();
        onSelect(instance.id);
      }}
    >
      <ModelBoundary box={geometry.boxCm}>
        <ComponentModel descriptor={geometry} />
      </ModelBoundary>
      {selected && (inspectable || !previewMode) ? <SelectionEdges box={geometry.boxCm} /> : null}
      {highlightTone && (!previewMode || inspectable) ? (
        <HighlightEdges box={geometry.boxCm} tone={highlightTone} />
      ) : null}
    </group>
  );
});

function connectionColor(status: StudioConnectionStatus | "invalid" | undefined): string {
  if (status === "compatible") return "#57c7a4";
  if (status === "incompatible" || status === "invalid") return "#ff5f6d";
  return "#f2b84b";
}

function ConnectionLines({
  components,
  connections,
  connectionStatuses,
  selectedConnectionId,
  previewMode,
  onSelectConnection,
}: {
  components: ReadonlyArray<StudioComponentInstance>;
  connections: ReadonlyArray<StudioConnection>;
  connectionStatuses: Readonly<Record<string, StudioConnectionStatus | "invalid">>;
  selectedConnectionId: string | null;
  previewMode: boolean;
  onSelectConnection: (connectionId: string) => void;
}) {
  const byId = useMemo(
    () => new Map(components.map((component) => [component.id, component])),
    [components],
  );
  const lines: Array<{
    connection: StudioConnection;
    from: [number, number, number];
    to: [number, number, number];
  }> = [];
  for (const connection of connections) {
    const source = byId.get(connection.sourceInstanceId);
    const target = byId.get(connection.targetInstanceId);
    if (!source || !target) continue;
    const sourcePoint = findConnectionPoint(source, connection.sourcePointId);
    const targetPoint = findConnectionPoint(target, connection.targetPointId);
    if (!sourcePoint || !targetPoint) continue;
    const from = getConnectionPointWorldPose(source, sourcePoint).position;
    const to = getConnectionPointWorldPose(target, targetPoint).position;
    lines.push({
      connection,
      from: [from.x, from.y, from.z],
      to: [to.x, to.y, to.z],
    });
  }
  return (
    <>
      {lines.map(({ connection, from, to }) => {
        const selected = connection.id === selectedConnectionId && !previewMode;
        const status = connectionStatuses[connection.id];
        return (
          <Line
            key={connection.id}
            points={[from, to]}
            color={selected ? "#5fd3f3" : connectionColor(status)}
            lineWidth={selected ? 2.6 : 1.5}
            transparent
            opacity={previewMode ? 0.45 : selected ? 0.98 : 0.8}
            onClick={(event) => {
              if (previewMode) return;
              event.stopPropagation();
              onSelectConnection(connection.id);
            }}
          />
        );
      })}
    </>
  );
}

function ConnectionPointMarkers({
  components,
  visibleInstanceIds,
  selectedPointId,
  snapTargetPointId,
  onConnectionPointClick,
}: {
  components: ReadonlyArray<StudioComponentInstance>;
  visibleInstanceIds: ReadonlyArray<string>;
  selectedPointId: string | null;
  snapTargetPointId: string | null;
  onConnectionPointClick: (instanceId: string, pointId: string) => void;
}) {
  const resources = useStudioResources();
  const visible = useMemo(() => new Set(visibleInstanceIds), [visibleInstanceIds]);
  const markers = useMemo(() => {
    const list: Array<{
      instance: StudioComponentInstance;
      point: StudioConnectionPoint;
      position: [number, number, number];
      direction: StudioVector3;
    }> = [];
    for (const instance of components) {
      if (!visible.has(instance.id)) continue;
      for (const point of getConnectionPointsForInstance(instance)) {
        const pose = getConnectionPointWorldPose(instance, point);
        list.push({
          instance,
          point,
          position: [pose.position.x, pose.position.y, pose.position.z],
          direction: pose.direction,
        });
      }
    }
    return list;
  }, [components, visible]);

  return (
    <>
      {markers.map(({ instance, point, position, direction }) => {
        const colorMaterial = resources.markers[point.type];
        const active = point.id === selectedPointId || point.id === snapTargetPointId;
        const isSnapTarget = point.id === snapTargetPointId;
        const alignedQuaternion = quaternionFromUnitVectors(
          { x: 0, y: 1, z: 0 },
          direction,
        );
        const quaternion: [number, number, number, number] = [
          alignedQuaternion.x,
          alignedQuaternion.y,
          alignedQuaternion.z,
          alignedQuaternion.w,
        ];
        return (
          <group
            key={point.id}
            position={position}
            userData={{ connectionPointId: point.id }}
          >
            <mesh
              geometry={
                point.type === "shaft-coupling"
                  ? resources.cylinder
                  : point.type === "structural-join"
                    ? resources.octahedron
                    : point.type === "mechanical-mount"
                      ? resources.box
                      : point.type === "electrical-signal"
                        ? resources.cone
                        : resources.sphere
              }
              material={colorMaterial}
              quaternion={quaternion}
              scale={
                point.type === "shaft-coupling"
                  ? [0.23, 0.5, 0.23]
                  : point.type === "mechanical-mount"
                    ? [0.58, 0.36, 0.58]
                    : point.type === "electrical-signal"
                      ? [0.34, 0.52, 0.34]
                      : point.type === "structural-join"
                        ? [0.44, 0.44, 0.44]
                        : [0.34, 0.34, 0.34]
              }
              renderOrder={20}
              onClick={(event) => {
                event.stopPropagation();
                onConnectionPointClick(instance.id, point.id);
              }}
            />
            {active || isSnapTarget ? (
              <mesh
                geometry={resources.sphere}
                material={
                  isSnapTarget
                    ? resources.markers["electrical-signal"]
                    : resources.markerRings[point.type]
                }
                scale={isSnapTarget ? [0.78, 0.78, 0.78] : [0.58, 0.58, 0.58]}
                renderOrder={19}
                raycast={() => null}
              />
            ) : null}
            {point.id === selectedPointId ? (
              <mesh
                geometry={resources.sphere}
                material={resources.markers["electrical-signal"]}
                scale={[0.6, 0.6, 0.6]}
                renderOrder={19}
                raycast={() => null}
              />
            ) : null}
          </group>
        );
      })}
    </>
  );
}

function SnapPreview({
  candidate,
  components,
}: {
  candidate: StudioConnectionSnapCandidate;
  components: ReadonlyArray<StudioComponentInstance>;
}) {
  const resources = useStudioResources();
  const instance = components.find((item) => item.id === candidate.movingInstanceId);
  if (!instance) return null;
  const catalog = getStudioCatalogComponent(instance.catalogComponentId);
  const geometry = describeStudioGeometry(catalog);
  const position: [number, number, number] = [
    candidate.snappedPose.position.x,
    candidate.snappedPose.position.y,
    candidate.snappedPose.position.z,
  ];
  const rotation: [number, number, number] = [
    THREE.MathUtils.degToRad(candidate.snappedPose.rotation.x),
    THREE.MathUtils.degToRad(candidate.snappedPose.rotation.y),
    THREE.MathUtils.degToRad(candidate.snappedPose.rotation.z),
  ];
  return (
    <group>
      <group position={position} rotation={rotation} scale={instance.scale}>
        <lineSegments
          geometry={resources.boxEdges}
          material={resources.highlights.snap}
          scale={[geometry.boxCm.x + 0.16, geometry.boxCm.y + 0.16, geometry.boxCm.z + 0.16]}
          raycast={() => null}
        />
      </group>
      <Line
        points={[
          [candidate.currentPointWorld.x, candidate.currentPointWorld.y, candidate.currentPointWorld.z],
          [candidate.targetPointWorld.x, candidate.targetPointWorld.y, candidate.targetPointWorld.z],
        ]}
        color="#5fd3f3"
        lineWidth={1.5}
        dashed
        dashSize={0.35}
        gapSize={0.25}
        transparent
        opacity={0.95}
      />
    </group>
  );
}

function CameraRig({ request }: { request: StudioViewRequest }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as
    | { target: THREE.Vector3; update: () => void }
    | null;

  useEffect(() => {
    const presets: Record<
      StudioViewPreset,
      {
        position: [number, number, number];
        target: [number, number, number];
        up: [number, number, number];
      }
    > = {
      perspective: { position: [18, 14, 20], target: [0, 1, 0], up: [0, 1, 0] },
      top: { position: [0, 36, 0.01], target: [0, 0, 0], up: [0, 0, -1] },
      front: { position: [0, 7, 32], target: [0, 1, 0], up: [0, 1, 0] },
      right: { position: [32, 7, 0], target: [0, 1, 0], up: [0, 1, 0] },
      left: { position: [-32, 7, 0], target: [0, 1, 0], up: [0, 1, 0] },
    };
    const preset = presets[request.preset] ?? presets.perspective;
    camera.position.set(...preset.position);
    camera.up.set(...preset.up);
    camera.lookAt(...preset.target);
    if (controls) {
      controls.target.set(...preset.target);
      controls.update();
    }
  }, [camera, controls, request]);

  return null;
}

function CameraFocusRig({ request }: { request: StudioFocusRequest | null }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as
    | { target: THREE.Vector3; update: () => void }
    | null;

  useEffect(() => {
    if (!request) return;
    const target = new THREE.Vector3(
      request.center.x,
      request.center.y,
      request.center.z,
    );
    const direction =
      controls != null
        ? camera.position.clone().sub(controls.target)
        : camera.position.clone().sub(target);
    if (direction.lengthSq() < 0.001) direction.set(1, 0.8, 1);
    direction.normalize();
    const distance = clamp(Math.max(6, request.radiusCm * 3.8), 6, 90);
    camera.position.copy(target.clone().add(direction.multiplyScalar(distance)));
    camera.lookAt(target);
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
  }, [camera, controls, request]);

  return null;
}

function SceneContents({
  components,
  connections,
  connectionStatuses,
  selectedId,
  selectedConnectionId,
  selectedPointId,
  visiblePointInstanceIds,
  snapTargetPointId,
  snapPreview,
  highlightedInstanceIds,
  highlightTone,
  focusRequest,
  toolMode,
  connectionMode,
  previewMode,
  inspectable = false,
  snapEnabled,
  snapIncrement,
  viewRequest,
  onSelect,
  onSelectConnection,
  onConnectionPointClick,
  onTransformStart,
  onTransformLive,
  onTransformEnd,
}: StudioSceneProps) {
  const resources = useMemo(() => createStudioResources(), []);
  useEffect(() => () => resources.dispose(), [resources]);
  const selectedGroupRef = useRef<THREE.Group | null>(null);
  const selectedInstance = components.find((item) => item.id === selectedId) ?? null;
  const highlighted = useMemo(() => new Set(highlightedInstanceIds), [highlightedInstanceIds]);

  function readGroupPatch(group: THREE.Group): {
    position: StudioVector3;
    rotation: StudioVector3;
  } {
    return {
      position: { x: group.position.x, y: group.position.y, z: group.position.z },
      rotation: radiansToDegrees({
        x: group.rotation.x,
        y: group.rotation.y,
        z: group.rotation.z,
      }),
    };
  }

  // TransformControls applies translationSnap to the active axis only, so a
  // grid move never shifts unselected axes or off-grid placements.
  function handleGizmoChange() {
    const group = selectedGroupRef.current;
    if (!group || !selectedInstance) return;
    onTransformLive(selectedInstance.id, readGroupPatch(group));
  }

  function handleGizmoEnd() {
    const group = selectedGroupRef.current;
    if (!group || !selectedInstance) {
      onTransformEnd(selectedInstance?.id ?? "", undefined);
      return;
    }
    const patch = readGroupPatch(group);
    onTransformLive(selectedInstance.id, patch);
    onTransformEnd(selectedInstance.id, patch);
  }

  return (
    <StudioResourcesContext.Provider value={resources}>
      <color attach="background" args={["#0a0c0f"]} />
      <fog attach="fog" args={["#0a0c0f", 70, 190]} />
      <ambientLight intensity={0.5} />
      <hemisphereLight args={["#d5dee8", "#22262c", 0.7]} />
      <directionalLight position={[16, 24, 12]} intensity={1.45} />
      <directionalLight position={[-14, 10, -12]} intensity={0.32} color="#8fb4d6" />

      <gridHelper args={[120, 120, "#4d5763", "#222830"]} raycast={() => undefined} />
      <axesHelper args={[7]} raycast={() => undefined} />

      <OrbitControls
        makeDefault
        target={[0, 1, 0]}
        enableDamping={false}
        minDistance={3}
        maxDistance={140}
        maxPolarAngle={Math.PI * 0.98}
      />
      <CameraRig request={viewRequest} />
      <CameraFocusRig request={focusRequest} />

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.03, 0]}
        onClick={(event) => {
          // A drag can end over empty space after moving the gizmo; do not treat that
          // pointer release as a deselection click.
          if (event.delta > 2) return;
          event.stopPropagation();
          if (!previewMode || inspectable) onSelect(null);
        }}
      >
        <planeGeometry args={[160, 160]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {components.map((instance) => (
        <PlacedComponent
          key={instance.id}
          instance={instance}
          selected={instance.id === selectedId}
          previewMode={previewMode}
          inspectable={inspectable}
          highlightTone={
            highlighted.has(instance.id) && (!previewMode || inspectable)
              ? (highlightTone ?? "warning")
              : null
          }
          groupRef={instance.id === selectedId ? selectedGroupRef : undefined}
          onSelect={onSelect}
        />
      ))}

      <ConnectionLines
        components={components}
        connections={connections}
        connectionStatuses={connectionStatuses}
        selectedConnectionId={selectedConnectionId}
        previewMode={previewMode}
        onSelectConnection={onSelectConnection}
      />

      {!previewMode ? (
        <ConnectionPointMarkers
          components={components}
          visibleInstanceIds={visiblePointInstanceIds}
          selectedPointId={selectedPointId}
          snapTargetPointId={snapTargetPointId}
          onConnectionPointClick={onConnectionPointClick}
        />
      ) : null}

      {snapPreview && !previewMode ? (
        <SnapPreview candidate={snapPreview} components={components} />
      ) : null}

      {selectedInstance && !previewMode ? (
        <TransformControls
          key={selectedInstance.id}
          object={selectedGroupRef as unknown as RefObject<THREE.Object3D>}
          mode={toolMode === "rotate" ? "rotate" : "translate"}
          enabled={toolMode !== "select" && !connectionMode}
          translationSnap={snapEnabled ? snapIncrement : null}
          rotationSnap={null}
          space="world"
          size={0.9}
          onMouseDown={onTransformStart}
          onMouseUp={handleGizmoEnd}
          onObjectChange={handleGizmoChange}
        />
      ) : null}

      <GizmoHelper alignment="bottom-right" margin={[62, 62]}>
        <GizmoViewport
          axisColors={["#e06c75", "#7fbf7f", "#6b9bd1"]}
          labelColor="#f0f1f2"
          axisHeadScale={0.9}
        />
      </GizmoHelper>
    </StudioResourcesContext.Provider>
  );
}

export function StudioScene(props: StudioSceneProps) {
  return (
    <Canvas
      className="studio-canvas"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      camera={{ fov: 42, near: 0.1, far: 500, position: [18, 14, 20] }}
      onPointerMissed={() => {
        if (!props.previewMode || props.inspectable) props.onSelect(null);
      }}
      aria-label="3D assembly viewport"
    >
      <SceneContents {...props} />
    </Canvas>
  );
}
