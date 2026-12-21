import type { FlowStage } from './types';

export interface FlowNode { stage: FlowStage; x: number; y: number; h: number; advanced: string | null; closed: string | null; openH: number; fallX: number }

const ribbon = (x0: number, a0: number, b0: number, x1: number, a1: number, b1: number) => {
  const m = (x0 + x1) / 2;
  return `M${x0},${a0} C${m},${a0} ${m},${a1} ${x1},${a1} L${x1},${b1} C${m},${b1} ${m},${b0} ${x0},${b0} Z`;
};

// Each stage bar is as tall as the applications that reached it. It splits, top to
// bottom, into: moved on, still here, closed. Heights share one scale throughout.
export function layoutFlow(stages: FlowStage[], width: number, height: number, nodeW = 10): FlowNode[] {
  const max = Math.max(1, stages[0]?.reached ?? 1);
  const scale = (height * 0.72) / max;
  const step = (width - nodeW) / Math.max(1, stages.length - 0.35);
  return stages.map((stage, i) => {
    const x = i * step;
    const h = stage.reached * scale;
    const adv = stage.advanced * scale;
    const openH = stage.open * scale;
    const closedTop = adv + openH;
    const fall = Math.min(step * 0.42, 70);
    return {
      stage, x, y: 0, h, openH, fallX: x + nodeW + fall,
      advanced: stage.advanced && i < stages.length - 1 ? ribbon(x + nodeW, 0, adv, x + step, 0, adv) : null,
      closed: stage.closed ? ribbon(x + nodeW, closedTop, h, x + nodeW + fall, height - stage.closed * scale * 0.5, height) : null,
    };
  });
}
