import { CASUS_STAGES, getPresetById } from './cardanoMath.js';
import { CardanoScene } from './scene3d.js';

const ui = {
  presetBtns: Array.from(document.querySelectorAll('.preset-btn')),
  hudEqPrimary: document.getElementById('hud-eq-primary'),
  hudStatusPill: document.getElementById('hud-status-pill'),

  panelDissect: document.getElementById('panel-dissect'),
  dissectSummary: document.getElementById('dissect-summary'),
  sliderExplode: document.getElementById('slider-explode'),
  explodeReadout: document.getElementById('explode-readout'),
  pieceChips: Array.from(document.querySelectorAll('.piece-chip')),

  panelCasus: document.getElementById('panel-casus'),
  stageTabs: Array.from(document.querySelectorAll('.stage-tab')),
  stageCard: document.getElementById('stage-card'),
  casusBadge: document.getElementById('casus-badge'),
  casusTitle: document.getElementById('casus-title'),
  casusCaption: document.getElementById('casus-caption'),

  formulaTitle: document.getElementById('formula-title'),
  formulaStack: document.getElementById('formula-stack'),
  resultStrip: document.getElementById('result-strip'),

  btnCamReset: document.getElementById('btn-cam-reset'),
  btnToggleLabels: document.getElementById('btn-toggle-labels'),

  canvas: document.getElementById('scene-canvas'),
  labelLayer: document.getElementById('label-layer'),
  webglFallback: document.getElementById('webgl-fallback'),
};

const appState = {
  activePresetId: 'cardano-integer',
  explode: 0.18,
  casusStageIdx: 0, // 0: 실수 해 확인, 1: 도형 중단, 2: 새로운 수로 돌파
  showLabels: true,
  visibility: { primary: true, prisms: true, secondary: true },
  highlightRole: null,
};

let scene3d = null;
try {
  scene3d = new CardanoScene(ui.canvas, ui.labelLayer);
} catch (err) {
  console.error('WebGL initialization error:', err);
  ui.webglFallback.hidden = false;
}

function makeFormulaRow(label, expr, extraClass = '') {
  return `
    <div class="f-row ${extraClass}">
      <span class="f-label">${label}</span>
      <span class="f-expr">${expr}</span>
    </div>
  `;
}

function renderUI() {
  const preset = getPresetById(appState.activePresetId);
  const isCasus = preset.regime === 'casus-irreducibilis';

  for (const btn of ui.presetBtns) {
    const isMatch = btn.dataset.preset === preset.id;
    btn.classList.toggle('is-active', isMatch);
    btn.setAttribute('aria-selected', String(isMatch));
  }

  ui.hudEqPrimary.textContent = preset.eq;
  ui.hudStatusPill.classList.remove('is-conflict', 'is-resolved');

  ui.panelDissect.hidden = isCasus;
  ui.panelCasus.hidden = !isCasus;

  if (!isCasus) {
    ui.hudStatusPill.textContent = '실수 도형 성립';
    ui.dissectSummary.textContent = preset.summary;
    ui.explodeReadout.textContent = `${Math.round(appState.explode * 100)}%`;

    for (const chip of ui.pieceChips) {
      const role = chip.dataset.role;
      const isOn = appState.visibility[role] !== false;
      chip.classList.toggle('is-on', isOn);
      chip.setAttribute('aria-pressed', String(isOn));
    }

    ui.formulaTitle.textContent = '부피 분해 식과 해';
    ui.formulaStack.innerHTML = [
      makeFormulaRow('부피 분할', 'z³ − y³ = x³ + 3yz·x = 26'),
      makeFormulaRow('각 변의 길이', 'z = 3 (부피 27),  y = 1 (부피 1)'),
      makeFormulaRow('직육면체 3개', '3 × (3 × 2 × 1) = 18 = 9x'),
    ].join('');

    ui.resultStrip.classList.remove('is-resolved');
    ui.resultStrip.innerHTML = `
      <div><strong>구한 해: x = z − y = 3 − 1 = 2</strong></div>
      <div class="result-verify">검산: 2³ + 9 × 2 = 8 + 18 = 26 ✓</div>
    `;
  } else {
    const stage = CASUS_STAGES[appState.casusStageIdx] || CASUS_STAGES[0];

    ui.hudStatusPill.textContent = stage.statusPill;
    if (stage.pillTone === 'conflict') ui.hudStatusPill.classList.add('is-conflict');
    else if (stage.pillTone === 'resolved') ui.hudStatusPill.classList.add('is-resolved');

    for (const tab of ui.stageTabs) {
      const idx = Number(tab.dataset.stage);
      const active = idx === stage.index;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    }

    ui.stageCard.classList.remove('is-conflict', 'is-resolved');
    if (stage.index === 1) ui.stageCard.classList.add('is-conflict');
    if (stage.index === 2) ui.stageCard.classList.add('is-resolved');

    ui.casusBadge.textContent = stage.badge;
    ui.casusTitle.textContent = stage.title;
    ui.casusCaption.textContent = stage.caption;

    ui.formulaTitle.textContent = '카르다노 공식 적용 과정';
    const isBlocked = stage.index === 1;
    const rows = [
      makeFormulaRow('부피 조건', 'u³ + w³ = 4,  u³·w³ = 125'),
      makeFormulaRow('중간 계산 t²', '2² − 5³ = −121 < 0', isBlocked ? 'is-alert' : ''),
      makeFormulaRow('공식 대입', 'x = ∛(2 + √−121) + ∛(2 − √−121)', isBlocked ? 'is-alert' : ''),
    ];
    if (stage.index === 2) {
      rows.push(makeFormulaRow('★² = −1 적용', 'x = (2 + ★) + (2 − ★) = 4', 'is-highlight'));
    }
    ui.formulaStack.innerHTML = rows.join('');

    ui.resultStrip.classList.toggle('is-resolved', stage.resultResolved);
    ui.resultStrip.innerHTML = `
      <div><strong>${stage.resultMain}</strong></div>
      <div class="result-verify">${stage.resultSub}</div>
    `;
  }

  if (scene3d) {
    const stage = CASUS_STAGES[appState.casusStageIdx] || CASUS_STAGES[0];
    scene3d.setState({
      preset,
      explode: appState.explode,
      targetStageProgress: isCasus ? stage.progress : 0,
      showLabels: appState.showLabels,
      visibility: { ...appState.visibility },
      highlightRole: appState.highlightRole,
    });
  }
}

// Event Listeners
for (const btn of ui.presetBtns) {
  btn.addEventListener('click', () => {
    appState.activePresetId = btn.dataset.preset;
    appState.casusStageIdx = 0;
    appState.explode = 0.18;
    ui.sliderExplode.value = '18';
    appState.visibility = { primary: true, prisms: true, secondary: true };
    appState.highlightRole = null;
    renderUI();
  });
}

ui.sliderExplode.addEventListener('input', (e) => {
  appState.explode = Number(e.target.value) / 100;
  renderUI();
});

for (const chip of ui.pieceChips) {
  const role = chip.dataset.role;
  chip.addEventListener('click', () => {
    appState.visibility[role] = !appState.visibility[role];
    renderUI();
  });
  chip.addEventListener('mouseenter', () => {
    appState.highlightRole = role;
    renderUI();
  });
  chip.addEventListener('mouseleave', () => {
    appState.highlightRole = null;
    renderUI();
  });
}

for (const tab of ui.stageTabs) {
  tab.addEventListener('click', () => {
    appState.casusStageIdx = Number(tab.dataset.stage);
    renderUI();
  });
}

ui.btnCamReset.addEventListener('click', () => scene3d?.resetCamera());
ui.btnToggleLabels.addEventListener('click', () => {
  appState.showLabels = !appState.showLabels;
  ui.btnToggleLabels.classList.toggle('is-pressed', appState.showLabels);
  ui.btnToggleLabels.setAttribute('aria-pressed', String(appState.showLabels));
  renderUI();
});

renderUI();
