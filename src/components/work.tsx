import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import * as THREE from "three";

const WORD = "ZIRCON";
const FONT_STACK =
  '"Avenir Next", "Futura", "Montserrat", "Helvetica Neue", sans-serif';
const MASK_WIDTH = 1400;
const MASK_HEIGHT = 360;
const CELL_SIZE = 14;

type PointerState = {
  x: number;
  y: number;
  active: boolean;
};

type ShardState = {
  base: THREE.Vector3;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Vector3;
  rotationVelocity: THREE.Vector3;
  restScale: THREE.Vector3;
  spin: THREE.Vector3;
};

function createWordShards(): ShardState[] {
  const canvas = document.createElement("canvas");
  canvas.width = MASK_WIDTH;
  canvas.height = MASK_HEIGHT;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return [];
  }

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, MASK_WIDTH, MASK_HEIGHT);

  const fontSize = Math.floor(MASK_HEIGHT * 0.68);
  ctx.font = `900 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.fillText(WORD, MASK_WIDTH / 2, MASK_HEIGHT / 2 + 8);

  const { data } = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT);
  const pxToWorld = 0.012;
  const halfWidth = MASK_WIDTH / 2;
  const halfHeight = MASK_HEIGHT / 2;

  const shards: ShardState[] = [];
  for (let y = 0; y < MASK_HEIGHT; y += CELL_SIZE) {
    for (let x = 0; x < MASK_WIDTH; x += CELL_SIZE) {
      const sampleX = Math.min(MASK_WIDTH - 1, x + (CELL_SIZE >> 1));
      const sampleY = Math.min(MASK_HEIGHT - 1, y + (CELL_SIZE >> 1));
      const alpha = data[(sampleY * MASK_WIDTH + sampleX) * 4 + 3];

      if (alpha < 40) {
        continue;
      }

      const worldX = (sampleX - halfWidth) * pxToWorld;
      const worldY = (halfHeight - sampleY) * pxToWorld;
      const shardWidth = CELL_SIZE * pxToWorld * THREE.MathUtils.randFloat(0.78, 1.24);
      const shardHeight = CELL_SIZE * pxToWorld * THREE.MathUtils.randFloat(0.78, 1.18);
      const shardDepth = THREE.MathUtils.randFloat(0.12, 0.22);

      shards.push({
        base: new THREE.Vector3(worldX, worldY, THREE.MathUtils.randFloatSpread(0.04)),
        position: new THREE.Vector3(worldX, worldY, THREE.MathUtils.randFloatSpread(0.04)),
        velocity: new THREE.Vector3(),
        rotation: new THREE.Vector3(),
        rotationVelocity: new THREE.Vector3(),
        restScale: new THREE.Vector3(shardWidth, shardHeight, shardDepth),
        spin: new THREE.Vector3(
          THREE.MathUtils.randFloatSpread(1),
          THREE.MathUtils.randFloatSpread(1),
          THREE.MathUtils.randFloatSpread(1),
        ),
      });
    }
  }

  return shards;
}

function ShatteredWord({ pointerRef }: { pointerRef: React.MutableRefObject<PointerState> }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const shards = useMemo(() => createWordShards(), []);
  const { viewport } = useThree();
  const tempObject = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }

    for (let i = 0; i < shards.length; i += 1) {
      const shard = shards[i];
      tempObject.position.copy(shard.position);
      tempObject.rotation.set(0, 0, 0);
      tempObject.scale.copy(shard.restScale);
      tempObject.updateMatrix();
      mesh.setMatrixAt(i, tempObject.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  }, [shards, tempObject]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }

    const dt = Math.min(delta, 1 / 30);
    const pointer = pointerRef.current;
    const pointerX = pointer.x * (viewport.width * 0.5);
    const pointerY = pointer.y * (viewport.height * 0.5);

    const influenceRadius = Math.min(viewport.width, viewport.height) * 0.33;
    const springStrength = 16;
    const damping = 8.5;
    const maxDepthOffset = 0.9;

    for (let i = 0; i < shards.length; i += 1) {
      const shard = shards[i];

      if (pointer.active) {
        const dx = shard.position.x - pointerX;
        const dy = shard.position.y - pointerY;
        const distance = Math.hypot(dx, dy);

        if (distance < influenceRadius) {
          const falloff = 1 - distance / influenceRadius;
          const directionX = dx / (distance + 0.0001);
          const directionY = dy / (distance + 0.0001);
          const push = falloff * 24 * dt;

          shard.velocity.x += directionX * push;
          shard.velocity.y += directionY * push;
          shard.velocity.z = Math.min(shard.velocity.z + falloff * 15 * dt, maxDepthOffset);

          shard.rotationVelocity.x += shard.spin.x * falloff * 3.2 * dt;
          shard.rotationVelocity.y += shard.spin.y * falloff * 3.2 * dt;
          shard.rotationVelocity.z += shard.spin.z * falloff * 2.2 * dt;
        }
      }

      shard.velocity.x += (shard.base.x - shard.position.x) * springStrength * dt;
      shard.velocity.y += (shard.base.y - shard.position.y) * springStrength * dt;
      shard.velocity.z += (shard.base.z - shard.position.z) * springStrength * dt;
      shard.velocity.multiplyScalar(Math.exp(-damping * dt));

      shard.position.addScaledVector(shard.velocity, dt * 3.2);

      shard.rotationVelocity.x += -shard.rotation.x * springStrength * 0.5 * dt;
      shard.rotationVelocity.y += -shard.rotation.y * springStrength * 0.5 * dt;
      shard.rotationVelocity.z += -shard.rotation.z * springStrength * 0.5 * dt;
      shard.rotationVelocity.multiplyScalar(Math.exp(-damping * 0.75 * dt));
      shard.rotation.addScaledVector(shard.rotationVelocity, dt * 3.4);

      tempObject.position.copy(shard.position);
      tempObject.rotation.set(shard.rotation.x, shard.rotation.y, shard.rotation.z);
      tempObject.scale.copy(shard.restScale);
      tempObject.updateMatrix();
      mesh.setMatrixAt(i, tempObject.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, shards.length]} castShadow receiveShadow>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color="#f3f5f8" roughness={0.45} metalness={0.03} />
    </instancedMesh>
  );
}

export default function Work() {
  const [isClient, setIsClient] = useState(false);
  const pointerRef = useRef<PointerState>({ x: 0, y: 0, active: false });

  useEffect(() => {
    setIsClient(true);
  }, []);

  const updatePointer = (event: ReactPointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const normalizedX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const normalizedY = -(((event.clientY - rect.top) / rect.height) * 2 - 1);

    pointerRef.current.x = THREE.MathUtils.clamp(normalizedX, -1, 1);
    pointerRef.current.y = THREE.MathUtils.clamp(normalizedY, -1, 1);
    pointerRef.current.active = true;
  };

  const resetPointer = () => {
    pointerRef.current.active = false;
  };

  return (
    <section
      onPointerMove={updatePointer}
      onPointerEnter={updatePointer}
      onPointerLeave={resetPointer}
      style={{
        position: "relative",
        minHeight: "72vh",
        overflow: "hidden",
        borderRadius: "10px",
        background:
          "linear-gradient(180deg, #8f98a6 0%, #aeb4be 36%, #d9c3a0 100%)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "repeating-linear-gradient(90deg, rgba(63,73,87,0.12) 0px, rgba(63,73,87,0.12) 2px, transparent 2px, transparent 220px)",
          pointerEvents: "none",
        }}
      />

      {isClient ? (
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, 0, 17], fov: 34 }}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          style={{ position: "absolute", inset: 0 }}
        >
          <ambientLight intensity={0.75} />
          <directionalLight position={[2, 3, 8]} intensity={1.1} />
          <directionalLight position={[-4, -1, 6]} intensity={0.32} />
          <ShatteredWord pointerRef={pointerRef} />
        </Canvas>
      ) : null}

      <p
        style={{
          position: "absolute",
          bottom: "11%",
          left: "50%",
          transform: "translateX(-50%)",
          margin: 0,
          letterSpacing: "0.04em",
          fontSize: "clamp(0.95rem, 1.35vw, 1.18rem)",
          fontFamily: '"Avenir Next", "Futura", sans-serif',
          color: "rgba(22, 29, 37, 0.86)",
          pointerEvents: "none",
        }}
      >
        We do Architecture.
      </p>
    </section>
  );
}
