import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { computeCasusStage } from './cardanoMath.js';

const COLORS = {
  bg: 0xeaf0f6,
  boardTop: 0xf6f8fb,
  boardEdge: 0xcbd5e1,
  trayFill: 0xe2e8f0,
  trayLine: 0x64748b,
  primary: 0x2563eb,
  primaryEdge: 0x1d4ed8,
  secondary: 0xd97706,
  secondaryEdge: 0xb45309,
  prism: 0x0d9488,
  prismEdge: 0x0f766e,
  frame: 0x475569,
  conflict: 0xdc2626,
  conflictEdge: 0x991b1b,
};

const WORLD_SIZE = 2.6;
const HALF = WORLD_SIZE / 2;

function createSolidBlock(w, h, d, color, edgeColor, opacity = 1.0) {
  const group = new THREE.Group();
  const isTranslucent = opacity < 0.99;

  const geom = new THREE.BoxGeometry(Math.max(w, 0.004), Math.max(h, 0.004), Math.max(d, 0.004));
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.42,
    metalness: 0.03,
    transparent: isTranslucent,
    opacity,
    depthWrite: !isTranslucent,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = !isTranslucent;
  mesh.receiveShadow = true;
  group.add(mesh);

  const edgeGeom = new THREE.EdgesGeometry(geom);
  const edgeMat = new THREE.LineBasicMaterial({
    color: edgeColor,
    transparent: true,
    opacity: isTranslucent ? 0.9 : 0.72,
  });
  const edges = new THREE.LineSegments(edgeGeom, edgeMat);
  group.add(edges);

  group.userData = { mesh, edges };
  return group;
}

function createImpossibleSquarePlane(size) {
  const group = new THREE.Group();
  const planeGeom = new THREE.PlaneGeometry(size, size);
  const planeMat = new THREE.MeshBasicMaterial({
    color: COLORS.conflict,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(planeGeom, planeMat));

  const borderMat = new THREE.LineBasicMaterial({
    color: COLORS.conflictEdge,
    transparent: true,
    opacity: 0.95,
  });
  group.add(new THREE.LineSegments(new THREE.EdgesGeometry(planeGeom), borderMat));

  const pts = [];
  const h = size / 2;
  const steps = 6;
  for (let i = -steps + 1; i < steps; i++) {
    const off = (i / steps) * size;
    const x1 = Math.max(-h, -h + off);
    const y1 = Math.max(-h, -h - off);
    const x2 = Math.min(h, h + off);
    const y2 = Math.min(h, h - off);
    pts.push(new THREE.Vector3(x1, y1, 0.005), new THREE.Vector3(x2, y2, 0.005));
  }
  const hatchMat = new THREE.LineBasicMaterial({
    color: COLORS.conflict,
    transparent: true,
    opacity: 0.6,
  });
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), hatchMat));

  group.userData = { planeMat, borderMat, hatchMat };
  return group;
}

function createWireFrameBox(w, h, d, color = COLORS.frame, opacity = 0.4) {
  const geom = new THREE.BoxGeometry(w, h, d);
  const edges = new THREE.EdgesGeometry(geom);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.LineSegments(edges, mat);
  geom.dispose();
  return line;
}

function disposeGroup(group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}

export class CardanoScene {
  constructor(canvasEl, labelLayerEl) {
    this.canvas = canvasEl;
    this.labelLayer = labelLayerEl;
    this.prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COLORS.bg);

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 120);
    this.defaultCamPos = new THREE.Vector3(6.6, 5.4, 7.6);
    this.defaultTarget = new THREE.Vector3(0, 1.15, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 16.0;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();

    this._setupLightsAndBase();

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.state = {
      preset: null,
      explode: 0.18,
      targetStageProgress: 0,
      showLabels: true,
      visibility: { primary: true, prisms: true, secondary: true },
      highlightRole: null,
    };

    this.currentStageProgress = 0;
    this.realPieces = [];
    this.casusRig = null;
    this.labelSpecs = [];
    this.labelEls = new Map();
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this._rafId = null;

    this._onResize = this._handleResize.bind(this);
    window.addEventListener('resize', this._onResize);
    this._handleResize();
    this._startLoop();
  }

  _setupLightsAndBase() {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.12);
    hemi.position.set(0, 14, 0);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.12);
    key.position.set(7, 13, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 30;
    const d = 7.0;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0004;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.42);
    fill.position.set(-7, 5, -6);
    this.scene.add(fill);

    const boardGeom = new THREE.BoxGeometry(10.5, 0.2, 8.4);
    const board = new THREE.Mesh(
      boardGeom,
      new THREE.MeshStandardMaterial({ color: COLORS.boardTop, roughness: 0.88 })
    );
    board.position.set(0, -0.1, 0);
    board.receiveShadow = true;
    this.scene.add(board);

    const boardEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(boardGeom),
      new THREE.LineBasicMaterial({ color: COLORS.boardEdge })
    );
    boardEdge.position.copy(board.position);
    this.scene.add(boardEdge);

    const matGrid = new THREE.GridHelper(8.0, 16, 0xd8e0ea, 0xe6ecf4);
    matGrid.scale.set(1.25, 1, 0.98);
    matGrid.position.y = 0.002;
    this.scene.add(matGrid);

    const traySize = WORLD_SIZE + 0.14;
    const trayPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(traySize, traySize),
      new THREE.MeshBasicMaterial({ color: COLORS.trayFill, transparent: true, opacity: 0.55 })
    );
    trayPlane.rotation.x = -Math.PI / 2;
    trayPlane.position.y = 0.004;
    this.scene.add(trayPlane);

    const trayBorder = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(traySize, traySize)),
      new THREE.LineBasicMaterial({ color: COLORS.trayLine, transparent: true, opacity: 0.68 })
    );
    trayBorder.rotation.x = -Math.PI / 2;
    trayBorder.position.y = 0.006;
    this.scene.add(trayBorder);
  }

  _handleResize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  resetCamera() {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  setState(patch) {
    const prevPreset = this.state.preset;
    Object.assign(this.state, patch);

    const presetChanged = !prevPreset || prevPreset.id !== this.state.preset.id;
    if (presetChanged) {
      this.currentStageProgress = this.state.targetStageProgress;
      this._rebuildScene();
    } else {
      this._applyRealTransforms();
      this._applyRealVisibility();
      if (this.casusRig && this.prefersReducedMotion) {
        this.currentStageProgress = this.state.targetStageProgress;
        this._applyCasusStage(this.currentStageProgress);
      }
    }
  }

  _clearLabels() {
    this.labelLayer.innerHTML = '';
    this.labelEls.clear();
    this.labelSpecs = [];
  }

  _registerLabel(id, text, variant, getWorldPos, role = null) {
    const el = document.createElement('div');
    el.className = `scene-label scene-label--${variant}`;
    el.textContent = text;
    this.labelLayer.appendChild(el);
    this.labelEls.set(id, el);
    this.labelSpecs.push({ id, getWorldPos, role });
    return el;
  }

  _rebuildScene() {
    disposeGroup(this.rootGroup);
    this._clearLabels();
    this.realPieces = [];
    this.casusRig = null;

    const preset = this.state.preset;
    if (!preset) return;

    if (preset.regime === 'positive-p') {
      this._buildRealDissection(preset);
      this._applyRealTransforms();
      this._applyRealVisibility();
    } else {
      this._buildCasusScene(preset);
      this._applyCasusStage(this.currentStageProgress);
    }
  }

  _buildRealDissection(preset) {
    const scale = WORLD_SIZE / preset.outerSide;
    const xLen = preset.x * scale;
    const yLen = preset.y * scale;

    const frame = createWireFrameBox(WORLD_SIZE + 0.02, WORLD_SIZE + 0.02, WORLD_SIZE + 0.02, COLORS.frame, 0.35);
    frame.position.set(0, HALF, 0);
    this.rootGroup.add(frame);

    const addPiece = (role, size, center, explodeDir, color, edgeColor, labelText, labelVariant) => {
      const grp = createSolidBlock(size[0], size[1], size[2], color, edgeColor, 1.0);
      const basePos = new THREE.Vector3(...center);
      grp.position.copy(basePos);
      this.rootGroup.add(grp);
      this.realPieces.push({
        role,
        group: grp,
        basePos,
        explodeDir: new THREE.Vector3(...explodeDir),
      });
      if (labelText) {
        this._registerLabel(
          `${role}-${this.realPieces.length}`,
          labelText,
          labelVariant,
          () => grp.position.clone().add(new THREE.Vector3(0, size[1] * 0.5 + 0.14, 0)),
          role
        );
      }
    };

    // 1. x^3 cube (2x2x2 = 8)
    addPiece(
      'primary',
      [xLen, xLen, xLen],
      [-HALF + yLen + xLen / 2, xLen / 2, -HALF + yLen + xLen / 2],
      [0.42, 0, 0.42],
      COLORS.primary,
      COLORS.primaryEdge,
      `x³ (부피 ${preset.xCubed})`,
      'primary'
    );

    // 2. Removed corner cube y^3 (1x1x1 = 1)
    addPiece(
      'secondary',
      [yLen, yLen, yLen],
      [-HALF + yLen / 2, xLen + yLen / 2, -HALF + yLen / 2],
      [-0.95, 0.85, -0.95],
      COLORS.secondary,
      COLORS.secondaryEdge,
      `덜어낼 y³ (부피 ${preset.Y3})`,
      'secondary'
    );

    // 3. Three identical rectangular prisms (3x2x1 = 6 each)
    addPiece(
      'prisms',
      [yLen, xLen, WORLD_SIZE],
      [-HALF + yLen / 2, xLen / 2, 0],
      [-0.9, 0, 0.12],
      COLORS.prism,
      COLORS.prismEdge,
      `직육면체 3개 (각 ${preset.prismVol})`,
      'prism'
    );
    addPiece(
      'prisms',
      [WORLD_SIZE, yLen, xLen],
      [0, xLen + yLen / 2, -HALF + yLen + xLen / 2],
      [-0.08, 0.85, 0.22],
      COLORS.prism,
      COLORS.prismEdge,
      null,
      'prism'
    );
    addPiece(
      'prisms',
      [xLen, WORLD_SIZE, yLen],
      [-HALF + yLen + xLen / 2, HALF, -HALF + yLen / 2],
      [0.22, 0, -0.9],
      COLORS.prism,
      COLORS.prismEdge,
      null,
      'prism'
    );

    this._registerLabel(
      'dim-outer',
      `큰 정육면체 한 변 z = ${preset.z} (x = ${preset.x}, y = ${preset.y})`,
      'dim-outer',
      () => new THREE.Vector3(0, 0.08, HALF + 0.5)
    );
  }

  _applyRealTransforms() {
    const dist = this.state.explode * 1.1;
    for (const p of this.realPieces) {
      p.group.position.copy(p.basePos).addScaledVector(p.explodeDir, dist);
    }
  }

  _applyRealVisibility() {
    const vis = this.state.visibility;
    const hl = this.state.highlightRole;
    for (const p of this.realPieces) {
      p.group.visible = vis[p.role] !== false;
      const isDimmed = Boolean(hl && hl !== p.role);
      const mat = p.group.userData.mesh.material;
      const eMat = p.group.userData.edges.material;
      mat.opacity = isDimmed ? 0.2 : 1.0;
      if (mat.transparent !== isDimmed) {
        mat.transparent = isDimmed;
        mat.needsUpdate = true;
      }
      mat.depthWrite = !isDimmed;
      eMat.opacity = isDimmed ? 0.22 : 0.72;
    }
  }

  _buildCasusScene(preset) {
    const realCube = createSolidBlock(WORLD_SIZE, WORLD_SIZE, WORLD_SIZE, COLORS.primary, COLORS.primaryEdge, 1.0);
    realCube.position.set(0, HALF, 0);
    this.rootGroup.add(realCube);

    const alertFrame = createWireFrameBox(WORLD_SIZE + 0.03, WORLD_SIZE + 0.03, WORLD_SIZE + 0.03, COLORS.conflict, 0.9);
    alertFrame.position.set(0, HALF, 0);
    alertFrame.visible = false;
    this.rootGroup.add(alertFrame);

    const negSquare = createImpossibleSquarePlane(1.55);
    negSquare.position.set(0, HALF, 0);
    negSquare.rotation.set(0.18, Math.PI / 4, 0);
    negSquare.visible = false;
    this.rootGroup.add(negSquare);

    const lblTop = this._registerLabel('casus-top', '', 'primary', () => new THREE.Vector3(0, WORLD_SIZE + 0.44, 0));
    const lblCore = this._registerLabel('casus-core', '', 'conflict', () => new THREE.Vector3(0, HALF, 0));
    const lblBottom = this._registerLabel(
      'casus-bottom',
      '',
      'dim-outer',
      () => new THREE.Vector3(0, 0.08, HALF + 0.52)
    );

    this.casusRig = {
      preset,
      realCube,
      alertFrame,
      negSquare,
      lblTop,
      lblCore,
      lblBottom,
    };
  }

  _applyCasusStage(progress) {
    if (!this.casusRig) return;
    const r = this.casusRig;
    const { preset } = r;
    const st = computeCasusStage(progress);
    const b = st.breakRatio;

    // 1. Real cube transitions smoothly between solid cobalt and clear translucent shell
    const cubeOp = THREE.MathUtils.lerp(1.0, 0.08, b);
    const mat = r.realCube.userData.mesh.material;
    const eMat = r.realCube.userData.edges.material;
    const nextTrans = cubeOp < 0.99;
    mat.opacity = cubeOp;
    if (mat.transparent !== nextTrans) {
      mat.transparent = nextTrans;
      mat.needsUpdate = true;
    }
    mat.depthWrite = !nextTrans;
    r.realCube.userData.mesh.castShadow = cubeOp > 0.5;
    eMat.opacity = THREE.MathUtils.lerp(0.75, 0.22, b);

    // 2. Red alert wireframe and single impossible negative-area square
    r.alertFrame.visible = b > 0.05;
    r.alertFrame.material.opacity = b * 0.92;

    r.negSquare.visible = b > 0.1;
    r.negSquare.scale.setScalar(Math.max(0.05, b));
    r.negSquare.userData.planeMat.opacity = b * 0.22;
    r.negSquare.userData.borderMat.opacity = b * 0.95;
    r.negSquare.userData.hatchMat.opacity = b * 0.6;

    // 3. Stage labels
    r.lblCore.style.opacity = b > 0.4 ? '1' : '0';
    r.lblCore.textContent = `넓이 −121인 정사각형?`;

    r.lblTop.className = 'scene-label';
    if (st.phase === 'real-cube') {
      r.lblTop.classList.add('scene-label--primary');
      r.lblTop.textContent = `실수 정육면체 x³ = ${preset.xCubed} (한 변 x = ${preset.x})`;
      r.lblBottom.textContent = `실수 해 한 변 x = ${preset.x} (부피 ${preset.xCubed})`;
    } else if (st.phase === 'geometry-blocked') {
      r.lblTop.classList.add('scene-label--conflict');
      r.lblTop.textContent = `도형 분할 중단 · √−121 출현`;
      r.lblBottom.textContent = `실수 해 x = ${preset.x}는 존재하지만 분할 불가`;
    } else if (st.phase === 'resolving') {
      r.lblTop.classList.add('scene-label--resolved');
      r.lblTop.textContent = `★² = −1 규칙으로 상쇄 중...`;
      r.lblBottom.textContent = `x = (2 + ★) + (2 − ★) = 4`;
    } else {
      r.lblTop.classList.add('scene-label--resolved');
      r.lblTop.textContent = `★ 상쇄 완료 · 실수 해 x = ${preset.x} 복원`;
      r.lblBottom.textContent = `x = (2 + ★) + (2 − ★) = ${preset.x}`;
    }
  }

  _updateLabels() {
    this.labelLayer.style.display = this.state.showLabels ? 'block' : 'none';
    if (!this.state.showLabels) return;

    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const vec = new THREE.Vector3();

    for (const spec of this.labelSpecs) {
      const el = this.labelEls.get(spec.id);
      if (!el) continue;

      if (spec.role && this.state.visibility[spec.role] === false) {
        el.style.visibility = 'hidden';
        continue;
      }

      const wp = spec.getWorldPos();
      vec.copy(wp).project(this.camera);
      if (vec.z > 1) {
        el.style.visibility = 'hidden';
        continue;
      }
      const x = (vec.x * 0.5 + 0.5) * w;
      const y = (-vec.y * 0.5 + 0.5) * h;
      el.style.visibility = 'visible';
      el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    }
  }

  _startLoop() {
    const tick = () => {
      this._rafId = requestAnimationFrame(tick);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;

      if (this.casusRig) {
        const diff = this.state.targetStageProgress - this.currentStageProgress;
        if (Math.abs(diff) > 0.002) {
          if (this.prefersReducedMotion) {
            this.currentStageProgress = this.state.targetStageProgress;
          } else {
            const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.45);
            this.currentStageProgress += step;
          }
          this._applyCasusStage(this.currentStageProgress);
        }

        if (this.casusRig.negSquare.visible && !this.prefersReducedMotion) {
          this.casusRig.negSquare.rotation.y = Math.PI / 4 + Math.sin(this.elapsed * 1.1) * 0.16;
        }
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this._updateLabels();
    };
    tick();
  }

  dispose() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this.controls.dispose();
    disposeGroup(this.rootGroup);
    this.renderer.dispose();
  }
}
