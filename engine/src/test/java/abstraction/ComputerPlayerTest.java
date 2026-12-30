package abstraction;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Random;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/**
 * The computer follows the rules, changes nothing while it thinks, and a higher level is stronger
 */
class ComputerPlayerTest {

    /** Play a full game and return the winner */
    private static int play(ComputerPlayer first, ComputerPlayer second) throws Exception {
        TestGame game = GameRulesTest.newGame(2, 9, 9);
        Board board = game.getBoard();
        for (int turn = 0; turn < 400 && board.getWinner() == -1; turn++) {
            int id = game.getCurrentPawnIndex();
            ComputerPlayer.Action action = (id == 0 ? first : second).choose(board, id);
            board.clearCurrentPossibleMoves();
            if (action.move() != null) {
                assertTrue(board.movePawn(id, action.move()));
            } else if (action.fence() != null) {
                assertTrue(board.placeFence(id, action.fence()));
            }
            game.endPlayerTurn();
            board.clearCurrentPossibleMoves();
        }
        return board.getWinner();
    }

    @ParameterizedTest
    @EnumSource(ComputerPlayer.Level.class)
    void thinkingChangesNothing(ComputerPlayer.Level level) throws Exception {
        Board board = GameRulesTest.newGame(2, 9, 9).getBoard();
        assertTrue(board.placeFence(0, GameRulesTest.horizontal(3, 4)));
        String before = board.getPawn(0).toString() + board.getPawn(1) + board.getFences();
        assertNotNull(new ComputerPlayer(level, new Random(1)).choose(board, 1));
        assertEquals(before, board.getPawn(0).toString() + board.getPawn(1) + board.getFences());
        assertFalse(board.getGrid().areConnected(3, 3, 3, 4));
        assertTrue(board.getGrid().areConnected(6, 3, 6, 4));
    }

    @ParameterizedTest
    @EnumSource(ComputerPlayer.Level.class)
    void theComputerTakesAVictory(ComputerPlayer.Level level) throws Exception {
        Board board = GameRulesTest.newGame(2, 9, 9).getBoard();
        board.getPawn(0).setPosition(new Point(1, 1));
        assertEquals(new Point(1, 0), new ComputerPlayer(level, new Random(1)).choose(board, 0).move());
    }

    @Test
    void theComputerBlocksAVictory() throws Exception {
        Board board = GameRulesTest.newGame(2, 9, 9).getBoard();
        board.getPawn(1).setPosition(new Point(1, 7));
        assertNotNull(new ComputerPlayer(ComputerPlayer.Level.NORMAL, new Random(1)).choose(board, 0).fence());
    }

    @Test
    void aHigherLevelWinsMoreOften() throws Exception {
        assertTrue(wins(ComputerPlayer.Level.NORMAL, ComputerPlayer.Level.EASY) >= 7);
        assertTrue(wins(ComputerPlayer.Level.HARD, ComputerPlayer.Level.EASY) >= 7);
    }

    /** Number of victories in 10 games, where each level starts 5 times */
    private static int wins(ComputerPlayer.Level strong, ComputerPlayer.Level weak) throws Exception {
        int wins = 0;
        for (int i = 0; i < 10; i++) {
            ComputerPlayer a = new ComputerPlayer(strong, new Random(i));
            ComputerPlayer b = new ComputerPlayer(weak, new Random(100 + i));
            int winner = i % 2 == 0 ? play(a, b) : play(b, a);
            wins += winner == i % 2 ? 1 : 0;
        }
        System.out.println(strong + " beats " + weak + " " + wins + " times out of 10");
        return wins;
    }
}
