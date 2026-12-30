package server;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Random;

import org.json.JSONObject;
import org.junit.jupiter.api.Test;

import abstraction.ComputerPlayer;
import abstraction.SaveFileFormatInvalidException;

/**
 * Who may play what, the save shared with the desktop game, the storage, the replay and the timer
 */
class MatchTest {
    private static int status(Runnable action) {
        return assertThrows(GameError.class, action::run).status;
    }

    private static Match match(Mode mode, int nbPlayers, int seconds) {
        return Match.create("a", mode, mode == Mode.CPU ? ComputerPlayer.Level.HARD : null, nbPlayers, seconds, List.of("Ann"), "ann");
    }

    private static List<String> names(Match match) {
        return match.view("ann", List.of()).pawns().stream().map(GameView.PawnView::name).toList();
    }

    /** Yellow walks to the top, and Blue walks from side to side */
    private static void playUntilTheEnd(Match match, String yellow, String blue) {
        for (int y = 7; y >= 0; y--) {
            int step = y;
            match.move(yellow, 4, y);
            if (!match.isFinished()) {
                var move = match.view(blue, List.of()).moves().stream().filter(cell -> cell.x() != 4 && cell.y() == 0).findFirst().orElseThrow();
                assertDoesNotThrow(() -> match.move(blue, move.x(), move.y()), "Turn " + step);
            }
        }
        assertTrue(match.isFinished());
    }

    @Test
    void onlineSeats() {
        Match match = match(Mode.NET, 2, 0);
        assertEquals(409, status(() -> match.move("ann", 4, 7)), "Nobody plays alone");
        assertFalse(match.join("ann", "Ann"), "Ann can't take both seats");
        assertTrue(match.join("bob", "Bob"));
        assertEquals(409, status(() -> match.join("eve", "Eve")));
        assertEquals(403, status(() -> match.move("eve", 4, 7)));
        assertEquals(409, status(() -> match.move("bob", 4, 1)));
        match.move("ann", 4, 7);
        match.move("bob", 4, 1);
        assertEquals(422, status(() -> match.move("ann", 4, 5)));
        assertEquals(422, status(() -> match.placeFence("ann", "h", 8, 4)));
        assertEquals(400, status(() -> match.placeFence("ann", "x", 1, 4)));
        assertEquals(400, status(() -> match.placeFence("ann", null, 1, 4)));
        assertEquals(422, status(() -> match.skip("ann")));
        assertEquals(409, status(() -> match.rematch("ann")));
        assertEquals(409, status(() -> match.replay(1)), "A game is only shown again when it's finished");
        assertTrue(match.view("eve", List.of()).moves().isEmpty());
        assertTrue(match.view("bob", List.of()).spots().isEmpty());
        assertEquals(4, match.view("ann", List.of()).moves().size());
    }

    @Test
    void fourPlayersOnline() {
        Match match = match(Mode.NET, 4, 0);
        assertEquals(3, match.view("ann", List.of()).missing());
        match.join("bob", "Bob");
        match.join("cat", "Cat");
        assertEquals(409, status(() -> match.move("ann", 4, 7)));
        match.join("dan", "Dan");
        assertEquals(List.of("Ann", "Bob", "Cat", "Dan"), names(match));
        match.move("ann", 4, 7);
        match.move("bob", 4, 1);
        match.move("cat", 1, 4);
        match.move("dan", 7, 4);
        assertEquals(0, match.view("ann", List.of()).current());
    }

    @Test
    void namesAreClean() {
        assertEquals("Yellow", Match.cleanName(null, 0));
        assertEquals("Blue", Match.cleanName(" \u200b\n ", 1));
        assertEquals("a b", Match.cleanName("a\n\u202e b", 0));
        assertEquals(20, Match.cleanName("x".repeat(500), 0).length());
        assertEquals("😀".repeat(20), Match.cleanName("😀".repeat(30), 0));
    }

    @Test
    void rematchAndReplay() {
        Match match = match(Mode.NET, 2, 0);
        match.join("bob", "Bob");
        playUntilTheEnd(match, "ann", "bob");
        assertEquals(403, status(() -> match.rematch("eve")));
        match.rematch("bob");
        assertEquals(List.of("Bob", "Ann"), names(match), "The other player starts");
        match.move("bob", 4, 7);

        GameView.Replay replay = match.replay(1);
        assertEquals(16, replay.steps().size());
        assertNull(replay.steps().getFirst().turn());
        assertEquals(0, replay.steps().getLast().winner());
        assertEquals("Ann", replay.steps().getLast().pawns().getFirst().name());
        assertEquals(404, status(() -> match.replay(5)));
    }

    @Test
    void lastTurnsKnowTheirPawn() {
        Match match = match(Mode.NET, 2, 0);
        assertEquals(List.of(), match.view("ann", List.of()).last());
        match.join("bob", "Bob");
        match.move("ann", 4, 7);
        match.placeFence("bob", "h", 0, 3);
        assertEquals(List.of(new GameView.LastTurn(0, Turn.move(4, 7)), new GameView.LastTurn(1, Turn.fence("h", 0, 3))), match.view("ann", List.of()).last());

        Match finished = match(Mode.NET, 2, 0);
        finished.join("bob", "Bob");
        playUntilTheEnd(finished, "ann", "bob");
        assertEquals(List.of(1, 0, 1, 0), finished.view("ann", List.of()).last().stream().map(GameView.LastTurn::pawn).toList(), "Ann played the last turn");
    }

    @Test
    void storageKeepsEverything() {
        Match match = match(Mode.NET, 2, 30);
        match.join("bob", "Bob");
        playUntilTheEnd(match, "ann", "bob");
        match.rematch("ann");
        match.placeFence("bob", "v", 3, 3);
        Match stored = Match.fromJSON("a", match.toJSON(), Instant.EPOCH);
        for (String player : new String[] {"ann", "bob", "eve"}) {
            assertEquals(match.view(player, List.of()), stored.view(player, List.of()));
        }
        assertEquals(match.replay(1), stored.replay(1));
        assertEquals(Instant.EPOCH, stored.lastUse());
        stored.move("ann", 4, 1);
    }

    @Test
    void saveKeepsTheComputerAndTheNames() throws SaveFileFormatInvalidException {
        Match match = match(Mode.CPU, 2, 60);
        match.move("ann", 4, 7);
        Match loaded = Match.fromSave("b", match.save(), "bob");
        assertEquals(Mode.CPU, loaded.mode);
        assertEquals(ComputerPlayer.Level.HARD, loaded.level);
        assertEquals(60, loaded.seconds);
        assertEquals("Ann", loaded.view("bob", List.of()).pawns().getFirst().name());
        assertTrue(loaded.isComputerTurn());
        assertTrue(loaded.playComputer(loaded.think(new ComputerPlayer(loaded.level, new Random(1))), loaded.version()));
        assertFalse(loaded.isComputerTurn());
        // A loaded game is stored with its start
        assertEquals(loaded.view("bob", List.of()), Match.fromJSON("b", loaded.toJSON(), Instant.now()).view("bob", List.of()));
    }

    @Test
    void theComputerCanBeTheFirstPlayerOfASave() throws SaveFileFormatInvalidException {
        Match match = match(Mode.CPU, 2, 0);
        JSONObject save = new JSONObject(match.save());
        save.getJSONObject("web").put("computer", 0).put("names", List.of("", "Ann"));
        Match loaded = Match.fromSave("b", save.toString(), "bob");
        assertTrue(loaded.isComputerTurn());
        assertEquals(List.of(1), loaded.seatsOf("bob"));
        assertEquals("Ann", loaded.view("bob", List.of()).pawns().get(1).name());
    }

    @Test
    void lateComputerIsIgnored() {
        Match match = match(Mode.CPU, 2, 0);
        match.move("ann", 4, 7);
        ComputerPlayer.Action action = match.think(new ComputerPlayer(match.level, new Random(1)));
        assertFalse(match.playComputer(action, match.version() - 1));
        assertTrue(match.isComputerTurn());
    }

    @Test
    void timer() {
        Match match = match(Mode.NET, 2, 30);
        assertNull(match.startClock(Duration.ZERO), "The timer waits for the second player");
        match.join("bob", "Bob");
        Instant deadline = match.startClock(Duration.ZERO);
        assertNotNull(deadline);
        assertNull(match.startClock(Duration.ZERO), "A second page doesn't start it again");
        long version = match.version();
        match.move("ann", 4, 7);
        assertFalse(match.timeout(version, deadline), "Ann played in time");

        Instant next = match.startClock(Duration.ZERO);
        assertTrue(match.timeout(match.version(), next));
        assertEquals(new GameView.LastTurn(1, Turn.of(Turn.Type.TIMEOUT)), match.view("ann", List.of()).last().getLast());
        assertEquals(0, match.view("ann", List.of()).current());
        for (int i = 0; i < 3; i++) {
            assertTrue(match.timeout(match.version(), match.startClock(Duration.ZERO)));
        }
        assertNull(match.startClock(Duration.ZERO), "Nobody plays any more: the timer stops");
        match.move("bob", 4, 1);
        assertNotNull(match.startClock(Duration.ZERO));
        assertNull(match(Mode.TWO, 2, 0).startClock(Duration.ZERO));
    }

    @Test
    void wrongSavesAreRefused() {
        String save = match(Mode.FOUR, 4, 0).save();
        assertDoesNotThrow(() -> Match.fromSave("b", save, "ann"));
        for (String wrong : new String[] {"", "[]", "{}", save.replace("\"rows\": 9", "\"rows\": 900"), save.replace("BOTTOM", "TOP"), "a".repeat(200_000)}) {
            assertThrows(SaveFileFormatInvalidException.class, () -> Match.fromSave("b", wrong, "ann"));
        }
        for (String odd : new String[] {"[]", "3", "{\"names\": 4, \"seconds\": 7, \"computer\": 9}"}) {
            String changed = new JSONObject(save).put("web", new org.json.JSONTokener(odd).nextValue()).toString();
            assertDoesNotThrow(() -> Match.fromSave("b", changed, "ann"));
        }
    }
}
