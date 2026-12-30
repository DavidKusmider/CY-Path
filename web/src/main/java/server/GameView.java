package server;

import java.util.List;

/**
 * What a browser receives about a game. It only contains what this player may do
 *
 * @param version Number that grows at each change, so that an old message is never drawn over a new one
 * @param round Number of games played with the same link
 * @param current Index of the pawn that must play
 * @param winner Index of the winner, or -1
 * @param you Indexes of the pawns that this browser plays. Empty for a spectator
 * @param waiting True while the second player of an online game hasn't come
 * @param away True if the other player of an online game is disconnected
 * @param moves Cells where the current pawn can go, if it's the turn of this browser
 * @param spots Fences that can be placed, if it's the turn of this browser
 */
public record GameView(String id, Mode mode, String level, long version, int round, int cols, int rows, int current, int winner,
        List<Integer> you, boolean waiting, boolean away, List<PawnView> pawns, List<FenceView> fences,
        List<Cell> moves, List<FenceView> spots) {

    /** Cell of the board. The cell (0, 0) is the top left one */
    public record Cell(int x, int y) {}

    /** Fence: "h" or "v", and the cell whose top left corner is the start of the fence */
    public record FenceView(String o, int x, int y) {}

    /** Pawn, with the cells it went through and the number of steps to its goal */
    public record PawnView(String color, String goal, int x, int y, int fences, int maxFences, int steps, List<Cell> trail) {}
}
