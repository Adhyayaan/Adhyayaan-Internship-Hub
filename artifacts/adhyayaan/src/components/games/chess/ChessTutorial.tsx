import { GameTutorial, type TutorialStep } from '../GameTutorial';
import { MiniBoard } from './MiniBoard';

const STEPS: TutorialStep[] = [
  {
    title: 'The goal',
    visual: <MiniBoard fen="R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1" check="g8" />,
    body: <><p>Two players take turns; White moves first. You win by <b>checkmate</b>: attacking the other king so it has no way to escape.</p><p>Here the black king on g8 is attacked by the rook and its own pawns block every escape. That is checkmate.</p></>,
  },
  { title: 'The pawn', visual: <MiniBoard fen="k7/8/8/8/8/3p1p2/4P3/K7 w - - 0 1" focus="e2" />, body: <p>Pawns move <b>straight forward one square</b> (two on their very first move) but <b>capture one square diagonally</b>. Dots show moves; rings show captures. A pawn that reaches the far side becomes a queen (or another piece).</p> },
  { title: 'The knight', visual: <MiniBoard fen="7k/8/8/8/3N4/8/8/K7 w - - 0 1" focus="d4" />, body: <p>The knight moves in an <b>L</b>: two squares one way, then one square to the side. It is the only piece that can <b>jump over</b> other pieces. Worth 3 points.</p> },
  { title: 'The bishop', visual: <MiniBoard fen="7k/8/8/8/3B4/8/8/K7 w - - 0 1" focus="d4" />, body: <p>The bishop moves any distance <b>diagonally</b>, so it always stays on squares of one colour. Worth 3 points.</p> },
  { title: 'The rook', visual: <MiniBoard fen="7k/8/8/8/3R4/8/8/K7 w - - 0 1" focus="d4" />, body: <p>The rook moves any distance in a <b>straight line</b>: up, down, left or right. Worth 5 points.</p> },
  { title: 'The queen', visual: <MiniBoard fen="7k/8/8/8/3Q4/8/8/K7 w - - 0 1" focus="d4" />, body: <p>The queen moves like a rook <b>and</b> a bishop together: any distance, straight or diagonal. She is your strongest piece, worth 9 points, so keep her safe.</p> },
  { title: 'The king', visual: <MiniBoard fen="7k/8/8/8/3K4/8/8/8 w - - 0 1" focus="d4" />, body: <p>The king moves <b>one square</b> in any direction. It can never move onto a square that is attacked. If your king is attacked (<b>check</b>), you must deal with it at once: move the king, block, or capture the attacker.</p> },
  { title: 'Castling', visual: <MiniBoard fen="r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1" focus="e1" />, body: <p>Once per game, your king can move <b>two squares toward a rook</b> and the rook jumps to the other side. This hides the king and wakes up the rook. Allowed only if neither piece has moved, the squares between are empty, and the king is not in or passing through check.</p> },
  { title: 'Draws', body: <ul className="list-disc space-y-1 pl-5"><li><b>Stalemate:</b> the player to move has no legal move but is not in check.</li><li>Neither side has enough pieces left to checkmate.</li><li>The same position happens three times.</li><li>50 moves each with no capture and no pawn move.</li><li>Both players agree to a draw.</li></ul> },
  {
    title: 'How to play here',
    body: <ul className="list-disc space-y-1 pl-5"><li>Tap a piece, then tap a dot. You can also drag pieces.</li><li>Press <b>Hint</b> when you are stuck: the board marks a good move and says why.</li><li>With <b>Beginner tips</b> on, the coach warns you when a piece is in danger.</li><li>Start against the computer on <b>Easy</b>, with no clock.</li></ul>,
  },
  {
    title: 'Five habits of good players',
    body: <ol className="list-decimal space-y-1 pl-5"><li>Start by moving a centre pawn (e or d).</li><li>Bring out knights and bishops before the queen.</li><li>Castle early to keep your king safe.</li><li>Before every move, ask: what is my opponent threatening?</li><li>Count before you trade: pawn 1, knight and bishop 3, rook 5, queen 9.</li></ol>,
  },
];

export function ChessTutorial({ open, onOpenChange, onFinish }: { open: boolean; onOpenChange: (o: boolean) => void; onFinish: () => void }) {
  return <GameTutorial title="Learn chess" steps={STEPS} open={open} onOpenChange={onOpenChange} onFinish={onFinish} />;
}
