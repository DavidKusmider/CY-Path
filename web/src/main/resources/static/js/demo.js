// Game played on the main menu: 16 legal turns, and the board turns to each player like in a real game
const fence = (o, x, y) => ({ o, x, y });
const cell = (x, y) => ({ x, y });

// [yellow, blue], one line for each round
const ROUNDS = [
  [cell(4, 7), cell(4, 1)],
  [cell(4, 6), fence('h', 4, 6)],
  [cell(3, 6), cell(4, 2)],
  [fence('v', 7, 2), fence('h', 3, 4)],
  [cell(3, 5), fence('v', 5, 4)],
  [fence('v', 2, 6), cell(5, 2)],
  [cell(3, 4), fence('h', 3, 3)],
  [fence('h', 5, 4), cell(5, 3)],
];

export function* demoStates() {
  const pawns = [
    { color: 'yellow', goal: 'top', x: 4, y: 8, trail: [cell(4, 8)] },
    { color: 'blue', goal: 'bottom', x: 4, y: 0, trail: [cell(4, 0)] },
  ];
  const fences = [];
  let version = 1;
  const state = current => ({
    id: 'demo', round: 1, version: version++, cols: 9, rows: 9, current, winner: -1, you: [], moves: [], spots: [],
    pawns: structuredClone(pawns), fences: [...fences],
  });
  yield state(0);
  for (const round of ROUNDS) {
    for (const [index, action] of round.entries()) {
      if (action.o) {
        fences.push(action);
      } else {
        Object.assign(pawns[index], action);
        pawns[index].trail.push(action);
      }
      yield state(1 - index);
    }
  }
}
