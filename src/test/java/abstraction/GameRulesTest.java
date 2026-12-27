package abstraction;

import static org.junit.jupiter.api.Assertions.*;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Random;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Rules of the game: moves, fences, turns and victory
 */
class GameRulesTest {

    static GameConsole newGame(int nbPlayers, int rows, int cols) throws Exception {
        Player[] players = new Player[nbPlayers];
        HashMap<Integer, Player> pawns = new HashMap<>();
        for (int i = 0; i < nbPlayers; i++) {
            players[i] = new Player("Player" + i);
            pawns.put(i, players[i]);
        }
        return new GameConsole(players, 20, rows, cols, pawns, 2);
    }

    static Fence horizontal(int x, int y) {
        return new Fence(2, Orientation.HORIZONTAL, new Point(x, y));
    }

    static Fence vertical(int x, int y) {
        return new Fence(2, Orientation.VERTICAL, new Point(x, y));
    }

    private static void put(Board board, int pawn, int x, int y) throws Exception {
        board.getPawn(pawn).setPosition(new Point(x, y));
        board.clearCurrentPossibleMoves();
    }

    private static HashSet<Point> moves(Board board) throws Exception {
        return new HashSet<>(board.getCurrentPossibleMoves());
    }

    @Test
    void firstMovesOfTheBottomPawn() throws Exception {
        Board board = newGame(2, 9, 9).getBoard();
        assertEquals(new HashSet<>(List.of(new Point(4, 7), new Point(3, 8), new Point(5, 8))), moves(board));
    }

    @Test
    void jumpsOverTheOtherPawn() throws Exception {
        Board board = newGame(2, 9, 9).getBoard();
        put(board, 0, 4, 4);
        put(board, 1, 4, 3);
        assertTrue(moves(board).contains(new Point(4, 2)));
        assertFalse(moves(board).contains(new Point(4, 3)));
    }

    @Test
    void jumpsSidewaysWhenAFenceIsBehindTheOtherPawn() throws Exception {
        Board board = newGame(2, 9, 9).getBoard();
        put(board, 0, 4, 4);
        put(board, 1, 4, 3);
        board.addFenceToData(horizontal(4, 3));
        assertFalse(moves(board).contains(new Point(4, 2)));
        assertTrue(moves(board).containsAll(List.of(new Point(3, 3), new Point(5, 3))));
    }

    @Test
    void onlyTheCurrentPawnCanPlay() throws Exception {
        Board board = newGame(2, 9, 9).getBoard();
        assertFalse(board.movePawn(1, new Point(4, 7)));
        assertEquals(new Point(4, 0), board.getPawn(1).getPosition());
        assertFalse(board.placeFence(1, horizontal(0, 4)));
        assertTrue(board.getFences().isEmpty());
    }

    @Test
    void aPlayerWithoutFenceCannotPlaceOne() throws Exception {
        Board board = newGame(2, 9, 9).getBoard();
        board.getPawn(0).setAvailableFences(0);
        assertFalse(board.placeFence(0, horizontal(0, 4)));
        assertEquals(0, board.getPawn(0).getAvailableFences());
    }

    @Test
    void fencesCannotOverlapCrossOrLeaveTheBoard() throws Exception {
        Board board = newGame(2, 9, 9).getBoard();
        assertTrue(board.placeFence(0, horizontal(3, 4)));
        assertFalse(board.isFencePositionValid(horizontal(3, 4)), "same place");
        assertFalse(board.isFencePositionValid(horizontal(4, 4)), "half over the first one");
        assertFalse(board.isFencePositionValid(vertical(4, 3)), "crosses the first one");
        assertTrue(board.isFencePositionValid(horizontal(5, 4)), "just after the first one");
        assertFalse(board.isFencePositionValid(horizontal(8, 4)), "too long");
        assertFalse(board.isFencePositionValid(horizontal(0, 0)), "on the edge");
    }

    @Test
    void aFenceCannotCloseTheLastPath() throws Exception {
        Board board = newGame(2, 9, 9).getBoard();
        for (int x = 0; x < 8; x += 2) {
            board.addFenceToData(horizontal(x, 4));
        }
        // The only way left is the column 8. These two fences make it a corridor, and the last one would close it
        board.addFenceToData(vertical(8, 4));
        board.addFenceToData(vertical(8, 6));
        assertFalse(board.isFencePositionValid(horizontal(7, 8)));
        assertTrue(board.existPathFromPlayerToWin());
    }

    @Test
    void aVerticalFenceIsVertical() {
        assertEquals(new Point(0, 2), new Fence(Orientation.VERTICAL).getEnd());
    }

    @ParameterizedTest
    @CsvSource({ "0,2,0", "1,3,4", "2,8,2", "3,0,2" })
    void eachSideWinsOnABoardThatIsNotSquare(int pawn, int x, int y) throws Exception {
        Board board = newGame(4, 5, 9).getBoard();
        assertTrue(board.isCellOnTheBoard(new Point(8, 0)));
        assertFalse(board.isCellOnTheBoard(new Point(0, 8)));
        board.checkWin();
        assertEquals(-1, board.getWinner());
        put(board, pawn, x, y);
        board.checkWin();
        assertEquals(pawn, board.getWinner());
    }

    @Test
    void aCopyOfAPawnKeepsItsFences() throws Exception {
        Board board = newGame(2, 9, 9).getBoard();
        assertTrue(board.placeFence(0, horizontal(0, 4)));
        Pawn copy = board.getPawnsArray()[0];
        assertEquals(9, copy.getAvailableFences());
        copy.getPosition().setX(0);
        assertEquals(4, board.getPawn(0).getPosition().getX(), "the copy has its own position");
    }

    /** Random games: whatever the players do, the rules hold and somebody wins */
    @ParameterizedTest
    @CsvSource({ "2,9,9", "4,9,9", "2,5,9", "4,9,6" })
    void randomGamesEndWithAWinner(int nbPlayers, int rows, int cols) throws Exception {
        for (int seed = 0; seed < 10; seed++) {
            Random random = new Random(seed);
            GameConsole game = newGame(nbPlayers, rows, cols);
            Board board = game.getBoard();
            int turns = 0;
            while (board.getWinner() == -1 && turns++ < 20000) {
                Pawn pawn = game.getCurrentPawn();
                int fences = pawn.getAvailableFences();
                Point start = new Point(random.nextInt(cols), random.nextInt(rows));
                Fence fence = new Fence(2, Orientation.values()[random.nextInt(2)], start);
                List<Point> possible = board.getCurrentPossibleMoves();
                if (random.nextInt(4) == 0 && board.placeFence(pawn.getId(), fence)) {
                    assertEquals(fences - 1, pawn.getAvailableFences());
                } else if (!possible.isEmpty()) {
                    assertTrue(board.movePawn(pawn.getId(), possible.get(random.nextInt(possible.size()))));
                }
                assertTrue(pawn.getAvailableFences() >= 0);
                assertTrue(board.isCellOnTheBoard(pawn.getPosition()));
                assertTrue(board.existPathFromPlayerToWin());
                HashSet<Point> cells = new HashSet<>();
                for (Pawn p : board.getPawnsArray()) {
                    cells.add(p.getPosition());
                }
                assertEquals(nbPlayers, cells.size(), "two pawns on the same cell");
                if (board.getWinner() == -1) {
                    game.endPlayerTurn();
                    board.clearCurrentPossibleMoves();
                }
            }
            assertNotEquals(-1, board.getWinner(), "seed " + seed);
        }
    }
}
