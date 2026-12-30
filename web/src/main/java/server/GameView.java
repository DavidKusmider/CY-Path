package server;

import java.util.List;

/**
 * What a browser receives about a game. It only contains what this player may do
 *
 * @param seconds Time to play a turn, or 0 without a timer
 * @param remaining Milliseconds left to the current player, or null if no timer runs
 * @param version Number that grows at each change, so that an old message is never drawn over a new one
 * @param round Number of games played with the same link
 * @param current Index of the pawn that must play
 * @param winner Index of the winner, or -1
 * @param you Indexes of the pawns that this browser plays. Empty for a spectator
 * @param missing Number of players that an online game still waits for
 * @param away Indexes of the players of an online game who are disconnected
 * @param last The last turns, from the oldest to the newest
 * @param moves Cells where the current pawn can go, if it's the turn of this browser
 * @param spots Fences that can be placed, if it's the turn of this browser
 */
public record GameView(String id, Mode mode, String level, int seconds, Long remaining, long version, int round, int cols, int rows,
        int current, int winner, List<Integer> you, int missing, List<Integer> away, List<LastTurn> last, List<PawnView> pawns,
        List<FenceView> fences, List<Cell> moves, List<FenceView> spots) {

    /** Cell of the board. The cell (0, 0) is the top left one */
    public record Cell(int x, int y) {}

    /** Fence: "h" or "v", and the cell whose top left corner is the start of the fence */
    public record FenceView(String o, int x, int y) {}

    /** Turn that was just played, and the index of its pawn */
    public record LastTurn(int pawn, Turn turn) {}

    /** Pawn, with the cells it went through and the number of steps to its goal. The computer and a free seat have no name */
    public record PawnView(String color, String name, String goal, int x, int y, int fences, int maxFences, int steps, List<Cell> trail) {}

    /**
     * A finished game, turn by turn
     *
     * @param steps The first one is the start of the game
     */
    public record Replay(String id, Mode mode, String level, int round, int cols, int rows, List<Step> steps) {}

    /** Position after a turn, and the turn itself */
    public record Step(Turn turn, int current, int winner, List<PawnView> pawns, List<FenceView> fences) {}
}
