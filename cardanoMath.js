/**
 * 카르다노 3차방정식 3D 도형 해법 데이터 및 단계 계산
 * 수업용 2개 예시:
 *  1. x^3 + 9x = 26  (z = 3, y = 1, x = 2 — 정수 정육면체 분할)
 *  2. x^3 = 15x + 4  (실수 해 x = 4 존재, 중간 식 t^2 = -121 -> ★^2 = -1로 돌파)
 */

export const PRESETS = [
  {
    id: 'cardano-integer',
    regime: 'positive-p',
    kicker: '예시 1 · 도형 해법',
    eq: 'x³ + 9x = 26',
    p: 9,
    q: 26,
    z: 3,
    y: 1,
    x: 2,
    Z3: 27,
    Y3: 1,
    xCubed: 8,
    prismVol: 6,
    totalPrismVol: 18,
    outerSide: 3,
    summary:
      '큰 정육면체(z³ = 27)에서 구석 정육면체(y³ = 1)를 덜어내면, x³(8)과 직육면체 3개(18)의 합이 26이 되어 x = 2를 구할 수 있습니다.',
  },
  {
    id: 'bombelli',
    regime: 'casus-irreducibilis',
    kicker: '예시 2 · 기하학의 벽',
    eq: 'x³ = 15x + 4',
    p: -15,
    q: 4,
    c: 15,
    x: 4,
    xCubed: 64,
    qHalf: 2,
    cThirdCube: 125,
    tSquared: -121,
    alpha: 2,
    beta: 1,
    outerSide: 4,
  },
];

export const CASUS_STAGES = [
  {
    index: 0,
    progress: 0,
    kicker: '1단계',
    label: '실수 해 확인',
    statusPill: '실수 해 x = 4 존재',
    pillTone: 'primary',
    badge: '1단계 · 실수 해 확인',
    title: '실수 정육면체 x = 4 (부피 64)',
    caption:
      'x = 4를 대입하면 4³ = 64 = 15×4 + 4로 성립합니다. 한 변의 길이가 4인 실수 정육면체가 분명히 존재합니다.',
    resultMain: '실수 해 x = 4 (부피 64)가 분명히 존재합니다.',
    resultSub: '검산: 4³ = 64 = 15 × 4 + 4 ✓',
    resultResolved: false,
  },
  {
    index: 1,
    progress: 0.5,
    kicker: '2단계',
    label: '도형 중단',
    statusPill: '도형 분할 중단',
    pillTone: 'conflict',
    badge: '2단계 · 기하학의 벽',
    title: '넓이 −121인 정사각형 출현 → 분할 불가',
    caption:
      '카르다노의 같은 방법을 적용하면 중간에 제곱해서 −121이 되는 수(넓이 −121인 정사각형)가 필요해져 현실 도형 풀이가 멈춥니다.',
    resultMain: '실수 도형 분할이 여기서 멈춥니다.',
    resultSub: '해 x = 4는 존재하지만, 공식 중간에 √−121이 나타납니다.',
    resultResolved: false,
  },
  {
    index: 2,
    progress: 1.0,
    kicker: '3단계',
    label: '새로운 수로 돌파',
    statusPill: '실수 해 x = 4 복원',
    pillTone: 'resolved',
    badge: '3단계 · 봄벨리의 돌파',
    title: '★² = −1 규칙으로 상쇄 → x = 4 복원',
    caption:
      '봄벨리는 도형으로 못 그리더라도 제곱해서 −1이 되는 수 ★(★² = −1)를 두고 끝까지 계산했고, ★ 부분이 상쇄되며 진짜 실수 해 x = 4가 나왔습니다.',
    resultMain: 'x = (2 + ★) + (2 − ★) = 4',
    resultSub: '제곱해서 음수가 되는 수를 거쳐 원래의 실수 해 x = 4에 도달했습니다!',
    resultResolved: true,
  },
];

export function getPresetById(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}

/**
 * 3단계 진행도(progress in [0, 1])에 따른 3D 전환 비율 계산:
 *  - 0.0 -> 0.5: 실수 정육면체(breakRatio=0) -> 투명 프레임 + 넓이 -121 정사각형(breakRatio=1)
 *  - 0.5 -> 1.0: 도형 중단 상태(breakRatio=1) -> ★ 상쇄 완료 후 실수 정육면체 복원(breakRatio=0)
 */
export function computeCasusStage(progress) {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0.5) {
    const breakRatio = p / 0.5;
    return {
      phase: breakRatio < 0.2 ? 'real-cube' : 'geometry-blocked',
      breakRatio,
      resolveRatio: 0,
    };
  }
  const resolveRatio = (p - 0.5) / 0.5;
  return {
    phase: resolveRatio >= 0.85 ? 'resolved' : 'resolving',
    breakRatio: 1 - resolveRatio,
    resolveRatio,
  };
}
