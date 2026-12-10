import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRMExpression, VRMExpressionMorphTargetBind, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation';
import { SteveVfxLayer } from '/js/vfx-layer.js';
import { CueTimeline } from '/js/cue-timeline.js';
import { SpeakingMotion } from '/js/speaking-motion.js';
import { MOUTH_SHAPES } from '/js/lip-sync.js';
import { AmbientMotion } from '/js/ambient-motion.js';
import { AffectPosture } from '/js/affect-posture.js';

const MOTION_OVERLAY_BONES = [
  'spine', 'chest', 'neck', 'head', 'leftShoulder', 'rightShoulder',
  'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
];
const BONE_CUE_LANES = ['head', 'torso', 'arms'];

const EXPRESSION_KEYS = ['happy', 'angry', 'sad', 'relaxed', 'surprised', ...MOUTH_SHAPES];
// Steve's emotion faces are whole-face morphs that also shape the mouth, which fights lip sync. While he
// talks, each emotion shifts to an eyes-and-brows version built from the model's own morphs.
const UPPER_FACE = { happy: 'Joy', sad: 'Sorrow', surprised: 'Surprised', angry: 'Angry', relaxed: 'Fun' };
// After a reaction pose returns, its face stays on at this strength for as long as he keeps talking.
const AFTERGLOW_STRENGTH = 0.5;
const CONTROLLED_BONES = [
  'spine',
  'chest',
  'neck',
  'head',
  'leftShoulder',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightShoulder',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftIndexProximal',
  'leftIndexIntermediate',
  'leftMiddleProximal',
  'leftMiddleIntermediate',
  'leftRingProximal',
  'leftRingIntermediate',
  'leftLittleProximal',
  'leftLittleIntermediate',
  'rightIndexProximal',
  'rightIndexIntermediate',
  'rightMiddleProximal',
  'rightMiddleIntermediate',
  'rightRingProximal',
  'rightRingIntermediate',
  'rightLittleProximal',
  'rightLittleIntermediate',
];

const CAMERA_PRESETS = {
  face: { yOffset: 0.105, distance: 0.78, fov: 29 },
  bust: { yOffset: -0.01, distance: 1.24, fov: 30 },
  waist: { yOffset: -0.24, distance: 1.82, fov: 32 },
  full: { yOffset: -0.48, distance: 3.55, fov: 36 },
};

const DEG2RAD = Math.PI / 180;

function dampFactor(dt, durationMs) {
  const tau = Math.max(0.03, (durationMs || 280) / 1000 / 3);
  return 1 - Math.exp(-dt / tau);
}

export class SteveStageRuntime {
  constructor(canvas, reportCue = () => {}) {
    this.reportCue = reportCue;
    this.timeline = new CueTimeline(reportCue);
    this.actors = new Map();
    this.activeVoiceActor = 'steve';
    this.speaking = new SpeakingMotion();
    this.cueFrame = this.timeline.frame;
    this.mood = {
      outlook: 0, energy: 0, edge: 0,
      joy: 0, sadness: 0, anger: 0, anxiety: 0, excitement: 0, curiosity: 0,
    };
    this.targetMood = { ...this.mood };
    this.sceneStartedAt = performance.now();
    this.affectPosture = new AffectPosture();
    this.ambient = new AmbientMotion(this.sceneStartedAt);
    this.idleWeight = 1;
    this.listening = false;
    this.listeningWeight = 0;
    // Bedtime: a yawn, eyes closing, head drooping and slow breaths; a bright pop when he wakes.
    this.sleeping = false;
    this.sleepWeight = 0;
    this.sleepChangedAt = -10;
    this.motionOverlays = MOTION_OVERLAY_BONES.map(name => ({ name, node: null, baseGain: 1, base: new THREE.Quaternion() }));
    this.canvas = canvas;
    this.poses = {};
    this.activePoseId = 'neutral';
    this.stageSettings = {
      background: 'studio',
      cameraPreset: 'bust',
      autoBlink: true,
      idleMotion: true,
      effectsEnabled: true,
    };

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 30);
    this.camera.position.set(0, 1.42, 1.05);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = true;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 4.5;
    this.controls.target.set(0, 1.38, 0);

    this.setupLighting();

    this.lookTarget = new THREE.Object3D();
    this.lookTarget.position.set(0, 1.45, 1.5);
    this.scene.add(this.lookTarget);

    this.vfx = new SteveVfxLayer(this.scene);

    this.vrm = null;
    this.headWorldY = 1.45;
    this.stageSetGroup = null;
    this.stageSetPromise = null;
    this.stageSetUrl = '/models/hostage_studio.glb';
    this.stageAnchors = new Map();
    this.stageProps = new Map();
    this.stagePropSpecs = new Map();
    this.propCache = new Map();
    this.onAirGlowMaterial = null;
    this.mixer = null;
    this.vrmaCache = new Map();
    this.clipCache = new Map();
    this.vrmaInflight = new Map();
    this.activeVrmaAction = null;
    this.usingVrmaClip = false;
    this.poseRequestSeq = 0;

    // Layer state
    this.elapsed = 0;
    this.poseEnteredAt = 0;
    this.expressionWeights = Object.fromEntries(EXPRESSION_KEYS.map((k) => [k, 0]));
    this.voiceWeights = Object.fromEntries(MOUTH_SHAPES.map((key) => [key, 0]));
    this.voiceBlend = 0;
    this.afterglow = null;
    this.afterglowWeight = 0;
    this.morphWeights = {};
    this.morphMeshes = [];
    this.allHumanoidBones = [...CONTROLLED_BONES];
    this.currentBoneQuats = Object.fromEntries(CONTROLLED_BONES.map((b) => [b, new THREE.Quaternion()]));
    this.targetBoneQuats = Object.fromEntries(CONTROLLED_BONES.map((b) => [b, new THREE.Quaternion()]));
    this.vrmaBlendFromQuats = Object.fromEntries(CONTROLLED_BONES.map((b) => [b, new THREE.Quaternion()]));
    this.restHipsPos = new THREE.Vector3();
    this.currentHipsPos = new THREE.Vector3();
    this.vrmaBlendFromHipsPos = new THREE.Vector3();
    this.vrmaBlendElapsed = 0;
    this.vrmaBlendDuration = 0;
    this.currentGazeOffset = new THREE.Vector3(0, 0, 1.5);

    // Autonomic blink state
    this.blinkTimer = 2.5;
    this.blinkPhase = -1;
    this.doubleBlinkPending = false;

    // Scratch math objects to avoid GC pressure in render loop
    this._euler = new THREE.Euler(0, 0, 0, 'XYZ');
    this._motionQuat = new THREE.Quaternion();
    this._combinedQuat = new THREE.Quaternion();
    this._gazeGoal = new THREE.Vector3();
    this._tmpPos = new THREE.Vector3();

    this.setLoader = new GLTFLoader();
    this.loader = new GLTFLoader();
    this.loader.register((parser) => new VRMLoaderPlugin(parser));
    this.loader.register((parser) => new VRMAnimationLoaderPlugin(parser));

    window.addEventListener('resize', () => this.onResize());
  }

  setupLighting() {
    const keyLight = new THREE.DirectionalLight(0xfff6ed, 1.75);
    keyLight.position.set(1.2, 2.1, 2.2);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xcfe4ff, 0.75);
    fillLight.position.set(-1.6, 1.4, 1.2);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x9be7ff, 0.85);
    rimLight.position.set(0.0, 2.0, -2.0);
    this.scene.add(rimLight);

    const ambient = new THREE.HemisphereLight(0xf6f8ff, 0x2a2f3d, 0.7);
    this.scene.add(ambient);

    this.lights = { key: keyLight, fill: fillLight, rim: rimLight, ambient };
    this.lightTargets = {
      default: {
        keyColor: new THREE.Color(0xfff6ed), keyInt: 1.75,
        fillColor: new THREE.Color(0xcfe4ff), fillInt: 0.75,
        rimColor: new THREE.Color(0x9be7ff), rimInt: 0.85,
      },
      scared: {
        keyColor: new THREE.Color(0xdbeafe), keyInt: 0.95,
        fillColor: new THREE.Color(0x818cf8), fillInt: 0.6,
        rimColor: new THREE.Color(0x6366f1), rimInt: 1.9,
      },
      annoyed: {
        keyColor: new THREE.Color(0xffe4d6), keyInt: 1.15,
        fillColor: new THREE.Color(0xfda4af), fillInt: 0.55,
        rimColor: new THREE.Color(0xff3b5c), rimInt: 1.95,
      },
      laughing: {
        keyColor: new THREE.Color(0xfff0f6), keyInt: 2.05,
        fillColor: new THREE.Color(0xf5d0fe), fillInt: 0.85,
        rimColor: new THREE.Color(0xff70d9), rimInt: 1.5,
      },
      happy: {
        keyColor: new THREE.Color(0xfff5e6), keyInt: 2.1,
        fillColor: new THREE.Color(0xfde68a), fillInt: 0.88,
        rimColor: new THREE.Color(0xff70d9), rimInt: 1.75,
      },
      thinking: {
        keyColor: new THREE.Color(0xf0f4ff), keyInt: 1.55,
        fillColor: new THREE.Color(0xa5f3fc), fillInt: 0.7,
        rimColor: new THREE.Color(0x38bdf8), rimInt: 1.55,
      },
      confused: {
        keyColor: new THREE.Color(0xfefce8), keyInt: 1.65,
        fillColor: new THREE.Color(0x99f6e4), fillInt: 0.72,
        rimColor: new THREE.Color(0x2dd4bf), rimInt: 1.5,
      },
      excited: {
        keyColor: new THREE.Color(0xfff0fa), keyInt: 2.15,
        fillColor: new THREE.Color(0xf0abfc), fillInt: 0.9,
        rimColor: new THREE.Color(0xe879f9), rimInt: 1.8,
      },
      speaking: {
        keyColor: new THREE.Color(0xfff6f9), keyInt: 1.85,
        fillColor: new THREE.Color(0xe9d5ff), fillInt: 0.78,
        rimColor: new THREE.Color(0xc084fc), rimInt: 1.2,
      },
    };
    this.cameraFlair = { shakeTime: 0, shakeDuration: 0.4, shakeAmp: 0, fovOffset: 0, zoomOffset: 0, currentZoom: 0 };
  }

  async loadAvatar(url = '/assets/Steve.vrm') {
    const gltf = await this.loader.loadAsync(url);
    const vrm = gltf.userData.vrm;
    if (!vrm) {
      throw new Error('Failed to parse VRM from Steve.vrm');
    }

    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);

    this.morphMeshes = [];
    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
      if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
        this.morphMeshes.push(obj);
      }
    });

    this.vrm = vrm;
    this.addUpperFaceExpressions(vrm);
    this.scene.add(vrm.scene);
    this.mixer = new THREE.AnimationMixer(vrm.scene);

    // Collect every normalized humanoid bone (including hips, upperChest, legs, feet, and thumbs)
    // so VRMA <-> procedural transitions smoothly blend the full skeleton + hip translation.
    const discoveredBones = Object.keys(vrm.humanoid?.humanBones || {});
    this.allHumanoidBones = [];
    for (const boneName of discoveredBones) {
      const node = vrm.humanoid.getNormalizedBoneNode(boneName);
      if (node) {
        this.allHumanoidBones.push(boneName);
        if (!this.currentBoneQuats[boneName]) this.currentBoneQuats[boneName] = new THREE.Quaternion();
        if (!this.targetBoneQuats[boneName]) this.targetBoneQuats[boneName] = new THREE.Quaternion();
        if (!this.vrmaBlendFromQuats[boneName]) this.vrmaBlendFromQuats[boneName] = new THREE.Quaternion();
        if (boneName === 'hips') {
          this.restHipsPos.copy(node.position);
          this.currentHipsPos.copy(node.position);
          this.vrmaBlendFromHipsPos.copy(node.position);
        }
      }
    }
    if (this.allHumanoidBones.length === 0) {
      this.allHumanoidBones = [...CONTROLLED_BONES];
    }

    if (vrm.lookAt) {
      vrm.lookAt.target = this.lookTarget;
    }

    // Measure actual head bone Y for accurate camera framing
    vrm.scene.updateMatrixWorld(true);
    const headNode = vrm.humanoid?.getNormalizedBoneNode('head');
    if (headNode) {
      const pos = new THREE.Vector3();
      headNode.getWorldPosition(pos);
      this.headWorldY = pos.y;
      this.vfx.setAnchorY(this.headWorldY);
    }

    this.applyCameraPreset(this.stageSettings.cameraPreset);
    this.setPose(this.activePoseId, true);
    this.preloadVrmAnimations();
    return vrm;
  }

  get guest() {
    return this.actors.get('guest') ?? this.actors.values().next().value ?? null;
  }

  getActor(actorId = 'steve') {
    if (!actorId || actorId === 'steve') {
      return this.vrm ? { id: 'steve', vrm: this.vrm, timeline: this.timeline, speaking: this.speaking } : null;
    }
    return this.actors.get(actorId) ?? null;
  }

  async loadActor(actorId, url = '/assets/girl.vrm', { position = null, style = null } = {}) {
    const id = actorId || 'guest';
    this.unloadActor(id);
    const gltf = await this.loader.loadAsync(url);
    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error(`Failed to parse VRM for actor '${id}'.`);
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    const materials = [];
    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat?.color && !materials.some(m => m.mat === mat)) {
          materials.push({ mat, name: String(mat.name || obj.name || '').toLowerCase(), orig: mat.color.clone() });
        }
      }
    });
    const defaultX = this.actors.size === 0 ? 0.55 : -0.7;
    const pos = position || { x: defaultX, y: 0, z: 0 };
    vrm.scene.position.set(pos.x ?? defaultX, pos.y ?? 0, pos.z ?? 0);
    this.scene.add(vrm.scene);

    const restQuats = {};
    const restScales = {};
    for (const name of [...MOTION_OVERLAY_BONES, 'hips']) {
      const node = vrm.humanoid?.getNormalizedBoneNode(name);
      if (node) {
        restQuats[name] = node.quaternion.clone();
        restScales[name] = node.scale.clone();
      }
    }
    const actor = {
      id,
      vrm,
      url,
      customPosition: Boolean(position),
      restQuats,
      restScales,
      materials,
      attachments: [],
      timeline: new CueTimeline(this.reportCue),
      speaking: new SpeakingMotion(),
      voiceWeights: Object.fromEntries(MOUTH_SHAPES.map(k => [k, 0])),
      voiceBlend: 0,
    };
    this.actors.set(id, actor);
    if (style) this.styleActor(id, style);
    return vrm;
  }

  styleActor(actorId, style = {}) {
    const actor = this.actors.get(actorId);
    if (!actor?.vrm) return;
    const { vrm, restScales, materials, attachments } = actor;
    // Clear previous bone attachments
    for (const att of attachments) att.parent?.remove(att);
    attachments.length = 0;

    // 1. Body proportions via normalized bone scales
    const scale = style.scale || {};
    const setScale = (boneName, sx = 1, sy = 1, sz = 1) => {
      const node = vrm.humanoid?.getNormalizedBoneNode(boneName);
      const rest = restScales[boneName];
      if (node && rest) node.scale.set(rest.x * sx, rest.y * sy, rest.z * sz);
    };
    const h = Number(scale.height) || 1;
    const w = Number(scale.width) || 1;
    const headS = Number(scale.head) || 1;
    setScale('hips', w, h, w);
    setScale('chest', Number(scale.torso) || 1, 1, Number(scale.torso) || 1);
    setScale('head', headS, headS, headS);

    // 2. Material tinting (hair vs outfit)
    const tint = style.tint || {};
    for (const { mat, name, orig } of materials) {
      mat.color.copy(orig);
      if (tint.hair && name.includes('hair')) {
        mat.color.set(tint.hair);
      } else if (tint.outfit && (name.includes('cloth') || name.includes('top') || name.includes('bottom') || name.includes('shoe') || name.includes('accessory'))) {
        mat.color.multiply(new THREE.Color(tint.outfit));
      }
    }

    // 3. Bone-attached props (crown on head, nametag on chest)
    if (style.prop === 'crown') {
      const head = vrm.humanoid?.getNormalizedBoneNode('head');
      if (head) {
        const crown = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.06, 0.07, 6),
          new THREE.MeshStandardMaterial({ color: 0xffd24d, metalness: 0.7, roughness: 0.25 }),
        );
        crown.position.set(0, 0.23, 0.01);
        head.add(crown);
        attachments.push(crown);
      }
    } else if (style.prop === 'nametag') {
      const chest = vrm.humanoid?.getNormalizedBoneNode('chest');
      if (chest) {
        const tag = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, 0.05, 0.01),
          new THREE.MeshStandardMaterial({ color: 0xfff5fb, roughness: 0.4 }),
        );
        tag.position.set(0.08, 0.08, 0.11);
        chest.add(tag);
        attachments.push(tag);
      }
    }
  }

  unloadActor(actorId) {
    const actor = this.actors.get(actorId);
    if (!actor) return;
    this.scene.remove(actor.vrm.scene);
    this.actors.delete(actorId);
  }

  async loadGuest(url = '/outfits/Steve_Crimson_Boss.vrm', style = null) {
    return this.loadActor('guest', url, { style });
  }

  styleGuest(style = {}) {
    return this.styleActor('guest', style);
  }

  unloadGuest() {
    this.unloadActor('guest');
  }

  playPerformance(msg, now, heardSentences) {
    const byActor = new Map();
    const defaultActor = msg.actor || 'steve';
    for (const cue of msg.cues || []) {
      const actorId = cue.actor || defaultActor;
      if (!byActor.has(actorId)) byActor.set(actorId, []);
      byActor.get(actorId).push(cue);
    }
    for (const [actorId, cues] of byActor) {
      const actor = this.getActor(actorId);
      actor?.timeline.play({ ...msg, cues }, now, msg.turnId ? heardSentences : undefined);
    }
  }

  stopPerformance(id) {
    this.timeline.stop(id);
    for (const actor of this.actors.values()) actor.timeline.stop(id);
  }

  updateActors(now, dt) {
    const list = [...this.actors.values()];
    const count = list.length;
    list.forEach((actor, idx) => {
      if (!actor.customPosition) {
        const targetX = count === 1 ? 0.55 : (idx % 2 === 0 ? -0.7 : 0.7) * (1 + Math.floor(idx / 2) * 0.45);
        actor.vrm.scene.position.x = THREE.MathUtils.lerp(actor.vrm.scene.position.x, targetX, dampFactor(dt, 180));
      }
      this.updateActor(actor, now, dt);
    });
  }

  updateActor(actor, now, dt) {
    if (!actor?.vrm) return;
    const { vrm, restQuats, timeline } = actor;
    const frame = timeline.sample(now);
    const humanoid = vrm.humanoid;
    if (humanoid) {
      for (const name of MOTION_OVERLAY_BONES) {
        const node = humanoid.getNormalizedBoneNode(name);
        const rest = restQuats[name];
        if (!node || !rest) continue;
        node.quaternion.copy(rest);
        let x = 0, y = 0, z = 0;
        for (const lane of BONE_CUE_LANES) {
          const cue = frame[lane];
          const offset = cue?.motion?.bones?.[name];
          if (!offset) continue;
          x += offset[0] * cue.weight;
          y += offset[1] * cue.weight;
          z += offset[2] * cue.weight;
        }
        if (x || y || z) {
          this._euler.set(x * DEG2RAD, y * DEG2RAD, z * DEG2RAD, 'XYZ');
          node.quaternion.multiply(this._motionQuat.setFromEuler(this._euler));
        }
      }
    }
    const em = vrm.expressionManager;
    if (em) {
      const resetNames = ['happy', 'angry', 'sad', 'relaxed', 'surprised', 'blink', 'lookUp', 'lookDown', 'lookLeft', 'lookRight'];
      const vals = Object.fromEntries(resetNames.map(k => [k, 0]));
      for (const lane of ['face', 'gaze', 'brows']) {
        const cue = frame[lane];
        if (!cue?.motion) continue;
        for (const [k, v] of Object.entries(cue.motion.expressions || {})) {
          if (k in vals) vals[k] += v * cue.weight;
        }
        for (const [k, v] of Object.entries(cue.motion.gaze || {})) {
          if (k in vals) vals[k] += v * cue.weight;
        }
      }
      for (const [k, v] of Object.entries(vals)) em.setValue(k, Math.min(1, Math.max(0, v)));

      const mouth = this.activeVoiceActor === actor.id ? this.readVoiceMouth?.() : null;
      const mouthAlpha = dampFactor(dt, 100);
      actor.voiceBlend = THREE.MathUtils.lerp(actor.voiceBlend, mouth ? 1 : 0, mouthAlpha);
      for (const shape of MOUTH_SHAPES) {
        const target = mouth ? (mouth[shape] ?? 0) : 0;
        actor.voiceWeights[shape] = THREE.MathUtils.lerp(actor.voiceWeights[shape], target, mouthAlpha);
        em.setValue(shape, Math.min(1, Math.max(0, actor.voiceWeights[shape] * actor.voiceBlend)));
      }
    }
    vrm.update(dt);
    timeline.afterRender();
  }

  setCatalog(poses, applyCurrent = true) {
    this.poses = poses || {};
    this.preloadVrmAnimations();
    if (applyCurrent) {
      this.setPose(this.activePoseId, true);
    }
  }

  preloadVrmAnimations() {
    if (!this.vrm || !this.poses) return;
    for (const def of Object.values(this.poses)) {
      if (def?.vrmaAvailable && def.vrma && !this.clipCache.has(def.vrma)) {
        this.loadVrmaClip(def.vrma).catch(() => {});
      }
    }
  }

  applyStageSettings(patch = {}) {
    const cameraChanged = patch.cameraPreset && patch.cameraPreset !== this.stageSettings.cameraPreset;
    const effectsChanged =
      typeof patch.effectsEnabled === 'boolean' &&
      patch.effectsEnabled !== this.stageSettings.effectsEnabled;
    const bgChanged = typeof patch.background === 'string' && patch.background !== this.stageSettings.background;

    Object.assign(this.stageSettings, patch);
    if (cameraChanged) {
      this.applyCameraPreset(patch.cameraPreset);
    }
    if (effectsChanged) {
      this.vfx.setEnabled(patch.effectsEnabled);
    }
    if (bgChanged || patch.background === 'room') {
      this.setBackgroundRoomVisible(this.stageSettings.background === 'room');
    }
  }

  async ensureStageSetLoaded() {
    if (this.stageSetGroup) return this.stageSetGroup;
    if (this.stageSetPromise) return this.stageSetPromise;
    return this.loadStageSet(this.stageSetUrl);
  }

  indexStageAnchors(root) {
    this.stageAnchors.clear();
    if (!root) return;
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (obj.name && obj.name.startsWith('Anchor_')) {
        this.stageAnchors.set(obj.name, obj);
      }
    });
  }

  resolveStageAnchor(anchorName) {
    if (!anchorName) return null;
    const key = anchorName.startsWith('Anchor_') ? anchorName : `Anchor_${anchorName}`;
    return this.stageAnchors.get(key) || null;
  }

  async loadStageSet(url = '/models/hostage_studio.glb') {
    const targetUrl = url || '/models/hostage_studio.glb';
    if (this.stageSetGroup && this.stageSetUrl === targetUrl) return this.stageSetGroup;
    this.stageSetUrl = targetUrl;

    if (this.stageSetGroup) {
      this.scene.remove(this.stageSetGroup);
      this.stageSetGroup = null;
      this.stageAnchors.clear();
      this.onAirGlowMaterial = null;
    }

    this.stageSetPromise = this.setLoader
      .loadAsync(targetUrl)
      .then((gltf) => {
        const root = gltf.scene;
        root.name = `StageSet_${targetUrl.split('/').pop()}`;
        root.visible = this.stageSettings.background === 'room';
        root.traverse((obj) => {
          if (obj.isMesh && obj.name === 'Hostage_OnAirSign_Glow' && obj.material) {
            obj.material = obj.material.clone();
            this.onAirGlowMaterial = obj.material;
          }
        });
        if (targetUrl.includes('hostage_studio')) {
          const neonBounce = new THREE.PointLight(0xff4fd8, 1.15, 4.5);
          neonBounce.position.set(0.35, 1.55, -0.82);
          root.add(neonBounce);
        }

        this.stageSetGroup = root;
        this.scene.add(root);
        this.indexStageAnchors(root);
        this.updateStudioSign();
        this.reattachAnchoredProps();
        return root;
      })
      .catch((err) => {
        console.warn('Failed to load stage set:', targetUrl, err);
        this.stageSetPromise = null;
        return null;
      });

    return this.stageSetPromise;
  }

  reattachAnchoredProps() {
    for (const [propId, spec] of this.stagePropSpecs.entries()) {
      const propRoot = this.stageProps.get(propId);
      if (!propRoot || !spec?.anchor) continue;
      this.placePropObject(propRoot, spec);
    }
  }

  placePropObject(propRoot, { anchor = null, position = [0, 0.8, 0.48], rotation = [0, 0, 0], scale = 1 } = {}) {
    const anchorObj = this.resolveStageAnchor(anchor);
    if (anchorObj) {
      const worldPos = new THREE.Vector3();
      anchorObj.getWorldPosition(worldPos);
      propRoot.position.set(
        worldPos.x + (position[0] ?? 0),
        worldPos.y + (position[1] ?? 0),
        worldPos.z + (position[2] ?? 0),
      );
    } else {
      propRoot.position.set(position[0] ?? 0, position[1] ?? 0, position[2] ?? 0);
    }
    propRoot.rotation.set(rotation[0] ?? 0, rotation[1] ?? 0, rotation[2] ?? 0);
    const s = typeof scale === 'number' && scale > 0 ? scale : 1;
    propRoot.scale.set(s, s, s);
  }

  /**
   * Dream shows turn the stage into a window into his imagination: the 3D set and props step aside so the dream's
   * pictures show behind him, and come back when the show ends.
   */
  setDreamBackdrop(on) {
    this.dreamBackdrop = Boolean(on);
    if (this.stageSetGroup) this.stageSetGroup.visible = !this.dreamBackdrop && this.stageSettings.background === 'room';
    for (const propRoot of this.stageProps.values()) propRoot.visible = !this.dreamBackdrop;
  }

  async setBackgroundRoomVisible(visible) {
    if (!visible || this.dreamBackdrop) {
      if (this.stageSetGroup) this.stageSetGroup.visible = false;
      return;
    }
    const group = await this.ensureStageSetLoaded();
    if (group) {
      group.visible = this.stageSettings.background === 'room';
    }
  }

  updateStudioSign() {
    if (!this.onAirGlowMaterial) return;
    // Set dressing only; this does not establish broadcast state for Steve.
    this.onAirGlowMaterial.color.setHex(0xff3b8d);
    this.onAirGlowMaterial.emissive.setHex(0xff2474);
    this.onAirGlowMaterial.emissiveIntensity = 2.0;
    this.onAirGlowMaterial.needsUpdate = true;
  }

  async loadStageProp(propId, url, spec = {}) {
    if (!propId || !url) return null;
    this.unloadStageProp(propId);
    let template = this.propCache.get(url);
    if (!template) {
      const gltf = await this.setLoader.loadAsync(url);
      template = gltf.scene;
      this.propCache.set(url, template);
    }
    const propRoot = template.clone(true);
    propRoot.name = `StageProp_${propId}`;
    this.placePropObject(propRoot, spec);
    propRoot.visible = !this.dreamBackdrop;
    this.scene.add(propRoot);
    this.stageProps.set(propId, propRoot);
    this.stagePropSpecs.set(propId, spec);
    return propRoot;
  }

  unloadStageProp(propId) {
    const existing = this.stageProps.get(propId);
    if (existing) this.scene.remove(existing);
    this.stageProps.delete(propId);
    this.stagePropSpecs.delete(propId);
  }

  clearStageProps() {
    for (const propRoot of this.stageProps.values()) {
      this.scene.remove(propRoot);
    }
    this.stageProps.clear();
    this.stagePropSpecs.clear();
  }

  /** Bedtime on the stage: true starts a yawn and lets him drift off; false wakes him with a happy pop. */
  setSleeping(sleeping) {
    const next = Boolean(sleeping);
    if (next === this.sleeping) return;
    this.sleeping = next;
    this.sleepChangedAt = this.elapsed;
  }

  triggerBurst(kind = 'fireworks') {
    this.vfx.triggerBurst(kind);
  }

  applyCameraPreset(presetName) {
    const preset = CAMERA_PRESETS[presetName] || CAMERA_PRESETS.bust;
    const focusY = this.headWorldY + preset.yOffset;
    this.baseCameraFov = preset.fov;
    this.camera.fov = preset.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(0, focusY + 0.03, preset.distance);
    this.controls.target.set(0, focusY, 0);
    this.controls.update();
  }

  triggerCameraFlair(poseId) {
    if (!this.cameraFlair) return;
    if (poseId === 'scared') {
      this.cameraFlair.shakeDuration = 0.45;
      this.cameraFlair.shakeTime = 0.45;
      this.cameraFlair.shakeAmp = 0.018;
      this.cameraFlair.fovOffset = 3.2;
    } else if (poseId === 'laughing') {
      this.cameraFlair.shakeDuration = 0.36;
      this.cameraFlair.shakeTime = 0.36;
      this.cameraFlair.shakeAmp = 0.011;
      this.cameraFlair.fovOffset = -2.2;
    } else if (poseId === 'excited') {
      this.cameraFlair.shakeDuration = 0.4;
      this.cameraFlair.shakeTime = 0.4;
      this.cameraFlair.shakeAmp = 0.012;
      this.cameraFlair.fovOffset = -2.6;
    } else if (poseId === 'happy') {
      this.cameraFlair.shakeDuration = 0.25;
      this.cameraFlair.shakeTime = 0.25;
      this.cameraFlair.shakeAmp = 0.008;
      this.cameraFlair.fovOffset = -2.4;
    } else if (poseId === 'confused') {
      this.cameraFlair.shakeDuration = 0.28;
      this.cameraFlair.shakeTime = 0.28;
      this.cameraFlair.shakeAmp = 0.007;
      this.cameraFlair.fovOffset = 1.8;
    }
  }

  updateLightingAndCamera(dt) {
    if (this.lights && this.lightTargets) {
      const target = this.lightTargets[this.activePoseId] || this.lightTargets.default;
      const k = dampFactor(dt, 140);
      this.lights.key.color.lerp(target.keyColor, k);
      this.lights.key.intensity = THREE.MathUtils.lerp(this.lights.key.intensity, target.keyInt, k);
      this.lights.fill.color.lerp(target.fillColor, k);
      this.lights.fill.intensity = THREE.MathUtils.lerp(this.lights.fill.intensity, target.fillInt, k);
      this.lights.rim.color.lerp(target.rimColor, k);
      this.lights.rim.intensity = THREE.MathUtils.lerp(this.lights.rim.intensity, target.rimInt, k);
    }

    if (this.cameraFlair && this.baseCameraFov) {
      const f = this.cameraFlair;
      const steadyFov = this.activePoseId === 'annoyed' ? -2.2 : this.activePoseId === 'thinking' ? -1.4 : 0;
      f.fovOffset = THREE.MathUtils.lerp(f.fovOffset, steadyFov, dampFactor(dt, 160));
      const nextFov = this.baseCameraFov + f.fovOffset;
      if (Math.abs(this.camera.fov - nextFov) > 0.01) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      if (f.shakeTime > 0) {
        f.shakeTime = Math.max(0, f.shakeTime - dt);
        const decay = f.shakeTime / f.shakeDuration;
        const amp = f.shakeAmp * decay;
        const sx = Math.sin(this.elapsed * 58) * amp;
        const sy = Math.cos(this.elapsed * 47) * amp * 0.7;
        this.controls.target.x += sx;
        this.controls.target.y += sy;
        this.controls.update();
        this.controls.target.x -= sx;
        this.controls.target.y -= sy;
      }
    }
  }

  snapshotLiveBones(targetQuatMap, targetHipsPos = null) {
    const humanoid = this.vrm?.humanoid;
    if (!humanoid) return;
    // The new pose gets its own overlay on the next frame.
    this.removeMotionOverlays();
    for (const boneName of this.allHumanoidBones) {
      const node = humanoid.getNormalizedBoneNode(boneName);
      if (node) {
        if (targetQuatMap[boneName]) {
          targetQuatMap[boneName].copy(node.quaternion);
        }
        if (targetHipsPos && boneName === 'hips') {
          targetHipsPos.copy(node.position);
        }
      }
    }
  }

  stopActiveVrma(seedProcedural = true) {
    if (seedProcedural) {
      this.snapshotLiveBones(this.currentBoneQuats, this.currentHipsPos);
    }
    this.mixer?.stopAllAction();
    this.activeVrmaAction = null;
    this.usingVrmaClip = false;
    this.vrmaBlendDuration = 0;
  }

  async loadVrmaClip(vrmaUrl) {
    if (this.clipCache.has(vrmaUrl)) return this.clipCache.get(vrmaUrl);
    if (this.vrmaInflight.has(vrmaUrl)) return this.vrmaInflight.get(vrmaUrl);

    const task = (async () => {
      let vrmAnim = this.vrmaCache.get(vrmaUrl);
      if (vrmAnim === undefined) {
        const gltf = await this.loader.loadAsync(vrmaUrl);
        vrmAnim = gltf.userData.vrmAnimations?.[0] || null;
        this.vrmaCache.set(vrmaUrl, vrmAnim);
      }
      const clip = vrmAnim && this.vrm ? createVRMAnimationClip(vrmAnim, this.vrm) : null;
      this.clipCache.set(vrmaUrl, clip);
      return clip;
    })();

    this.vrmaInflight.set(vrmaUrl, task);
    try {
      return await task;
    } finally {
      this.vrmaInflight.delete(vrmaUrl);
    }
  }

  async setPose(poseId, immediate = false) {
    if (!this.poses[poseId]) return;

    const reqSeq = ++this.poseRequestSeq;
    const previous = this.poses[this.activePoseId];
    // A reaction's body move is short, but its face carries on, softened, while he finishes talking.
    if (this.poses[poseId].lifecycle === 'impulse' || immediate) this.afterglow = null;
    else if (previous?.lifecycle === 'impulse' && this.speaking.isActive(performance.now())) {
      this.afterglow = previous.expressions || null;
      this.afterglowWeight = AFTERGLOW_STRENGTH;
    }
    this.activePoseId = poseId;
    this.poseEnteredAt = this.elapsed;
    const poseDef = this.poses[poseId];
    this.vfx.setPose(poseId, poseDef.effects || {}, !immediate && poseDef.lifecycle === 'impulse');
    if (!immediate) this.triggerCameraFlair(poseId);

    // Update procedural bone targets across full skeleton (unposed bones smoothly return to rest)
    const posture = poseDef.posture || {};
    for (const boneName of this.allHumanoidBones) {
      const deg = posture[boneName];
      if (deg) {
        this._euler.set(deg[0] * DEG2RAD, deg[1] * DEG2RAD, deg[2] * DEG2RAD, 'XYZ');
        this.targetBoneQuats[boneName].setFromEuler(this._euler);
      } else {
        this.targetBoneQuats[boneName].identity();
      }
      if (immediate) {
        this.currentBoneQuats[boneName].copy(this.targetBoneQuats[boneName]);
      }
    }
    if (immediate) {
      this.currentHipsPos.copy(this.restHipsPos);
    }

    // Optional VRMA clip playback if a .vrma asset exists for this pose
    if (poseDef.vrmaAvailable && poseDef.vrma && this.vrm && this.mixer) {
      await this.playVrmaForPose(poseId, poseDef.vrma, (poseDef.transitionMs || 280) / 1000, reqSeq);
    } else if (this.activeVrmaAction || this.usingVrmaClip) {
      this.stopActiveVrma(!immediate);
    }
  }

  async playVrmaForPose(poseId, vrmaUrl, fadeSeconds, reqSeq) {
    try {
      const clip = await this.loadVrmaClip(vrmaUrl);

      // Guard against stale completion if a newer pose request started while loading
      if (reqSeq !== this.poseRequestSeq || this.activePoseId !== poseId) return;

      if (!clip) {
        if (this.activeVrmaAction || this.usingVrmaClip) {
          this.stopActiveVrma(true);
        }
        return;
      }

      const nextAction = this.mixer.clipAction(clip);
      nextAction.enabled = true;
      nextAction.reset();
      nextAction.setEffectiveWeight(1);
      nextAction.setLoop(
        this.poses[poseId]?.lifecycle === 'impulse' ? THREE.LoopOnce : THREE.LoopRepeat,
        Infinity,
      );
      nextAction.clampWhenFinished = true;

      if (this.usingVrmaClip && this.activeVrmaAction && this.activeVrmaAction !== nextAction) {
        this.activeVrmaAction.crossFadeTo(nextAction, fadeSeconds, true);
        this.vrmaBlendDuration = 0;
      } else {
        // Blend smoothly across full skeleton + hips position from procedural pose into VRMA
        this.snapshotLiveBones(this.vrmaBlendFromQuats, this.vrmaBlendFromHipsPos);
        this.vrmaBlendElapsed = 0;
        this.vrmaBlendDuration = fadeSeconds;
      }

      nextAction.play();
      this.activeVrmaAction = nextAction;
      this.usingVrmaClip = true;
    } catch {
      this.clipCache.set(vrmaUrl, null);
      this.vrmaCache.set(vrmaUrl, null);
      // Obsolete load errors must never stop a newer active pose/animation
      if (reqSeq !== this.poseRequestSeq || this.activePoseId !== poseId) return;
      if (this.activeVrmaAction || this.usingVrmaClip) {
        this.stopActiveVrma(true);
      }
    }
  }

  /** Registers "<emotion>Upper" expressions: the emotion's brow and eye morphs without its mouth. */
  addUpperFaceExpressions(vrm) {
    this.upperFace = {};
    const mgr = vrm.expressionManager;
    if (!mgr) return;
    for (const [key, morph] of Object.entries(UPPER_FACE)) {
      const primitives = mgr.getExpression(key)?.binds.find(bind => bind.primitives)?.primitives;
      const dictionary = primitives?.[0]?.morphTargetDictionary;
      if (!dictionary) continue;
      const expression = new VRMExpression(`${key}Upper`);
      for (const part of ['BRW', 'EYE']) {
        const index = dictionary[`Fcl_${part}_${morph}`];
        if (index !== undefined) expression.addBind(new VRMExpressionMorphTargetBind({ primitives, index, weight: 1 }));
      }
      if (!expression.binds.length) continue;
      vrm.scene.add(expression);
      mgr.registerExpression(expression);
      this.upperFace[key] = expression.expressionName;
    }
  }

  updateExpressions(dt, poseDef) {
    const mgr = this.vrm?.expressionManager;
    if (!mgr) return;

    const targetExp = poseDef.expressions || {};
    const alpha = dampFactor(dt, poseDef.transitionMs || 260);
    const motion = poseDef.motion || {};
    const mouth = this.activeVoiceActor === 'steve' ? this.readVoiceMouth?.() : null;
    const mouthAlpha = dampFactor(dt, 100);
    this.voiceBlend = THREE.MathUtils.lerp(this.voiceBlend, mouth ? 1 : 0, mouthAlpha);
    const glowing = this.afterglow && this.speaking.isActive(performance.now());
    this.afterglowWeight = THREE.MathUtils.lerp(this.afterglowWeight, glowing ? AFTERGLOW_STRENGTH : 0, dampFactor(dt, 700));
    if (!glowing && this.afterglowWeight < 0.01) this.afterglow = null;

    for (const key of EXPRESSION_KEYS) {
      let goal = targetExp[key] ?? 0;
      const face = this.cueFrame.face;
      if (face) goal += face.weight * (face.motion.expressions?.[key] ?? 0);
      const glow = this.afterglow?.[key];
      if (glow && !MOUTH_SHAPES.includes(key)) goal = Math.max(goal, glow * this.afterglowWeight);
      if (key === 'happy' && this.stageSettings.idleMotion) goal += Math.max(0, this.mood.joy || this.mood.outlook) * 0.45;
      if (key === 'sad' && this.stageSettings.idleMotion) goal += Math.max(0, this.mood.sadness) * 0.52;
      if (key === 'angry' && this.stageSettings.idleMotion) goal += Math.max(0, this.mood.anger) * 0.08;
      if (key === 'surprised' && this.stageSettings.idleMotion) goal += Math.max(0, this.mood.excitement) * 0.16;
      // Bedtime: a big yawn as he goes down, a soft relaxed face asleep, and a beaming one as he wakes.
      const sleepAge = this.elapsed - this.sleepChangedAt;
      const yawn = this.sleeping && sleepAge < 2.4 ? Math.sin((sleepAge / 2.4) * Math.PI) : 0;
      const waking = !this.sleeping && sleepAge < 2.2 ? Math.sin((sleepAge / 2.2) * Math.PI) : 0;
      if (this.sleepWeight > 0 || yawn) {
        if (key === 'happy') goal *= 1 - Math.max(this.sleepWeight, yawn);
        if (key === 'relaxed') goal += this.sleepWeight * 0.55;
        if (key === 'aa') goal = Math.max(goal, yawn * 0.85);
        if (key === 'oh') goal = Math.max(goal, yawn * 0.35);
      }
      if (waking && key === 'happy') goal = Math.max(goal, waking * 0.9);

      // Dynamic laugh mouth pulse while laughing is active
      if (key === 'aa' && motion.laughBounce) {
        const poseAge = this.elapsed - this.poseEnteredAt;
        goal = 0.22 + 0.36 * (0.5 + 0.5 * Math.sin(poseAge * 16));
      }

      this.expressionWeights[key] = THREE.MathUtils.lerp(this.expressionWeights[key], THREE.MathUtils.clamp(goal, 0, 1), alpha);
      let weight = this.expressionWeights[key];
      if (Object.hasOwn(this.voiceWeights, key)) {
        this.voiceWeights[key] = THREE.MathUtils.lerp(this.voiceWeights[key], mouth?.[key] ?? 0, mouthAlpha);
        weight = THREE.MathUtils.lerp(weight, this.voiceWeights[key], this.voiceBlend);
      }
      const upper = this.upperFace?.[key];
      if (upper) {
        mgr.setValue(key, weight * (1 - this.voiceBlend));
        mgr.setValue(upper, weight * this.voiceBlend);
      } else mgr.setValue(key, weight);
    }

    // Autonomic blink layer (suppressed softly when eyes are squinting happily)
    let blinkWeight = 0;
    if (this.stageSettings.autoBlink) {
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt / 0.16;
        if (this.blinkPhase >= 1) {
          this.blinkPhase = -1;
          if (this.doubleBlinkPending) {
            this.doubleBlinkPending = false;
            this.blinkTimer = 0.14;
          } else {
            this.blinkTimer = 2.3 + Math.random() * 3.4;
          }
        } else {
          blinkWeight = Math.sin(this.blinkPhase * Math.PI);
        }
      } else {
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) {
          this.blinkPhase = 0;
          this.doubleBlinkPending = Math.random() < 0.18;
        }
      }

      const happySquint = this.expressionWeights.happy || 0;
      const maxBlink = Math.max(0.15, 1.0 - happySquint * 0.72);
      blinkWeight = Math.min(blinkWeight, maxBlink);
    }

    // Asleep his eyes stay shut, and they squeeze shut through the yawn.
    const yawnAge = this.elapsed - this.sleepChangedAt;
    const yawnSqueeze = this.sleeping && yawnAge < 2.4 ? Math.sin((yawnAge / 2.4) * Math.PI) * 0.9 : 0;
    mgr.setValue('blink', Math.max(blinkWeight, this.sleepWeight, yawnSqueeze));
  }

  updateGaze(dt, poseDef, now) {
    const gaze = poseDef.gaze || { x: 0, y: 0, z: 1.5 };
    const alpha = dampFactor(dt, poseDef.transitionMs || 260);

    let microX = 0;
    let microY = 0;
    if (this.idleWeight > 0) {
      const sceneSeconds = (now - this.sceneStartedAt) / 1000;
      const stillness = (1 - Math.max(0, this.mood.edge) * 0.65) * this.idleWeight * (1 - 0.6 * this.listeningWeight);
      microX = (Math.sin(sceneSeconds * 0.65) * 0.03 + Math.sin(sceneSeconds * 1.9) * 0.01) * stillness;
      microY = Math.cos(sceneSeconds * 0.52) * 0.02 * stillness;
    }

    const cue = this.cueFrame.gaze;
    if (cue) {
      microX += cue.motion.gaze[0] * cue.weight;
      microY += cue.motion.gaze[1] * cue.weight;
    }
    this._gazeGoal.set(gaze.x + microX, gaze.y + microY, gaze.z);
    this.currentGazeOffset.lerp(this._gazeGoal, alpha);

    this.lookTarget.position.set(
      this.currentGazeOffset.x,
      this.headWorldY + this.currentGazeOffset.y,
      this.currentGazeOffset.z,
    );
  }

  updateBones(dt, poseDef) {
    const humanoid = this.vrm?.humanoid;
    if (!humanoid || this.usingVrmaClip) return;

    const alpha = dampFactor(dt, poseDef.transitionMs || 300);
    const idleOn = this.stageSettings.idleMotion;
    const t = this.elapsed;
    const poseAge = Math.max(0, t - (this.poseEnteredAt || 0));
    const scaredRecoil = poseDef.id === 'scared' && poseAge < 0.38 ? Math.sin((poseAge / 0.38) * Math.PI) : 0;
    const annoyedSigh = poseDef.id === 'annoyed' && poseAge < 0.55 ? Math.sin((poseAge / 0.55) * Math.PI) : 0;
    const annoyedShake = poseDef.id === 'annoyed' && poseAge >= 0.45
      ? Math.sin((poseAge - 0.45) * 9.0) * Math.exp(-(poseAge - 0.45) * 1.4) * 11
      : 0;
    const happyPop = poseDef.id === 'happy' && poseAge < 0.9
      ? Math.abs(Math.sin((poseAge / 0.45) * Math.PI)) * (1 - poseAge / 0.9)
      : 0;
    const thinkBeat = poseDef.id === 'thinking' && poseAge < 1.1
      ? Math.sin((poseAge / 1.1) * Math.PI)
      : 0;
    const confusedBeat = poseDef.id === 'confused' && poseAge < 1.15
      ? Math.sin((poseAge / 1.15) * Math.PI)
      : 0;
    const neutralSettle = poseDef.id === 'neutral' && poseAge < 0.65
      ? Math.sin((poseAge / 0.65) * Math.PI)
      : 0;

    const annoyedFlick = poseDef.id === 'annoyed' && poseAge > 0.35 && poseAge < 1.85
      ? Math.sin(((poseAge - 0.35) / 1.5) * Math.PI)
      : 0;
    this.vrm.scene.position.y = scaredRecoil * 0.025 + annoyedSigh * 0.012 + happyPop * 0.022 + neutralSettle * 0.008;

    // Smoothly return hips translation to rest after VRMA clips release
    this.currentHipsPos.lerp(this.restHipsPos, alpha);

    for (const boneName of this.allHumanoidBones) {
      const node = humanoid.getNormalizedBoneNode(boneName);
      if (!node) continue;
      if (boneName === 'hips') {
        node.position.copy(this.currentHipsPos);
      }

      this.currentBoneQuats[boneName].slerp(this.targetBoneQuats[boneName], alpha);
      this._combinedQuat.copy(this.currentBoneQuats[boneName]);

      if (idleOn) {
        let ox = 0;
        let oy = 0;
        let oz = 0;

        if (boneName === 'spine') {
          ox = -scaredRecoil * 9 - annoyedSigh * 4;
        } else if (boneName === 'chest') {
          ox = -scaredRecoil * 8 - annoyedSigh * 6 - happyPop * 4 - neutralSettle * 3;
        } else if (boneName === 'head') {
          ox = -scaredRecoil * 10 - annoyedSigh * 5 - thinkBeat * 7 + happyPop * 4;
          oy = annoyedShake + confusedBeat * 8 - thinkBeat * 5;
          oz = happyPop * 7 + confusedBeat * 10 + thinkBeat * 5;
        } else if (boneName === 'leftShoulder') {
          oz = -confusedBeat * 8 - neutralSettle * 3;
        } else if (boneName === 'rightShoulder') {
          oz = confusedBeat * 8 + neutralSettle * 3;
        } else if (boneName === 'leftUpperArm') {
          ox = -happyPop * 16 - confusedBeat * 12;
          oz = happyPop * 10 + confusedBeat * 8;
        } else if (boneName === 'rightUpperArm') {
          ox = -annoyedFlick * 14 - happyPop * 16 - confusedBeat * 12;
          oz = annoyedFlick * 12 - happyPop * 10 - confusedBeat * 8;
        } else if (boneName === 'leftLowerArm') {
          oy = -happyPop * 18 - confusedBeat * 22;
        } else if (boneName === 'rightLowerArm') {
          oy = -annoyedFlick * 34 + happyPop * 18 + confusedBeat * 22;
        } else if (boneName === 'rightHand') {
          ox = Math.sin(poseAge * 9.0) * annoyedFlick * 16 + thinkBeat * 10 + confusedBeat * 14;
          oz = Math.cos(poseAge * 7.0) * annoyedFlick * 12 + happyPop * 12;
        } else if (boneName === 'leftHand') {
          ox = confusedBeat * 14;
          oz = -happyPop * 12;
        }

        if (ox !== 0 || oy !== 0 || oz !== 0) {
          this._euler.set(ox * DEG2RAD, oy * DEG2RAD, oz * DEG2RAD, 'XYZ');
          this._motionQuat.setFromEuler(this._euler);
          this._combinedQuat.multiply(this._motionQuat);
        }
      }

      // Asleep: head droops and tips to one side, and his chest rises and falls slowly.
      if (this.sleepWeight > 0) {
        const s = this.sleepWeight;
        const breath = Math.sin(t * 1.15);
        let sx = 0, sz = 0;
        if (boneName === 'head') { sx = 14 * s + breath * 1.2 * s; sz = 9 * s; }
        else if (boneName === 'neck') sx = 9 * s;
        else if (boneName === 'chest') sx = 3 * s + breath * 2.2 * s;
        else if (boneName === 'spine') sx = 4 * s;
        if (sx || sz) {
          this._euler.set(sx * DEG2RAD, 0, sz * DEG2RAD, 'XYZ');
          this._motionQuat.setFromEuler(this._euler);
          this._combinedQuat.multiply(this._motionQuat);
        }
      }

      node.quaternion.copy(this._combinedQuat);
    }
  }

  updateMorphs(dt, poseDef) {
    if (!this.morphMeshes.length) return;

    const targetMorphs = poseDef.morphs || {};
    const alpha = dampFactor(dt, poseDef.transitionMs || 240);

    for (const key of Object.keys(targetMorphs)) {
      if (!(key in this.morphWeights)) {
        this.morphWeights[key] = 0;
      }
    }

    const face = this.cueFrame.face;
    const cueMorphs = face?.motion.morphs;
    if (cueMorphs) {
      for (const key of Object.keys(cueMorphs)) this.morphWeights[key] ??= 0;
    }
    const brows = this.cueFrame.brows;
    const browMorphs = brows?.motion.morphs;
    if (browMorphs) {
      for (const key of Object.keys(browMorphs)) this.morphWeights[key] ??= 0;
    }
    const edge = this.stageSettings.idleMotion ? Math.max(0, this.mood.anger || this.mood.edge) : 0;
    const angry = this.stageSettings.idleMotion ? Math.max(0, this.mood.anger) : 0;
    const anxious = this.stageSettings.idleMotion ? Math.max(0, this.mood.anxiety) : 0;
    const curious = this.stageSettings.idleMotion ? Math.max(0, this.mood.curiosity) : 0;
    if (edge) {
      this.morphWeights.Fcl_BRW_Angry ??= 0;
      this.morphWeights.Fcl_EYE_Angry ??= 0;
      this.morphWeights.Fcl_EYE_Close ??= 0;
    }
    if (angry) this.morphWeights.Fcl_MTH_Angry ??= 0;
    if (anxious) this.morphWeights.Fcl_BRW_Sad ??= 0;
    if (curious) this.morphWeights.Fcl_EYE_Spread ??= 0;
    for (const key of Object.keys(this.morphWeights)) {
      const cueWeight = (cueMorphs?.[key] ?? 0) * (face?.weight ?? 0);
      const ambientWeight = key === 'Fcl_BRW_Angry' ? edge * 0.62
        : key === 'Fcl_EYE_Angry' ? edge * 0.48
          : key === 'Fcl_EYE_Close' ? edge * 0.22
            : key === 'Fcl_MTH_Angry' ? angry * 0.34
              : key === 'Fcl_BRW_Sad' ? anxious * 0.32
                : key === 'Fcl_EYE_Spread' ? curious * 0.55
                  : 0;
      const browWeight = (browMorphs?.[key] ?? 0) * (brows?.weight ?? 0);
      const goal = Math.min(1, (targetMorphs[key] ?? 0) + cueWeight + browWeight + ambientWeight);
      this.morphWeights[key] = THREE.MathUtils.lerp(this.morphWeights[key], goal, alpha);
      const val = this.morphWeights[key];
      // Tone down mouth-pose morphs that would fight the audio-driven shapes.
      const weight = key.startsWith('Fcl_MTH_') ? val * (1 - this.voiceBlend * 0.82) : val;
      if (val < 0.001 && goal === 0) {
        this.morphWeights[key] = 0;
      }

      for (const mesh of this.morphMeshes) {
        const idx = mesh.morphTargetDictionary[key];
        if (idx !== undefined) {
          if (key === 'Fcl_EYE_Close') {
            mesh.morphTargetInfluences[idx] = Math.max(mesh.morphTargetInfluences[idx] || 0, this.morphWeights[key]);
          } else {
            mesh.morphTargetInfluences[idx] = weight;
          }
        }
      }
    }
  }

  setAffect(affect) {
    if (!affect?.baseline) return;
    const base = affect.baseline;
    const dJoy = (affect.joy ?? base.joy ?? 0.35) - (base.joy ?? 0.35);
    const dSad = (affect.sadness ?? base.sadness ?? 0.05) - (base.sadness ?? 0.05);
    const dAnger = (affect.anger ?? base.anger ?? 0.02) - (base.anger ?? 0.02);
    const dAnxiety = (affect.anxiety ?? base.anxiety ?? 0.08) - (base.anxiety ?? 0.08);
    const dExcitement = (affect.excitement ?? base.excitement ?? 0.25) - (base.excitement ?? 0.25);
    const dCuriosity = (affect.curiosity ?? base.curiosity ?? 0.4) - (base.curiosity ?? 0.4);
    this.targetMood.joy = dJoy;
    this.targetMood.sadness = dSad;
    this.targetMood.anger = dAnger;
    this.targetMood.anxiety = dAnxiety;
    this.targetMood.excitement = dExcitement;
    this.targetMood.curiosity = dCuriosity;
    this.targetMood.outlook = dJoy - dSad;
    this.targetMood.energy = dExcitement - 0.3 * dSad;
    this.targetMood.edge = dAnger + 0.55 * dAnxiety;
  }

  removeMotionOverlays() {
    for (const overlay of this.motionOverlays) {
      if (!overlay.node) continue;
      overlay.node.quaternion.copy(overlay.base);
      overlay.node = null;
    }
  }

  applyMotionOverlays(now, dt) {
    const humanoid = this.vrm.humanoid;
    if (!humanoid) return;
    const posture = this.affectPosture.sample(this.mood);
    const ambient = this.ambient.sample(now, this.mood, this.idleWeight, this.listeningWeight);
    const speech = this.speaking.sample(now, this.mood.energy);
    const handoff = dampFactor(dt, 140);
    for (const overlay of this.motionOverlays) {
      const name = overlay.name;
      let x = 0;
      let y = 0;
      let z = 0;
      let override = 0;
      for (const lane of BONE_CUE_LANES) {
        const cue = this.cueFrame[lane];
        const offset = cue?.motion.bones?.[name];
        if (!offset) continue;
        override = Math.max(override, cue.override);
        x += offset[0] * cue.weight;
        y += offset[1] * cue.weight;
        z += offset[2] * cue.weight;
      }
      const postureOffset = posture[name];
      const ambientOffset = ambient[name];
      const speechOffset = speech?.[name];
      overlay.baseGain = THREE.MathUtils.lerp(overlay.baseGain, 1 - override, handoff);
      if (postureOffset || ambientOffset || speechOffset) {
        const gain = overlay.baseGain;
        x += ((postureOffset?.[0] ?? 0) + (ambientOffset?.[0] ?? 0) + (speechOffset?.[0] ?? 0)) * gain;
        y += ((postureOffset?.[1] ?? 0) + (ambientOffset?.[1] ?? 0) + (speechOffset?.[1] ?? 0)) * gain;
        z += ((postureOffset?.[2] ?? 0) + (ambientOffset?.[2] ?? 0) + (speechOffset?.[2] ?? 0)) * gain;
      }
      if (!(x || y || z)) continue;
      const node = humanoid.getNormalizedBoneNode(name);
      if (!node) continue;
      overlay.node = node;
      overlay.base.copy(node.quaternion);
      this._euler.set(x * DEG2RAD, y * DEG2RAD, z * DEG2RAD, 'XYZ');
      node.quaternion.multiply(this._motionQuat.setFromEuler(this._euler));
    }
  }

  start() {
    let lastTime = performance.now();

    const tick = (now) => {
      requestAnimationFrame(tick);
      // A resting stage draws nothing while the cockpit's own stage is showing; stage.js keeps its cue clock running.
      if (this.resting) { lastTime = now; return; }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      this.elapsed += dt;
      const moodBlend = dampFactor(dt, 1400);
      for (const key of Object.keys(this.mood)) {
        this.mood[key] = THREE.MathUtils.lerp(this.mood[key], this.targetMood[key], moodBlend);
      }
      const idleTarget = this.stageSettings.idleMotion ? 1 : 0;
      this.idleWeight = THREE.MathUtils.lerp(this.idleWeight, idleTarget, dampFactor(dt, 300));
      if (Math.abs(this.idleWeight - idleTarget) < 0.001) this.idleWeight = idleTarget;
      // He drifts off slowly after the yawn and wakes a little quicker.
      const sleepAge = this.elapsed - this.sleepChangedAt;
      const sleepTarget = this.sleeping && sleepAge > 1.2 ? 1 : 0;
      this.sleepWeight = THREE.MathUtils.lerp(this.sleepWeight, sleepTarget, dampFactor(dt, this.sleeping ? 1800 : 700));
      if (Math.abs(this.sleepWeight - sleepTarget) < 0.001) this.sleepWeight = sleepTarget;
      const listeningTarget = this.listening ? idleTarget : 0;
      this.listeningWeight = THREE.MathUtils.lerp(this.listeningWeight, listeningTarget, dampFactor(dt, 320));
      if (Math.abs(this.listeningWeight - listeningTarget) < 0.001) this.listeningWeight = listeningTarget;

      const poseDef = this.poses[this.activePoseId] || this.poses.neutral || {};

      if (this.vrm) {
        const targetSteveX = this.actors.size === 1 ? -0.45 : 0;
        this.vrm.scene.position.x = THREE.MathUtils.lerp(
          this.vrm.scene.position.x,
          targetSteveX,
          dampFactor(dt, 180),
        );
        this.removeMotionOverlays();
        this.cueFrame = this.timeline.sample(now);
        if (this.mixer && this.usingVrmaClip) {
          this.mixer.update(dt);
          this.vrm.scene.position.y = THREE.MathUtils.lerp(this.vrm.scene.position.y, 0, dampFactor(dt, 220));
          if (this.vrmaBlendDuration > 0 && this.vrmaBlendElapsed < this.vrmaBlendDuration) {
            this.vrmaBlendElapsed += dt;
            const raw = Math.min(1, this.vrmaBlendElapsed / this.vrmaBlendDuration);
            const alpha = raw * raw * (3 - 2 * raw);
            const humanoid = this.vrm.humanoid;
            if (humanoid) {
              for (const boneName of this.allHumanoidBones) {
                const node = humanoid.getNormalizedBoneNode(boneName);
                if (node) {
                  if (boneName === 'hips') {
                    this._tmpPos.copy(this.vrmaBlendFromHipsPos).lerp(node.position, alpha);
                    node.position.copy(this._tmpPos);
                  }
                  if (this.vrmaBlendFromQuats[boneName]) {
                    this._combinedQuat.copy(this.vrmaBlendFromQuats[boneName]).slerp(node.quaternion, alpha);
                    node.quaternion.copy(this._combinedQuat);
                  }
                }
              }
            }
          }
        }
        this.updateBones(dt, poseDef);
        this.applyMotionOverlays(now, dt);
        this.updateExpressions(dt, poseDef);
        this.updateGaze(dt, poseDef, now);
        this.vrm.update(dt);
        this.updateMorphs(dt, poseDef);
      }
      this.updateActors(now, dt);

      // Sparkles come off his words in time with how open his mouth is.
      const mouthOpen = this.voiceBlend * Math.max(0, ...Object.values(this.voiceWeights));
      if (this.vfx.enabled) this.vfx.emitSparkle(dt, mouthOpen);
      this.vfx.update(dt);
      this.controls.update();
      this.updateLightingAndCamera(dt);
      this.renderer.render(this.scene, this.camera);
      this.timeline.afterRender();
    };

    requestAnimationFrame(tick);
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}
