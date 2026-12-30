// Games played on the main menu, one for each mode. Every turn is legal: a test plays them on the server
import { homeSide } from './board-base.js';

const fence = (o, x, y) => ({ o, x, y });
const cell = (x, y) => ({ x, y });

const START = [
  { color: 'yellow', goal: 'top', ...cell(4, 8) }, { color: 'blue', goal: 'bottom', ...cell(4, 0) },
  { color: 'red', goal: 'right', ...cell(0, 4) }, { color: 'green', goal: 'left', ...cell(8, 4) },
];

// One line for each round, in the order of the players
const TWO = [
  [cell(4, 7), cell(4, 1)],
  [cell(4, 6), fence('h', 4, 6)],
  [cell(3, 6), cell(4, 2)],
  [fence('v', 7, 2), fence('h', 3, 4)],
  [cell(3, 5), fence('v', 5, 4)],
  [fence('v', 2, 6), cell(5, 2)],
  [cell(3, 4), fence('h', 3, 3)],
  [fence('h', 5, 4), cell(5, 3)],
];
const FOUR = [
  [cell(4, 7), cell(4, 1), cell(1, 4), cell(7, 4)],
  [cell(4, 6), fence('h', 4, 6), cell(2, 4), cell(6, 4)],
  [cell(3, 6), cell(4, 2), fence('v', 5, 4), cell(5, 4)],
  [cell(3, 5), cell(4, 3), cell(3, 4), fence('v', 4, 3)],
  [fence('v', 6, 1), cell(4, 4), cell(3, 3), cell(5, 3)],
  [cell(3, 4), cell(4, 5), fence('h', 5, 3), fence('h', 2, 5)],
];

export const scenes = {
  two: { mode: 'two', players: 2, rounds: TWO },
  four: { mode: 'four', players: 4, rounds: FOUR },
  cpu: { mode: 'cpu', players: 2, rounds: TWO },
  // Each friend sees the board from their side
  net: { mode: 'net', players: 2, rounds: TWO, turns: true },
};

export function demoStates({ mode, players, rounds, turns }) {
  const pawns = START.slice(0, players).map(({ x, y, ...pawn }, i) => ({ ...pawn, name: mode === 'cpu' && i ? null : 'demo', x, y, trail: [cell(x, y)] }));
  const fences = [];
  const states = [];
  const add = current => states.push({
    id: `demo ${mode}`, mode, round: 1, version: states.length + 1, cols: 9, rows: 9, current, winner: -1, you: [], moves: [], spots: [],
    pawns: structuredClone(pawns), fences: [...fences], side: turns ? homeSide(pawns[current]) : 'bottom',
  });
  add(0);
  for (const round of rounds) {
    for (const [index, action] of round.entries()) {
      if (action.o) {
        fences.push(action);
      } else {
        Object.assign(pawns[index], action);
        pawns[index].trail.push(action);
      }
      add((index + 1) % players);
    }
  }
  return states;
}
