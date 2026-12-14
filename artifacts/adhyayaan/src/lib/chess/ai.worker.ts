/// <reference lib="webworker" />
import { search, levelOptions, type Difficulty } from './engine';

export type AiRequest =
  | { id: number; kind: 'move'; fen: string; level: Difficulty; history: string[] }
  | { id: number; kind: 'draw'; fen: string; aiColor: 'w' | 'b' }
  | { id: number; kind: 'hint'; fen: string; history: string[] };
export type AiReply =
  | { id: number; kind: 'move'; move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } | null }
  | { id: number; kind: 'draw'; accept: boolean }
  | { id: number; kind: 'hint'; fen: string; move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } | null };

self.onmessage = (e: MessageEvent<AiRequest>) => {
  const req = e.data;
  if (req.kind === 'move') {
    const result = search(req.fen, { ...levelOptions(req.level), history: req.history });
    (self as DedicatedWorkerGlobalScope).postMessage({ id: req.id, kind: 'move', move: result.move } satisfies AiReply);
    return;
  }
  if (req.kind === 'hint') {
    // The best move for the player at a beginner-friendly depth.
    const result = search(req.fen, { depth: 3, timeMs: 3000, history: req.history });
    (self as DedicatedWorkerGlobalScope).postMessage({ id: req.id, kind: 'hint', fen: req.fen, move: result.move } satisfies AiReply);
    return;
  }
  // A draw offer: the computer accepts only when it is clearly worse (a pawn or more down).
  const { score } = search(req.fen, { depth: 3, timeMs: 1500 });
  const sideToMove = req.fen.split(' ')[1];
  const forAi = sideToMove === req.aiColor ? score : -score;
  (self as DedicatedWorkerGlobalScope).postMessage({ id: req.id, kind: 'draw', accept: forAi <= -100 } satisfies AiReply);
};
