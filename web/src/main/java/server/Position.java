package server;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;

import abstraction.Board;
import abstraction.ColorPawn;
import abstraction.Fence;
import abstraction.GameAbstract;
import abstraction.IncorrectPawnIndexException;
import abstraction.LoadDataFromJSONFile;
import abstraction.Orientation;
import abstraction.Pawn;
import abstraction.Player;
import abstraction.Point;
import abstraction.SaveDataInJSONFile;
import abstraction.SaveFileFormatInvalidException;
import org.json.JSONObject;
import server.GameView.Cell;
import server.GameView.FenceView;
import server.GameView.PawnView;

/**
 * Game of the engine, with the cells that each pawn went through. It knows the rules, not who plays
 */
class Position {
    static final int SIZE = 9;
    static final int NB_FENCES = 20;
    static final int FENCE_LENGTH = 2;
    static final int MAX_SAVE_LENGTH = 100_000;

    /** Game of the engine, without interface */
    private static class EngineGame extends GameAbstract {
        EngineGame(Player[] players, HashMap<Integer, Player> owners) throws Exception {
            super(players, NB_FENCES, SIZE, SIZE, owners, FENCE_LENGTH);
        }

        EngineGame(Player[] players, HashMap<Integer, Player> owners, LoadDataFromJSONFile save) throws Exception {
            super(players, save.getMaxNbFences(), save.getRows(), save.getColumns(), owners, save.getPawns(), save.getCurrentPawnIndex(), FENCE_LENGTH);
            getBoard().restoreFences(save.getListFences());
        }

        @Override
        public void launch() {}

        void next() {
            getBoard().clearCurrentPossibleMoves();
            endPlayerTurn();
        }
    }

    private final EngineGame game;
    private final List<List<Cell>> trails = new ArrayList<>();

    /** Start of a new game */
    Position(int nbPlayers) {
        try {
            Player[] players = players(nbPlayers);
            this.game = new EngineGame(players, owners(players));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        startTrails();
    }

    /** Position written by the desktop game or by this server */
    Position(String save) throws SaveFileFormatInvalidException {
        if (save.length() > MAX_SAVE_LENGTH) {
            throw new SaveFileFormatInvalidException();
        }
        try {
            LoadDataFromJSONFile loader = new LoadDataFromJSONFile();
            loader.read(new StringReader(save));
            Player[] players = players(loader.getPawns().length);
            this.game = new EngineGame(players, owners(players), loader);
        } catch (SaveFileFormatInvalidException e) {
            throw e;
        } catch (Exception e) {
            throw new SaveFileFormatInvalidException();
        }
        startTrails();
    }

    private static Player[] players(int nbPlayers) {
        Player[] players = new Player[nbPlayers];
        for (int i = 0; i < nbPlayers; i++) {
            players[i] = new Player(ColorPawn.values()[i].getName());
        }
        return players;
    }

    private static HashMap<Integer, Player> owners(Player[] players) {
        HashMap<Integer, Player> owners = new HashMap<>();
        for (int i = 0; i < players.length; i++) {
            owners.put(i, players[i]);
        }
        return owners;
    }

    private void startTrails() {
        for (int i = 0; i < nbPlayers(); i++) {
            trails.add(new ArrayList<>(List.of(cell(pawn(i).getPosition()))));
        }
    }

    /**
     * Play a turn for the current pawn
     *
     * @return False if the rules don't allow it. Nothing changes then
     */
    boolean play(Turn turn) {
        int pawn = current();
        if (winner() != -1) {
            return false;
        }
        try {
            boolean allowed = switch (turn.type()) {
                case MOVE -> board().movePawn(pawn, new Point(turn.x(), turn.y()));
                case FENCE -> board().placeFence(pawn, new Fence(FENCE_LENGTH, "h".equals(turn.o()) ? Orientation.HORIZONTAL : Orientation.VERTICAL,
                        new Point(turn.x(), turn.y())));
                case SKIP -> moves().isEmpty();
                case TIMEOUT -> true;
            };
            if (!allowed) {
                return false;
            }
        } catch (IncorrectPawnIndexException e) {
            throw new IllegalStateException(e);
        }
        if (turn.type() == Turn.Type.MOVE) {
            trails.get(pawn).add(new Cell(turn.x(), turn.y()));
        }
        if (winner() == -1) {
            game.next();
        }
        return true;
    }

    /** Save that the desktop game can load */
    JSONObject save() {
        return new SaveDataInJSONFile(board().getNbRows(), board().getNbCols(), board().getFencesArray(), game.getNbMaxTotalFences(),
                board().getPawnsArray(), current()).toJSON();
    }

    Board board() {
        return game.getBoard();
    }

    int nbPlayers() {
        return game.getNbPlayers();
    }

    int current() {
        return game.getCurrentPawnIndex();
    }

    int winner() {
        return board().getWinner();
    }

    Pawn pawn(int i) {
        try {
            return board().getPawn(i);
        } catch (IncorrectPawnIndexException e) {
            throw new IllegalStateException(e);
        }
    }

    List<Cell> moves() {
        return board().listPossibleMoves(pawn(current()).getPosition()).stream().map(Position::cell).toList();
    }

    List<FenceView> spots() {
        return pawn(current()).getAvailableFences() == 0 ? List.of() : board().listPossibleFences().stream().map(Position::fence).toList();
    }

    List<FenceView> fences() {
        return board().getFences().stream().map(Position::fence).toList();
    }

    List<PawnView> pawns(String[] names) {
        List<PawnView> pawns = new ArrayList<>();
        for (int i = 0; i < nbPlayers(); i++) {
            Pawn pawn = pawn(i);
            Cell cell = cell(pawn.getPosition());
            pawns.add(new PawnView(pawn.getColor().name().toLowerCase(), names[i], pawn.getStartingSide().getOpposite().name().toLowerCase(),
                    cell.x(), cell.y(), pawn.getAvailableFences(), game.getNbMaxTotalFences() / nbPlayers(), board().getDistanceToGoal(pawn),
                    List.copyOf(trails.get(i))));
        }
        return pawns;
    }

    static Cell cell(Point point) {
        return new Cell(point.getX(), point.getY());
    }

    static FenceView fence(Fence fence) {
        return new FenceView(fence.getOrientation() == Orientation.HORIZONTAL ? "h" : "v", fence.getStart().getX(), fence.getStart().getY());
    }
}
