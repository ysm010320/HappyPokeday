import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// --- GROUND & SCENE CONFIGURATION ---
const GROUND_Y = -1.1;
const BACKGROUND_COLOR = 0xe6e6e6;
const TARGET_SPAWN_POS = new THREE.Vector3(0, GROUND_Y + 0.25, -1.2);

// Time (seconds) at which the Pokeball is visually fully open inside the clip.
const OPEN_PAUSE_TIME = 2.5;

// --- SOUND TIMINGS (tune these values to adjust SFX timing) ---
const SOUND_TIMINGS = {
  throwDelay: 0,          // Throwing SFX delay in seconds (0 = instant on swipe release)
  popOffset: -0.5,        // Popping SFX offset relative to OPEN_PAUSE_TIME (-0.5 = 0.5s early)
  beamOffset: -0.3,       // Beam SFX offset relative to OPEN_PAUSE_TIME (0 = same time)
  returnBeamOffset: 0     // Return beam SFX offset relative to recall beam start (0 = same time)
};

// --- SOUND VOLUMES (tune these values to adjust SFX volumes) ---
const SOUND_VOLUMES = {
  beamGain: 10.0  // Beam SFX amplification (1.0 = normal, 2.0 = double, 3.0 = triple)
};

// --- ASSET CONFIGURATION ---
// Tune scale and offsetY per model here
const ASSET_CONFIG = {
  bulbasaur: { path: './models/이상해씨.glb', scale: 200.0, offsetY: 0 },
  charizard: { path: './models/리자몽.glb', scale: 2.0, offsetY: 0 },
  pikachu:   { path: './models/피카츄_idle.glb', scale: 1.5, offsetY: 0 },
  cake:      { path: './models/birthday_cake.glb', scale: 5.0, offsetY: 0 },
  balloons:  { path: './models/HappyBirthdayBalloons.glb', scale: 0.4, offsetY: 0 }
};

const loadedAssets = {};

// --- SOUND CONFIGURATION & PRELOAD ---
const SOUND_CONFIG = {
  bulbasaur: './sounds/Bulbasaur.mov',
  charizard: './sounds/charizard.mov',
  pikachu:   './sounds/pikachu.mov',
  tada:      './sounds/Ta-da.mp3',
  fireworks: './sounds/fireworks.mp3',
  throwing:  './sounds/throwing.mov',
  touching:  './sounds/touching.mov',
  popping:   './sounds/popping.mov',
  beam:      './sounds/Beam_quiet.mp3'
};

const loadedSounds = {};

function preloadSounds() {
  Object.keys(SOUND_CONFIG).forEach((key) => {
    const audio = new Audio(SOUND_CONFIG[key]);
    audio.preload = 'auto';
    loadedSounds[key] = audio;
  });
}

function playSound(key) {
  const audio = loadedSounds[key];
  if (!audio) return;
  audio.currentTime = 0;
  audio.play().catch(err => console.warn(`[Sound] Could not play '${key}':`, err));
}

// Web Audio API amplified playback (for sounds that need volume > 1.0)
let audioCtx = null;
function playAmplifiedSound(key, gain = 2.0) {
  const audio = loadedSounds[key];
  if (!audio) return;
  // Lazily create AudioContext on first user interaction
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  fetch(audio.src)
    .then(res => res.arrayBuffer())
    .then(buf => audioCtx.decodeAudioData(buf))
    .then(decoded => {
      const source = audioCtx.createBufferSource();
      source.buffer = decoded;
      const gainNode = audioCtx.createGain();
      gainNode.gain.value = gain;
      source.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      source.start(0);
    })
    .catch(err => console.warn(`[AmplifiedSound] Could not play '${key}':`, err));
}

preloadSounds();

// --- POKEBALL COUNTER UI ---
const pokeballIcons = document.querySelectorAll('.pokeball-icon');

function updatePokeballUI(count) {
  if (!pokeballIcons || pokeballIcons.length === 0) return;
  const total = pokeballIcons.length; // 4
  pokeballIcons.forEach((img, index) => {
    // Change to gray (used_pokeball.png) from right to left as count increases:
    // count 1: index 3 becomes gray
    // count 2: indices 2, 3 become gray
    // count 3: indices 1, 2, 3 become gray
    // count 4: indices 0, 1, 2, 3 become gray
    if (index >= total - count) {
      img.src = './img/used_pokeball.png?v=2';
    } else {
      img.src = './img/unused_pokeball.png?v=2';
    }
  });
}

// --- DOM & SIZES ---
const canvas = document.querySelector('#webgl');

const sizes = {
  width: window.innerWidth,
  height: window.innerHeight
};

// --- SCENE & FOG ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(BACKGROUND_COLOR);
scene.fog = new THREE.FogExp2(BACKGROUND_COLOR, 0.05);

// --- CAMERA ---
const camera = new THREE.PerspectiveCamera(50, sizes.width / sizes.height, 0.1, 100);
camera.position.set(0, 2.0, 5.8);
camera.lookAt(0, 0.2, 0);
scene.add(camera);

// --- RENDERER ---
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(sizes.width, sizes.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

// --- LIGHTING ---
const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.8);
dirLight.position.set(5, 12, 6);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 2048;
dirLight.shadow.mapSize.height = 2048;
dirLight.shadow.camera.near = 0.5;
dirLight.shadow.camera.far = 30;
dirLight.shadow.camera.left = -10;
dirLight.shadow.camera.right = 10;
dirLight.shadow.camera.top = 10;
dirLight.shadow.camera.bottom = -10;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);

// --- SHADOW RECEIVER PLANE ---
const shadowPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(30, 30),
  new THREE.ShadowMaterial({ opacity: 0.4 })
);
shadowPlane.rotation.x = -Math.PI / 2;
shadowPlane.position.y = GROUND_Y;
shadowPlane.receiveShadow = true;
scene.add(shadowPlane);

// --- BALL GROUP (Pivot Centering Wrapper) ---
const ballGroup = new THREE.Group();
scene.add(ballGroup);

// --- STATE ---
let throwCount = 0;
let currentSpawnedObjects = [];
let spawnedMixers = [];

const initialPosition = new THREE.Vector3();
let restingY = GROUND_Y;
let ballRadius = 0.3;
let isDragging = false;
let isThrowing = false;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const dragPlane = new THREE.Plane();
const planeIntersectPoint = new THREE.Vector3();
let pointerHistory = [];

let mixer = null;
let openAction = null;
let clipDuration = 2.0;
const clock = new THREE.Clock();

// --- PRELOAD ASSETS ---
function preloadAssets() {
  const loader = new GLTFLoader();
  const promises = Object.keys(ASSET_CONFIG).map((key) => {
    const config = ASSET_CONFIG[key];
    return new Promise((resolve) => {
      loader.load(
        encodeURI(config.path),
        (gltf) => {
          gltf.scene.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          loadedAssets[key] = gltf;
          console.log(`[Preload] '${key}' loaded.`);
          resolve(gltf);
        },
        undefined,
        (err) => {
          console.error(`[Preload Error] '${key}' (${config.path}):`, err);
          resolve(null);
        }
      );
    });
  });
  return Promise.all(promises);
}

preloadAssets();

// --- POKEBALL MODEL LOADING ---
const loader = new GLTFLoader();
loader.load(
  './models/pokeball_animated.glb',
  (gltf) => {
    const modelMesh = gltf.scene;

    modelMesh.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    const box = new THREE.Box3().setFromObject(modelMesh);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const scale = 0.8 / maxDim;
    modelMesh.scale.setScalar(scale);

    modelMesh.position.x = -center.x * scale;
    modelMesh.position.y = -center.y * scale;
    modelMesh.position.z = -center.z * scale;

    ballGroup.add(modelMesh);

    ballRadius = (size.y * scale) / 2;
    restingY = GROUND_Y + ballRadius;
    initialPosition.set(0, restingY, 0.8);
    ballGroup.position.copy(initialPosition);

    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(modelMesh);
      openAction = mixer.clipAction(gltf.animations[0]);
      openAction.setLoop(THREE.LoopOnce, 1);
      openAction.clampWhenFinished = true;
      clipDuration = gltf.animations[0].duration;
    }
  },
  undefined,
  (error) => console.error("[Pokeball Load Error] './models/pokeball_animated.glb':", error)
);

// --- ENERGY BEAM ---
function shootEnergyBeam(startPos, targetPos, onArrival) {
  const dir = new THREE.Vector3().subVectors(targetPos, startPos);
  const distance = dir.length();
  if (distance < 0.1) { onArrival(); return; }

  const beamGeo = new THREE.CylinderGeometry(0.12, 0.12, distance, 16);
  beamGeo.translate(0, distance / 2, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.95, depthWrite: false });
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.copy(startPos);
  beamMesh.renderOrder = 999;
  beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  scene.add(beamMesh);
  beamMesh.scale.set(1, 0, 1);

  gsap.to(beamMesh.scale, {
    y: 1, duration: 0.25, ease: "power2.out",
    onComplete: () => {
      gsap.to(beamMat, {
        opacity: 0, duration: 0.08,
        onComplete: () => {
          scene.remove(beamMesh);
          beamGeo.dispose();
          beamMat.dispose();
          onArrival();
        }
      });
    }
  });
}

// --- SPAWN LOGIC (Simple: clone + pure ASSET_CONFIG scale) ---
function spawnPokemon(key) {
  const gltf = loadedAssets[key];
  const config = ASSET_CONFIG[key] || { scale: 1.0, offsetY: 0 };
  if (!gltf) {
    console.error(`[Spawn Error] '${key}' not loaded yet.`);
    return;
  }

  const model = SkeletonUtils.clone(gltf.scene);
  model.scale.setScalar(config.scale);
  model.position.set(TARGET_SPAWN_POS.x, GROUND_Y + config.offsetY, TARGET_SPAWN_POS.z);

  const startScale = config.scale;
  model.scale.setScalar(0);
  scene.add(model);

  // Play spawn sound
  playSound(key);

  gsap.to(model.scale, {
    x: startScale, y: startScale, z: startScale,
    duration: 0.8,
    ease: "elastic.out(1, 0.5)"
  });

  currentSpawnedObjects.push(model);

  if (gltf.animations && gltf.animations.length > 0) {
    // Log all animation names for debugging (always visible)
    if (key === 'pikachu') {
      console.log(`[Pikachu Animations] All clips:`, gltf.animations.map(c => c.name));
    }

    // Find a clip with 'idle' in its name (case-insensitive), fallback to animations[0]
    const idleClip = gltf.animations.find(c => c.name.toLowerCase().includes('idle'))
      || gltf.animations[0];
    console.log(`[Spawn] '${key}' playing animation: '${idleClip.name}'`);

    const m = new THREE.AnimationMixer(model);
    m.clipAction(idleClip).setLoop(THREE.LoopRepeat).play();
    spawnedMixers.push(m);
  }
}

function spawnClimax() {
  // Birthday Cake — use original scene directly (no clone, avoids texture/pivot bugs)
  const cakeGltf = loadedAssets['cake'];
  const cakeConfig = ASSET_CONFIG['cake'];
  if (cakeGltf) {
    const cake = cakeGltf.scene;  // original, not cloned
    cake.scale.setScalar(cakeConfig.scale);
    cake.position.set(TARGET_SPAWN_POS.x, GROUND_Y + cakeConfig.offsetY, TARGET_SPAWN_POS.z);
    cake.visible = true;
    scene.add(cake);
    cake.scale.setScalar(0);
    playSound('tada');
    gsap.to(cake.scale, { x: cakeConfig.scale, y: cakeConfig.scale, z: cakeConfig.scale, duration: 0.8, ease: "elastic.out(1, 0.5)" });
    if (cakeGltf.animations && cakeGltf.animations.length > 0) {
      const m = new THREE.AnimationMixer(cake);
      m.clipAction(cakeGltf.animations[0]).setLoop(THREE.LoopRepeat).play();
      spawnedMixers.push(m);
    }
  }

  // Birthday Balloons
  const balloonGltf = loadedAssets['balloons'];
  const balloonConfig = ASSET_CONFIG['balloons'];
  if (balloonGltf) {
    const balloons = SkeletonUtils.clone(balloonGltf.scene);
    balloons.scale.setScalar(0);
    const balloonStartY = GROUND_Y + 0.5 + balloonConfig.offsetY;
    balloons.position.set(TARGET_SPAWN_POS.x, balloonStartY, TARGET_SPAWN_POS.z);
    scene.add(balloons);
    playSound('fireworks');
    gsap.to(balloons.scale, { x: balloonConfig.scale, y: balloonConfig.scale, z: balloonConfig.scale, duration: 1.0, ease: "elastic.out(1, 0.5)" });
    gsap.to(balloons.position, { y: balloonStartY + 1.5, duration: 3.5, ease: "power1.out" });
    if (balloonGltf.animations && balloonGltf.animations.length > 0) {
      const m = new THREE.AnimationMixer(balloons);
      m.clipAction(balloonGltf.animations[0]).setLoop(THREE.LoopRepeat).play();
      spawnedMixers.push(m);
    }
  }
}

function clearSpawnedObjects() {
  currentSpawnedObjects.forEach((obj) => {
    gsap.to(obj.scale, {
      x: 0, y: 0, z: 0, duration: 0.3,
      onComplete: () => {
        scene.remove(obj);
        obj.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
            else child.material.dispose();
          }
        });
      }
    });
  });
  currentSpawnedObjects = [];
  spawnedMixers = [];
}

// --- RECALL POKEMON SEQUENCE ---
function recallPokemon() {
  if (currentSpawnedObjects.length === 0) { resetPokeball(); return; }

  // Step 1: Shrink spawned model to 0 (0.3s)
  currentSpawnedObjects.forEach((obj) => {
    gsap.to(obj.scale, {
      x: 0, y: 0, z: 0, duration: 0.3, ease: "power2.in",
      onComplete: () => {
        scene.remove(obj);
        obj.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
            else child.material.dispose();
          }
        });
      }
    });
  });

  // Step 2: After shrink, shoot reverse beam back to Pokeball (0.25s)
  const returnBeamTime = Math.max(0, 0.3 + SOUND_TIMINGS.returnBeamOffset);
  gsap.delayedCall(returnBeamTime, () => {
    playAmplifiedSound('beam', SOUND_VOLUMES.beamGain);
  });

  gsap.delayedCall(0.3, () => {
    currentSpawnedObjects = [];
    spawnedMixers = [];

    shootEnergyBeam(TARGET_SPAWN_POS.clone(), ballGroup.position.clone(), () => {
      // Step 3: Beam arrived - unpause animation so ball closes
      if (openAction) {
        openAction.paused = false;
        const remaining = Math.max(clipDuration - OPEN_PAUSE_TIME, 0.1);

        // Step 4: After ball closes, return home
        gsap.delayedCall(remaining, () => {
          openAction.stop();
          gsap.to(ballGroup.position, {
            x: initialPosition.x, y: initialPosition.y, z: initialPosition.z,
            duration: 0.5, ease: "power2.inOut",
            onComplete: () => { ballGroup.rotation.set(0, 0, 0); isThrowing = false; }
          });
        });
      } else {
        resetPokeball();
      }
    });
  });
}

// --- POINTER EVENTS ---
function updatePointerNDC(event) {
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
}

function onPointerDown(event) {
  if (isThrowing || ballGroup.children.length === 0 || throwCount >= 4) return;
  updatePointerNDC(event);
  raycaster.setFromCamera(pointer, camera);
  const intersects = raycaster.intersectObject(ballGroup, true);
  if (intersects.length > 0) {
    isDragging = true;
    const cameraDir = camera.getWorldDirection(new THREE.Vector3()).negate();
    dragPlane.setFromNormalAndCoplanarPoint(cameraDir, ballGroup.position);
    pointerHistory = [{ x: event.clientX, y: event.clientY, time: performance.now() }];
  }
}

function onPointerMove(event) {
  if (!isDragging) return;
  updatePointerNDC(event);
  raycaster.setFromCamera(pointer, camera);
  if (raycaster.ray.intersectPlane(dragPlane, planeIntersectPoint)) {
    ballGroup.position.x = planeIntersectPoint.x;
    ballGroup.position.y = planeIntersectPoint.y;
  }
  pointerHistory.push({ x: event.clientX, y: event.clientY, time: performance.now() });
  if (pointerHistory.length > 10) pointerHistory.shift();
}

function onPointerUp(event) {
  if (!isDragging) return;
  isDragging = false;
  const now = performance.now();
  const recent = pointerHistory.filter(p => now - p.time < 150);
  if (recent.length < 2) { returnToInitialPosition(); return; }
  const dt = (recent[recent.length - 1].time - recent[0].time) / 1000;
  if (dt <= 0) { returnToInitialPosition(); return; }
  const deltaY = recent[0].y - recent[recent.length - 1].y;
  const deltaX = recent[recent.length - 1].x - recent[0].x;
  const vy = deltaY / dt;
  const vx = deltaX / dt;
  if (deltaY > 30 && vy > 200) throwPokeball(vx, vy);
  else returnToInitialPosition();
}

// --- THROW & RETURN ---
function throwPokeball(vx, vy) {
  isThrowing = true;
  throwCount++;
  updatePokeballUI(throwCount);

  // SFX: ball launch — delayed by SOUND_TIMINGS.throwDelay
  if (SOUND_TIMINGS.throwDelay <= 0) {
    playSound('throwing');
  } else {
    setTimeout(() => playSound('throwing'), SOUND_TIMINGS.throwDelay * 1000);
  }

  const power = Math.min(Math.max(vy / 800, 0.8), 2.2);
  const targetZ = ballGroup.position.z - (5.5 * power);
  const targetX = ballGroup.position.x + (vx / 700) * power;
  const peakY = ballGroup.position.y + (0.95 * power);
  const duration = 0.85 / Math.sqrt(power);

  const tl = gsap.timeline({
    onComplete: () => {
      // SFX: ball lands on ground
      playSound('touching');

      if (openAction) { openAction.reset(); openAction.paused = false; openAction.play(); }

      // SFX: popping — fires at OPEN_PAUSE_TIME + popOffset (can be before the visual open)
      const poppingTime = Math.max(0, OPEN_PAUSE_TIME + SOUND_TIMINGS.popOffset);
      gsap.delayedCall(poppingTime, () => playSound('popping'));

      gsap.delayedCall(OPEN_PAUSE_TIME, () => {
        if (openAction) openAction.paused = true;

        // SFX: beam fires
        playAmplifiedSound('beam', SOUND_VOLUMES.beamGain);

        shootEnergyBeam(ballGroup.position.clone(), TARGET_SPAWN_POS, () => {
          if (throwCount === 1) {
            spawnPokemon('bulbasaur');
            gsap.delayedCall(3.5, () => recallPokemon());
          } else if (throwCount === 2) {
            spawnPokemon('charizard');
            gsap.delayedCall(3.5, () => recallPokemon());
          } else if (throwCount === 3) {
            spawnPokemon('pikachu');
            gsap.delayedCall(3.5, () => recallPokemon());
          } else {
            spawnClimax();
          }
        });
      });
    }
  });

  tl.to(ballGroup.position, { x: targetX, z: targetZ, duration, ease: "power1.out" }, 0);
  tl.to(ballGroup.position, { y: peakY, duration: duration * 0.45, ease: "power1.out" }, 0);
  tl.to(ballGroup.position, { y: restingY, duration: duration * 0.55, ease: "power2.in" }, duration * 0.45);
  tl.to(ballGroup.rotation, { x: ballGroup.rotation.x - Math.PI * 4, duration, ease: "power1.out" }, 0);
}

function returnToInitialPosition() {
  gsap.to(ballGroup.position, { x: initialPosition.x, y: initialPosition.y, z: initialPosition.z, duration: 0.4, ease: "power2.out" });
  gsap.to(ballGroup.rotation, { x: 0, y: 0, z: 0, duration: 0.4, ease: "power2.out" });
}

function resetPokeball() {
  clearSpawnedObjects();
  if (openAction) {
    openAction.paused = false;
    const remaining = Math.max(clipDuration - OPEN_PAUSE_TIME, 0.1);
    gsap.delayedCall(remaining, () => {
      openAction.stop();
      gsap.to(ballGroup.position, {
        x: initialPosition.x, y: initialPosition.y, z: initialPosition.z,
        duration: 0.5, ease: "power2.inOut",
        onComplete: () => { ballGroup.rotation.set(0, 0, 0); isThrowing = false; }
      });
    });
  } else {
    gsap.to(ballGroup.position, {
      x: initialPosition.x, y: initialPosition.y, z: initialPosition.z,
      duration: 0.5, ease: "power2.inOut",
      onComplete: () => { ballGroup.rotation.set(0, 0, 0); isThrowing = false; }
    });
  }
}

// --- EVENT LISTENERS ---
window.addEventListener('pointerdown', onPointerDown);
window.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerup', onPointerUp);
window.addEventListener('pointercancel', onPointerUp);

// --- RESIZE ---
window.addEventListener('resize', () => {
  sizes.width = window.innerWidth;
  sizes.height = window.innerHeight;
  camera.aspect = sizes.width / sizes.height;
  camera.updateProjectionMatrix();
  renderer.setSize(sizes.width, sizes.height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// --- RENDER LOOP ---
const tick = () => {
  const delta = clock.getDelta();
  if (mixer) mixer.update(delta);
  spawnedMixers.forEach(m => m.update(delta));
  renderer.render(scene, camera);
  window.requestAnimationFrame(tick);
};

tick();
