import {
  canonicalShapeKey,
  coordKey,
  hasNoInternalWall,
  isAxisAlignedRectangle,
  isConnectedRespectingWalls
} from './shapes';
import type { BoardEvaluation, Clue, Pane, PaneStatus, PuzzleDef } from './types';

function collectCluesInPane(pane: Pane, clueMap: Map<string, Clue>): Clue[] {
  const found: Clue[] = [];
  for (const cell of pane.cells) {
    const clue = clueMap.get(coordKey(cell));
    if (clue) found.push(clue);
  }
  return found;
}

function checkNumberConstraint(pane: Pane, cluesInPane: Clue[]): PaneStatus | null {
  const numClues = cluesInPane.filter((c): c is Extract<Clue, { kind: 'number' }> => c.kind === 'number');
  if (numClues.length === 0) return null;
  if (numClues.length > 1) {
    return { valid: false, reason: 'wrong_clue_count' };
  }
  if (pane.cells.length !== numClues[0].value) {
    return { valid: false, reason: 'wrong_size' };
  }
  return null;
}

export function evaluateBoard(puzzle: PuzzleDef, panes: Pane[]): BoardEvaluation {
  const wallSet = new Set<string>(puzzle.walls);
  const clueMap = new Map<string, Clue>();
  for (const clue of puzzle.clues) {
    clueMap.set(`${clue.r},${clue.c}`, clue);
  }

  const paneStatuses: Record<string, PaneStatus> = {};
  const rule = puzzle.rule;

  // Track candidate sets for one_shape intersection & shape_palette / shape_quota tracking
  let oneShapeIntersection: Set<string> | null = null;
  const oneShapeMatches = new Map<string, string[]>();
  const paletteUsedIds = new Set<string>();
  const quotaPaneIds = new Map<string, string[]>();
  if (rule.type === 'shape_quota') {
    for (const q of rule.quotas) {
      if (!quotaPaneIds.has(q.template.id)) {
        quotaPaneIds.set(q.template.id, []);
      }
    }
  }

  for (const pane of panes) {
    if (!isConnectedRespectingWalls(pane.cells, wallSet)) {
      paneStatuses[pane.id] = { valid: false, reason: 'disconnected' };
      continue;
    }
    if (!hasNoInternalWall(pane.cells, wallSet)) {
      paneStatuses[pane.id] = { valid: false, reason: 'wall_straddle' };
      continue;
    }

    const cluesInPane = collectCluesInPane(pane, clueMap);

    switch (rule.type) {
      case 'number_rect': {
        if (!isAxisAlignedRectangle(pane.cells, wallSet)) {
          paneStatuses[pane.id] = { valid: false, reason: 'not_rectangle' };
          break;
        }
        const numClues = cluesInPane.filter(
          (c): c is Extract<Clue, { kind: 'number' }> => c.kind === 'number'
        );
        if (numClues.length !== 1) {
          paneStatuses[pane.id] = { valid: false, reason: 'wrong_clue_count' };
          break;
        }
        if (pane.cells.length !== numClues[0].value) {
          paneStatuses[pane.id] = { valid: false, reason: 'wrong_size' };
          break;
        }
        paneStatuses[pane.id] = { valid: true };
        break;
      }

      case 'shape_fixed': {
        const expected = canonicalShapeKey(rule.template.cells, rule.allowFlip);
        const actual = canonicalShapeKey(pane.cells, rule.allowFlip);
        if (actual !== expected) {
          paneStatuses[pane.id] = { valid: false, reason: 'shape_mismatch' };
          break;
        }
        const numErr = checkNumberConstraint(pane, cluesInPane);
        if (numErr) {
          paneStatuses[pane.id] = numErr;
          break;
        }
        paneStatuses[pane.id] = { valid: true };
        break;
      }

      case 'one_shape': {
        const actual = canonicalShapeKey(pane.cells, rule.allowFlip);
        const matchedIds = rule.candidates
          .filter((cand) => canonicalShapeKey(cand.cells, rule.allowFlip) === actual)
          .map((cand) => cand.id);

        if (matchedIds.length === 0) {
          paneStatuses[pane.id] = { valid: false, reason: 'shape_mismatch' };
          break;
        }

        const numErr = checkNumberConstraint(pane, cluesInPane);
        if (numErr) {
          paneStatuses[pane.id] = numErr;
          break;
        }

        oneShapeMatches.set(pane.id, matchedIds);
        if (oneShapeIntersection === null) {
          oneShapeIntersection = new Set(matchedIds);
        } else {
          oneShapeIntersection = new Set(matchedIds.filter((id) => oneShapeIntersection!.has(id)));
        }
        paneStatuses[pane.id] = { valid: true };
        break;
      }

      case 'star': {
        if (rule.rectOnly && !isAxisAlignedRectangle(pane.cells, wallSet)) {
          paneStatuses[pane.id] = { valid: false, reason: 'not_rectangle' };
          break;
        }
        if (rule.pieceSize !== undefined && pane.cells.length !== rule.pieceSize) {
          paneStatuses[pane.id] = { valid: false, reason: 'wrong_size' };
          break;
        }
        const stars = cluesInPane.filter((c) => c.kind === 'star').length;
        if (stars === 0) {
          paneStatuses[pane.id] = { valid: false, reason: 'missing_star' };
          break;
        }
        if (stars > 1) {
          paneStatuses[pane.id] = { valid: false, reason: 'too_many_stars' };
          break;
        }
        const numErr = checkNumberConstraint(pane, cluesInPane);
        if (numErr) {
          paneStatuses[pane.id] = numErr;
          break;
        }
        paneStatuses[pane.id] = { valid: true };
        break;
      }

      case 'sun_moon': {
        if (rule.rectOnly && !isAxisAlignedRectangle(pane.cells, wallSet)) {
          paneStatuses[pane.id] = { valid: false, reason: 'not_rectangle' };
          break;
        }
        if (rule.pieceSize !== undefined && pane.cells.length !== rule.pieceSize) {
          paneStatuses[pane.id] = { valid: false, reason: 'wrong_size' };
          break;
        }
        const suns = cluesInPane.filter((c) => c.kind === 'sun').length;
        const moons = cluesInPane.filter((c) => c.kind === 'moon').length;
        if (suns === 0 || moons === 0) {
          paneStatuses[pane.id] = { valid: false, reason: 'missing_sun_moon' };
          break;
        }
        if (suns > 1 || moons > 1) {
          paneStatuses[pane.id] = { valid: false, reason: 'too_many_sun_moon' };
          break;
        }
        const numErr = checkNumberConstraint(pane, cluesInPane);
        if (numErr) {
          paneStatuses[pane.id] = numErr;
          break;
        }
        paneStatuses[pane.id] = { valid: true };
        break;
      }

      case 'shape_palette': {
        const actual = canonicalShapeKey(pane.cells, rule.allowFlip);
        const matchedIds = rule.candidates
          .filter((cand) => canonicalShapeKey(cand.cells, rule.allowFlip) === actual)
          .map((cand) => cand.id);

        if (matchedIds.length === 0) {
          paneStatuses[pane.id] = { valid: false, reason: 'shape_mismatch' };
          break;
        }

        const numErr = checkNumberConstraint(pane, cluesInPane);
        if (numErr) {
          paneStatuses[pane.id] = numErr;
          break;
        }

        for (const id of matchedIds) paletteUsedIds.add(id);
        paneStatuses[pane.id] = { valid: true };
        break;
      }

      case 'shape_quota': {
        const actual = canonicalShapeKey(pane.cells, rule.allowFlip);
        const matchedQuota = rule.quotas.find(
          (q) => canonicalShapeKey(q.template.cells, rule.allowFlip) === actual
        );
        if (!matchedQuota) {
          paneStatuses[pane.id] = { valid: false, reason: 'shape_mismatch' };
          break;
        }

        const bucket = quotaPaneIds.get(matchedQuota.template.id) ?? [];
        bucket.push(pane.id);
        quotaPaneIds.set(matchedQuota.template.id, bucket);

        const numErr = checkNumberConstraint(pane, cluesInPane);
        if (numErr) {
          paneStatuses[pane.id] = numErr;
          break;
        }

        paneStatuses[pane.id] = { valid: true };
        break;
      }

      case 'freeform_mix': {
        const numClues = cluesInPane.filter(
          (c): c is Extract<Clue, { kind: 'number' }> => c.kind === 'number'
        );
        const stars = cluesInPane.filter((c) => c.kind === 'star').length;
        const suns = cluesInPane.filter((c) => c.kind === 'sun').length;
        const moons = cluesInPane.filter((c) => c.kind === 'moon').length;

        if (stars > 1 || (stars === 1 && (suns > 0 || moons > 0))) {
          paneStatuses[pane.id] = { valid: false, reason: 'too_many_stars' };
          break;
        }
        if (suns > 0 || moons > 0) {
          if (suns === 0 || moons === 0) {
            paneStatuses[pane.id] = { valid: false, reason: 'missing_sun_moon' };
            break;
          }
          if (suns > 1 || moons > 1) {
            paneStatuses[pane.id] = { valid: false, reason: 'too_many_sun_moon' };
            break;
          }
        }
        if (numClues.length > 1) {
          paneStatuses[pane.id] = { valid: false, reason: 'wrong_clue_count' };
          break;
        }
        if (numClues.length === 1 && pane.cells.length !== numClues[0].value) {
          paneStatuses[pane.id] = { valid: false, reason: 'wrong_size' };
          break;
        }
        if (numClues.length === 0 && stars === 0 && suns === 0 && moons === 0) {
          paneStatuses[pane.id] = { valid: false, reason: 'wrong_clue_count' };
          break;
        }
        paneStatuses[pane.id] = { valid: true };
        break;
      }
    }
  }

  let activeCandidateIds: string[] | undefined;
  if (rule.type === 'one_shape') {
    if (oneShapeMatches.size === 0) {
      activeCandidateIds = rule.candidates.map((c) => c.id);
    } else if (oneShapeIntersection && oneShapeIntersection.size > 0) {
      activeCandidateIds = rule.candidates
        .filter((c) => oneShapeIntersection!.has(c.id))
        .map((c) => c.id);
    } else {
      activeCandidateIds = [];
      for (const paneId of oneShapeMatches.keys()) {
        paneStatuses[paneId] = { valid: false, reason: 'one_shape_conflict' };
      }
    }
  } else if (rule.type === 'shape_palette') {
    activeCandidateIds = rule.candidates
      .filter((c) => paletteUsedIds.has(c.id))
      .map((c) => c.id);
  }

  let quotaCounts: Record<string, { placed: number; required: number }> | undefined;
  if (rule.type === 'shape_quota') {
    quotaCounts = {};
    for (const q of rule.quotas) {
      const ids = quotaPaneIds.get(q.template.id) ?? [];
      quotaCounts[q.template.id] = { placed: ids.length, required: q.count };
      if (ids.length > q.count) {
        for (let idx = q.count; idx < ids.length; idx++) {
          const excessId = ids[idx];
          if (paneStatuses[excessId]?.valid) {
            paneStatuses[excessId] = { valid: false, reason: 'quota_exceeded' };
          }
        }
      }
    }
  }

  // Coverage & overlap check
  const seenCells = new Set<string>();
  let hasOverlap = false;
  let allPanesValid = panes.length > 0;

  for (const pane of panes) {
    if (!paneStatuses[pane.id]?.valid) {
      allPanesValid = false;
    }
    for (const cell of pane.cells) {
      if (cell.r < 0 || cell.r >= puzzle.rows || cell.c < 0 || cell.c >= puzzle.cols) {
        allPanesValid = false;
        continue;
      }
      const key = coordKey(cell);
      if (seenCells.has(key)) {
        hasOverlap = true;
      } else {
        seenCells.add(key);
      }
    }
  }

  const totalCells = puzzle.rows * puzzle.cols;
  const coveredCount = seenCells.size;
  const hasExactQuotaMatch =
    rule.type !== 'shape_quota' ||
    (quotaCounts !== undefined &&
      Object.values(quotaCounts).every((entry) => entry.placed === entry.required));
  const isSolved = allPanesValid && !hasOverlap && coveredCount === totalCells && hasExactQuotaMatch;

  return {
    paneStatuses,
    activeCandidateIds,
    quotaCounts,
    coveredCount,
    totalCells,
    isSolved
  };
}
