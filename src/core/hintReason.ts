import { evaluateBoard } from './evaluator';
import type { HintResult } from './session';
import { coordKey, wallKeyBetween } from './shapes';
import type { Clue, Coord, Pane, PaneInvalidReason, PuzzleDef } from './types';

function canonicalCellsKey(cells: Coord[]): string {
  return cells
    .map(coordKey)
    .sort()
    .join(';');
}

function describeInvalidReason(reason: PaneInvalidReason, lang: 'vi' | 'en'): string {
  switch (reason) {
    case 'disconnected':
      return lang === 'vi'
        ? 'Mảnh gương bị tách rời thành các ô không liền mạch.'
        : 'The removed pane was split into disconnected cells.';
    case 'wall_straddle':
      return lang === 'vi'
        ? 'Mảnh gương đã cắt ngang qua vách ngăn cố định trên bàn.'
        : 'The removed pane crossed a fixed divider wall.';
    case 'not_rectangle':
      return lang === 'vi'
        ? 'Thẻ luật hiện tại yêu cầu mảnh gương phải là hình chữ nhật.'
        : 'This rule requires every pane to be an axis-aligned rectangle.';
    case 'wrong_clue_count':
      return lang === 'vi'
        ? 'Mảnh gương chứa số lượng manh mối không hợp lệ.'
        : 'The removed pane contained an invalid number of clues.';
    case 'wrong_size':
      return lang === 'vi'
        ? 'Diện tích mảnh gương chưa khớp với số manh mối hoặc kích thước yêu cầu.'
        : 'The pane size did not match the clue number or required area.';
    case 'shape_mismatch':
      return lang === 'vi'
        ? 'Hình dạng mảnh gương không khớp với khuôn mẫu của thẻ luật.'
        : 'The pane shape did not match the rule card templates.';
    case 'one_shape_conflict':
      return lang === 'vi'
        ? 'Mảnh gương này xung đột với khuôn mẫu đồng nhất đang dùng trên bàn.'
        : 'This pane conflicted with the shared single-shape template on the board.';
    case 'missing_star':
      return lang === 'vi'
        ? 'Mảnh gương thiếu biểu tượng Ngôi Sao bắt buộc.'
        : 'This pane was missing a required Star clue.';
    case 'too_many_stars':
      return lang === 'vi'
        ? 'Mảnh gương chứa nhiều hơn một Ngôi Sao hoặc bị lẫn ký hiệu khác.'
        : 'This pane had too many Star clues or mixed symbols.';
    case 'missing_sun_moon':
      return lang === 'vi'
        ? 'Mảnh gương cần có đủ cả Mặt Trời và Mặt Trăng.'
        : 'This pane needed both a Sun and a Moon clue.';
    case 'too_many_sun_moon':
      return lang === 'vi'
        ? 'Mảnh gương chứa quá 1 Mặt Trời hoặc quá 1 Mặt Trăng.'
        : 'This pane contained too many Sun or Moon clues.';
    case 'quota_exceeded':
      return lang === 'vi'
        ? 'Số lượng mảnh của khuôn gương này đã vượt quá định mức cho phép.'
        : 'This pane exceeded the allowed quota for its shape template.';
  }
}

function collectAnchorContext(
  puzzle: PuzzleDef,
  cells: Coord[],
  lang: 'vi' | 'en'
): { anchorText: string; clueText: string } {
  const wallSet = new Set(puzzle.walls);
  let touchesCorner = false;
  let touchesBorder = false;
  let touchesWall = false;

  for (const cell of cells) {
    const onRowEdge = cell.r === 0 || cell.r === puzzle.rows - 1;
    const onColEdge = cell.c === 0 || cell.c === puzzle.cols - 1;
    if (onRowEdge && onColEdge) touchesCorner = true;
    if (onRowEdge || onColEdge) touchesBorder = true;

    const neighbors: Coord[] = [
      { r: cell.r - 1, c: cell.c },
      { r: cell.r + 1, c: cell.c },
      { r: cell.r, c: cell.c - 1 },
      { r: cell.r, c: cell.c + 1 }
    ];
    for (const nb of neighbors) {
      if (nb.r >= 0 && nb.r < puzzle.rows && nb.c >= 0 && nb.c < puzzle.cols) {
        if (wallSet.has(wallKeyBetween(cell, nb))) {
          touchesWall = true;
        }
      }
    }
  }

  let anchorText = '';
  if (touchesCorner && touchesWall) {
    anchorText =
      lang === 'vi'
        ? 'bị kẹp giữa góc bàn và vách ngăn cố định'
        : 'anchored by a board corner and fixed divider wall';
  } else if (touchesCorner) {
    anchorText = lang === 'vi' ? 'tựa sát góc bàn' : 'anchored at a board corner';
  } else if (touchesWall) {
    anchorText = lang === 'vi' ? 'ép sát vách ngăn cố định' : 'bounded by a fixed divider wall';
  } else if (touchesBorder) {
    anchorText = lang === 'vi' ? 'tựa sát cạnh biên bàn' : 'aligned against the board edge';
  } else {
    anchorText = lang === 'vi' ? 'khớp khoảng trống trung tâm bàn' : 'fitting the inner board gap';
  }

  const cellKeySet = new Set(cells.map(coordKey));
  const cluesInside: Clue[] = puzzle.clues.filter((cl) => cellKeySet.has(coordKey(cl)));
  const numClue = cluesInside.find((cl): cl is Extract<Clue, { kind: 'number' }> => cl.kind === 'number');
  const hasStar = cluesInside.some((cl) => cl.kind === 'star');
  const hasSun = cluesInside.some((cl) => cl.kind === 'sun');
  const hasMoon = cluesInside.some((cl) => cl.kind === 'moon');

  let clueText = '';
  if (numClue) {
    clueText =
      lang === 'vi'
        ? `ôm trọn manh mối số ${numClue.value}`
        : `enclosing number clue ${numClue.value}`;
  } else if (hasStar) {
    clueText =
      lang === 'vi'
        ? `bọc gọn 1 Ngôi Sao (${cells.length} ô)`
        : `enclosing 1 Star (${cells.length} cells)`;
  } else if (hasSun && hasMoon) {
    clueText =
      lang === 'vi'
        ? `ghép đôi 1 Mặt Trời & 1 Mặt Trăng (${cells.length} ô)`
        : `pairing 1 Sun & 1 Moon (${cells.length} cells)`;
  } else {
    clueText =
      lang === 'vi'
        ? `với kích thước ${cells.length} ô`
        : `spanning ${cells.length} cells`;
  }

  return { anchorText, clueText };
}

function describeRulePhrase(puzzle: PuzzleDef, lang: 'vi' | 'en'): string {
  switch (puzzle.rule.type) {
    case 'number_rect':
      return lang === 'vi' ? 'theo luật Gương Vuông Số' : 'by Numbered Rectangles';
    case 'shape_fixed':
      return lang === 'vi' ? 'theo Khuôn Gương Cố Định' : 'by Fixed Mold';
    case 'one_shape':
      return lang === 'vi' ? 'theo luật Đồng Khuôn Bí Ẩn' : 'by Mystery Single Mold';
    case 'shape_palette':
      return lang === 'vi' ? 'theo Khay Gương Đa Hình' : 'by Multi-Shape Tray';
    case 'shape_quota':
      return lang === 'vi' ? 'theo Định Mức Mảnh Gương' : 'by Shape Quota';
    case 'freeform_mix':
      return lang === 'vi' ? 'theo luật Gương Đa Giác Tự Do' : 'by Freeform Mosaic';
    case 'star':
      return lang === 'vi' ? 'theo luật Gương Sao Độc Đạo' : 'by Lone Star Mirror';
    case 'sun_moon':
      return lang === 'vi' ? 'theo luật Gương Nhật Nguyệt' : 'by Sun & Moon Mirror';
  }
}

export function describeHintReason(
  puzzle: PuzzleDef,
  panesBefore: Pane[],
  hintResult: HintResult,
  lang: 'vi' | 'en'
): string {
  if (hintResult.kind === 'already_solved') {
    return lang === 'vi' ? 'Bảng gương đã được giải xong.' : 'This board is already solved.';
  }

  if (hintResult.kind === 'removed_invalid') {
    const targetKey = canonicalCellsKey(hintResult.paneCells);
    const evalBefore = evaluateBoard(puzzle, panesBefore);
    const matchedPane = panesBefore.find((p) => canonicalCellsKey(p.cells) === targetKey);
    const status = matchedPane ? evalBefore.paneStatuses[matchedPane.id] : undefined;

    if (status && !status.valid && status.reason) {
      const detail = describeInvalidReason(status.reason, lang);
      return lang === 'vi' ? `Đã gỡ mảnh sai: ${detail}` : `Removed invalid pane: ${detail}`;
    }

    if (hintResult.wasLocked) {
      return lang === 'vi'
        ? 'Đã gỡ mảnh đang khóa vì không khớp lời giải và đang chặn phần lưới còn lại.'
        : 'Removed locked pane because it did not match the solution and blocked remaining cells.';
    }

    return lang === 'vi'
      ? 'Đã gỡ mảnh hợp lệ cục bộ nhưng đang chặn đường lát kín phần lưới còn lại.'
      : 'Removed pane that was locally valid but blocked tiling the remaining cells.';
  }

  const { anchorText, clueText } = collectAnchorContext(puzzle, hintResult.pane.cells, lang);
  const rulePhrase = describeRulePhrase(puzzle, lang);
  return lang === 'vi'
    ? `Gợi ý đặt mảnh ${clueText}, ${anchorText} (${rulePhrase}).`
    : `Revealed pane ${clueText}, ${anchorText} (${rulePhrase}).`;
}
