package server;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Random;

import org.junit.jupiter.api.Test;

import abstraction.ComputerPlayer;
import abstraction.SaveFileFormatInvalidException;

/**
 * Who may play what, and the save shared with the desktop game
 */
class MatchTest {
    private static int status(Runnable action) {
        return assertThrows(GameError.class, action::run).status;
    }

    @Test
    void onlineSeats() {
        Match match = new Match("a", Mode.NET, null, "ann");
        assertEquals(409, status(() -> match.move("ann", 4, 7)), "Nobody plays alone");
        assertFalse(match.join("ann"), "Ann can't take both seats");
        assertTrue(match.join("bob"));
        assertEquals(409, status(() -> match.join("eve")));
        assertEquals(403, status(() -> match.move("eve", 4, 7)));
        assertEquals(409, status(() -> match.move("bob", 4, 1)));
        match.move("ann", 4, 7);
        match.move("bob", 4, 1);
        assertEquals(422, status(() -> match.move("ann", 4, 5)));
        assertEquals(422, status(() -> match.placeFence("ann", "h", 8, 4)));
        assertEquals(400, status(() -> match.placeFence("ann", "x", 1, 4)));
        assertEquals(422, status(() -> match.skip("ann")));
        assertEquals(409, status(() -> match.rematch("ann")));
        assertTrue(match.view("eve", false).moves().isEmpty());
        assertTrue(match.view("bob", false).spots().isEmpty());
        assertEquals(3, match.view("ann", false).moves().size() - 1);
    }

    @Test
    void saveKeepsTheComputer() throws SaveFileFormatInvalidException {
        Match match = new Match("a", Mode.CPU, ComputerPlayer.Level.HARD, "ann");
        match.move("ann", 4, 7);
        Match loaded = Match.fromSave("b", match.save(), "bob");
        assertEquals(Mode.CPU, loaded.mode);
        assertEquals(ComputerPlayer.Level.HARD, loaded.level);
        assertTrue(loaded.isComputerTurn());
        loaded.playComputer(loaded.think(new ComputerPlayer(loaded.level, new Random(1))), loaded.version());
        assertFalse(loaded.isComputerTurn());
    }

    @Test
    void lateComputerIsIgnored() {
        Match match = new Match("a", Mode.CPU, ComputerPlayer.Level.EASY, "ann");
        match.move("ann", 4, 7);
        ComputerPlayer.Action action = match.think(new ComputerPlayer(match.level, new Random(1)));
        match.playComputer(action, match.version() - 1);
        assertTrue(match.isComputerTurn());
    }

    @Test
    void wrongSavesAreRefused() {
        String save = new Match("a", Mode.FOUR, null, "ann").save();
        assertDoesNotThrow(() -> Match.fromSave("b", save, "ann"));
        for (String wrong : new String[] {"", "[]", "{}", save.replace("\"rows\": 9", "\"rows\": 900"), save.replace("BOTTOM", "TOP"), "a".repeat(200_000)}) {
            assertThrows(SaveFileFormatInvalidException.class, () -> Match.fromSave("b", wrong, "ann"));
        }
    }
}
