package abstraction;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Save files: a game comes back as it was, and a wrong file is refused with a clear error
 */
class SaveFileTest {
    private static final String VALID = """
        {"rows":9,"columns":9,"maxNbFences":20,"currentPawnIndex":1,
         "listFences":[{"orientation":"HORIZONTAL","start":{"x":0,"y":4},"end":{"x":2,"y":4}}],
         "listPawns":[
          {"id":0,"startingSide":"BOTTOM","color":"YELLOW","pos":{"x":4,"y":7},"nbRemainingFences":9},
          {"id":1,"startingSide":"TOP","color":"BLUE","pos":{"x":4,"y":0},"nbRemainingFences":10}]}
        """;

    @TempDir
    Path folder;

    private GameConsole load(String content) throws Exception {
        Path file = folder.resolve("game.json");
        Files.writeString(file, content);
        return load(file);
    }

    private static GameConsole load(Path file) throws Exception {
        LoadDataFromJSONFile data = new LoadDataFromJSONFile();
        data.load(file.toString());
        Player[] players = new Player[data.getPawns().length];
        HashMap<Integer, Player> pawns = new HashMap<>();
        for (int i = 0; i < players.length; i++) {
            players[i] = new Player("Player" + i);
            pawns.put(i, players[i]);
        }
        GameConsole game = new GameConsole(players, data.getMaxNbFences(), data.getRows(), data.getColumns(), pawns,
                data.getPawns(), data.getCurrentPawnIndex(), 2);
        game.getBoard().restoreFences(data.getListFences());
        return game;
    }

    private static SaveDataInJSONFile saveOf(GameAbstract game) {
        Board board = game.getBoard();
        return new SaveDataInJSONFile(board.getNbRows(), board.getNbCols(), board.getFencesArray(),
                game.getNbMaxTotalFences(), board.getPawnsArray(), game.getCurrentPawnIndex());
    }

    @Test
    void aSavedGameComesBackAsItWas() throws Exception {
        GameConsole game = GameRulesTest.newGame(2, 9, 9);
        assertTrue(game.getBoard().placeFence(0, GameRulesTest.horizontal(0, 4)));
        game.endPlayerTurn();
        assertTrue(game.getBoard().movePawn(1, new Point(4, 1)));
        game.endPlayerTurn();
        assertTrue(game.getBoard().placeFence(0, GameRulesTest.vertical(5, 4)));
        game.endPlayerTurn();

        Path file = folder.resolve("round.json");
        saveOf(game).save(file.toFile(), false);
        GameConsole loaded = load(file);

        assertEquals(1, loaded.getCurrentPawnIndex());
        assertEquals(8, loaded.getBoard().getPawn(0).getAvailableFences());
        assertEquals(10, loaded.getBoard().getPawn(1).getAvailableFences());
        assertEquals(new Point(4, 1), loaded.getBoard().getPawn(1).getPosition());
        assertEquals(2, loaded.getBoard().getFences().size());
        assertFalse(loaded.getBoard().getGrid().areConnected(0, 3, 0, 4));
        assertFalse(loaded.getBoard().getGrid().areConnected(4, 4, 5, 4));
    }

    @Test
    void aFileIsNotOverwrittenWithoutPermission() throws Exception {
        SaveDataInJSONFile save = saveOf(GameRulesTest.newGame(2, 9, 9));
        Path file = folder.resolve("game.json");
        save.save(file.toFile(), false);
        assertThrows(FileAlreadyExistsException.class, () -> save.save(file.toFile(), false));
        assertDoesNotThrow(() -> save.save(file.toFile(), true));
    }

    @ParameterizedTest
    @ValueSource(strings = { "../escape", "a/b", "/tmp/escape", "", "a b" })
    void aSaveNameCannotLeaveTheFolder(String name) throws Exception {
        SaveDataInJSONFile save = saveOf(GameRulesTest.newGame(2, 9, 9));
        assertThrows(FileNameException.class, () -> save.save(name, true));
    }

    @Test
    void theReferenceFileIsValid() throws Exception {
        assertEquals(1, load(VALID).getCurrentPawnIndex());
    }

    /** Each line changes one thing in the valid file */
    @ParameterizedTest
    @CsvSource(delimiter = '|', quoteCharacter = '`', value = {
        "currentPawnIndex\":1 | currentPawnIndex\":7",
        "\"rows\":9 | \"rows\":1",
        "\"rows\":9 | \"rows\":99999999999",
        "\"rows\":9 | \"rows\":\"9\"",
        "\"rows\":9, | ``",
        "\"id\":1 | \"id\":0",
        "\"TOP\" | \"BOTTOM\"",
        "\"TOP\" | \"MIDDLE\"",
        "\"BLUE\" | \"PINK\"",
        "\"x\":4,\"y\":0 | \"x\":40,\"y\":0",
        "\"x\":4,\"y\":0 | \"x\":-1,\"y\":0",
        "\"x\":4,\"y\":0 | \"x\":4,\"y\":7",
        "\"x\":4,\"y\":7 | \"x\":3,\"y\":0",
        "nbRemainingFences\":9 | nbRemainingFences\":21",
        "\"x\":0,\"y\":4 | \"x\":40,\"y\":4",
        "\"x\":2,\"y\":4 | \"x\":9,\"y\":4",
        "HORIZONTAL | VERTICAL",
        "HORIZONTAL | DIAGONAL",
    })
    void aFileThatIsNotAValidGameIsRefused(String before, String after) {
        assertTrue(VALID.contains(before));
        assertThrows(SaveFileFormatInvalidException.class, () -> load(VALID.replace(before, after)));
    }

    @Test
    void aFileThatIsNotJsonIsRefused() {
        for (String content : new String[] { "", "[]", "null", "{", "hello", "{}", "{\"a\":".repeat(5000), " ".repeat(200_000) + VALID }) {
            assertThrows(SaveFileFormatInvalidException.class, () -> load(content));
        }
    }

    @Test
    void aBoardThatIsTooLargeIsRefused() {
        assertThrows(InvalidBoardSizeException.class, () -> load(VALID.replace("\"rows\":9", "\"rows\":16")));
    }
}
