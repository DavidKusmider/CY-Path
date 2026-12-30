package server;

import java.io.StringReader;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import org.json.JSONObject;

import abstraction.Board;
import abstraction.ColorPawn;
import abstraction.ComputerPlayer;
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
import server.GameView.Cell;
import server.GameView.FenceView;
import server.GameView.PawnView;

/**
 * A game of the engine, and the browsers that play it.
 * Several requests can come at the same time, so every public method is synchronized
 */
class Match {
    static final int SIZE = 9;
    static final int NB_FENCES = 20;
    static final int FENCE_LENGTH = 2;
    static final int MAX_SAVE_LENGTH = 100_000;
    /** Seat of the computer. A browser has a random id of 32 characters, so it can't take this one */
    static final String COMPUTER = "computer";

    /** Game of the engine, without interface */
    private static class EngineGame extends GameAbstract {
        EngineGame(Player[] players, Map<Integer, Player> pawns) throws Exception {
            super(players, NB_FENCES, SIZE, SIZE, new HashMap<>(pawns), FENCE_LENGTH);
        }

        EngineGame(Player[] players, Map<Integer, Player> owners, LoadDataFromJSONFile save) throws Exception {
            super(players, save.getMaxNbFences(), save.getRows(), save.getColumns(), new HashMap<>(owners), save.getPawns(),
                    save.getCurrentPawnIndex(), FENCE_LENGTH);
            getBoard().restoreFences(save.getListFences());
        }

        @Override
        public void launch() {}

        void next() {
            getBoard().clearCurrentPossibleMoves();
            endPlayerTurn();
        }
    }

    final String id;
    final Mode mode;
    final ComputerPlayer.Level level;
    /** Browser that plays each pawn, or null while the seat is free */
    private final String[] seats;
    private final List<List<Cell>> trails = new ArrayList<>();
    private EngineGame game;
    private long version = 1;
    private int round = 1;
    private Instant lastUse = Instant.now();

    Match(String id, Mode mode, ComputerPlayer.Level level, String owner) {
        this.id = id;
        this.mode = mode;
        this.level = level;
        this.seats = new String[mode.nbPlayers()];
        for (int i = 0; i < seats.length; i++) {
            seats[i] = i == 0 ? owner : switch (mode) {
                case CPU -> COMPUTER;
                case NET -> null;
                default -> owner;
            };
        }
        setGame(newGame(mode.nbPlayers()));
    }

    /**
     * Start from a save, made by this server or by the desktop game
     */
    static Match fromSave(String id, String save, String owner) throws SaveFileFormatInvalidException {
        EngineGame game = read(save);
        JSONObject json = new JSONObject(save);
        Mode mode = game.getNbPlayers() == 4 ? Mode.FOUR : Mode.TWO;
        ComputerPlayer.Level level = null;
        if (mode == Mode.TWO && json.optJSONObject("computer") instanceof JSONObject computer) {
            mode = Mode.CPU;
            level = computer.optEnum(ComputerPlayer.Level.class, "level", ComputerPlayer.Level.NORMAL);
            Match match = new Match(id, mode, level, owner);
            if (computer.optInt("pawn", 1) == 0) {
                match.swapSeats();
            }
            match.setGame(game);
            return match;
        }
        Match match = new Match(id, mode, level, owner);
        match.setGame(game);
        return match;
    }

    private static EngineGame newGame(int nbPlayers) {
        try {
            Player[] players = players(nbPlayers);
            return new EngineGame(players, owners(players));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static EngineGame read(String save) throws SaveFileFormatInvalidException {
        if (save.length() > MAX_SAVE_LENGTH) {
            throw new SaveFileFormatInvalidException();
        }
        try {
            LoadDataFromJSONFile loader = new LoadDataFromJSONFile();
            loader.read(new StringReader(save));
            Player[] players = players(loader.getPawns().length);
            return new EngineGame(players, owners(players), loader);
        } catch (SaveFileFormatInvalidException e) {
            throw e;
        } catch (Exception e) {
            throw new SaveFileFormatInvalidException();
        }
    }

    private static Player[] players(int nbPlayers) {
        return IntStream.range(0, nbPlayers).mapToObj(i -> new Player(ColorPawn.values()[i].getName())).toArray(Player[]::new);
    }

    private static Map<Integer, Player> owners(Player[] players) {
        Map<Integer, Player> owners = new HashMap<>();
        for (int i = 0; i < players.length; i++) {
            owners.put(i, players[i]);
        }
        return owners;
    }

    private void setGame(EngineGame game) {
        this.game = game;
        trails.clear();
        for (Pawn pawn : pawns()) {
            trails.add(new ArrayList<>(List.of(cell(pawn.getPosition()))));
        }
    }

    // ---- Players ----

    /** Take the free seat of an online game. Do nothing if the browser already plays */
    synchronized boolean join(String player) {
        touch();
        if (!seatsOf(player).isEmpty()) {
            return false;
        }
        for (int i = 0; i < seats.length; i++) {
            if (seats[i] == null) {
                seats[i] = player;
                version++;
                return true;
            }
        }
        throw new GameError(409, "This game already has two players. Ask your friend for a new link.");
    }

    synchronized List<Integer> seatsOf(String player) {
        return IntStream.range(0, seats.length).filter(i -> player.equals(seats[i])).boxed().toList();
    }

    synchronized boolean isPlayer(String player) {
        return !seatsOf(player).isEmpty();
    }

    synchronized boolean isComputerTurn() {
        return winner() == -1 && COMPUTER.equals(seats[game.getCurrentPawnIndex()]);
    }

    synchronized Instant lastUse() {
        return lastUse;
    }

    synchronized long version() {
        return version;
    }

    // ---- Actions. The rules are the ones of the engine ----

    synchronized void move(String player, int x, int y) {
        int pawn = checkTurn(player);
        if (!movePawn(pawn, new Point(x, y))) {
            throw new GameError(422, "The pawn can't go to this cell.");
        }
        endTurn();
    }

    synchronized void placeFence(String player, String orientation, int x, int y) {
        int pawn = checkTurn(player);
        if (pawn(pawn).getAvailableFences() == 0) {
            throw new GameError(422, "You have no fence left.");
        }
        if (!place(pawn, fence(orientation, x, y))) {
            throw new GameError(422, "A fence can't go there. It can't cross another one, or close the last path of a player.");
        }
        endTurn();
    }

    /** A turn is only skipped by a player who can't move */
    synchronized void skip(String player) {
        checkTurn(player);
        if (!moves().isEmpty()) {
            throw new GameError(422, "You can still move, so you can't skip your turn.");
        }
        endTurn();
    }

    /** Play again with the same players. The other one starts */
    synchronized void rematch(String player) {
        if (!isPlayer(player)) {
            throw new GameError(403, "You are watching this game. Only its players can do that.");
        }
        if (winner() == -1) {
            throw new GameError(409, "This game isn't finished.");
        }
        swapSeats();
        setGame(newGame(mode.nbPlayers()));
        round++;
        touch();
        version++;
    }

    private void swapSeats() {
        if (seats.length == 2) {
            String first = seats[0];
            seats[0] = seats[1];
            seats[1] = first;
        }
    }

    /** Copy of the game, on which the computer can think while the browsers read the original */
    synchronized String save() {
        Board board = game.getBoard();
        JSONObject json = new SaveDataInJSONFile(board.getNbRows(), board.getNbCols(), board.getFencesArray(), game.getNbMaxTotalFences(),
                board.getPawnsArray(), game.getCurrentPawnIndex()).toJSON();
        if (mode == Mode.CPU) {
            // The desktop game ignores this part
            json.put("computer", new JSONObject().put("level", level.name()).put("pawn", COMPUTER.equals(seats[0]) ? 0 : 1));
        }
        return json.toString(2);
    }

    synchronized boolean isFinished() {
        return winner() != -1;
    }

    /** Find the action of the computer, without keeping the game locked */
    ComputerPlayer.Action think(ComputerPlayer computer) {
        try {
            EngineGame copy = read(save());
            return computer.choose(copy.getBoard(), copy.getCurrentPawnIndex());
        } catch (SaveFileFormatInvalidException | IncorrectPawnIndexException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Play the action of the computer, unless the game changed while it was thinking */
    synchronized void playComputer(ComputerPlayer.Action action, long expectedVersion) {
        if (version != expectedVersion || !isComputerTurn()) {
            return;
        }
        int pawn = game.getCurrentPawnIndex();
        if (action.move() != null) {
            movePawn(pawn, action.move());
        } else if (action.fence() != null) {
            place(pawn, action.fence());
        }
        endTurn();
    }

    private int checkTurn(String player) {
        touch();
        if (!isPlayer(player)) {
            throw new GameError(403, "You are watching this game. Only its players can do that.");
        }
        if (winner() != -1) {
            throw new GameError(409, "This game is finished.");
        }
        if (isWaiting()) {
            throw new GameError(409, "Your friend isn't here yet.");
        }
        int pawn = game.getCurrentPawnIndex();
        if (!player.equals(seats[pawn])) {
            throw new GameError(409, "It isn't your turn.");
        }
        return pawn;
    }

    private boolean movePawn(int pawn, Point point) {
        try {
            boolean moved = game.getBoard().movePawn(pawn, point);
            if (moved) {
                trails.get(pawn).add(cell(point));
            }
            return moved;
        } catch (IncorrectPawnIndexException e) {
            throw new IllegalStateException(e);
        }
    }

    private boolean place(int pawn, Fence fence) {
        try {
            return game.getBoard().placeFence(pawn, fence);
        } catch (IncorrectPawnIndexException e) {
            throw new IllegalStateException(e);
        }
    }

    private void endTurn() {
        if (winner() == -1) {
            game.next();
        }
        version++;
    }

    private void touch() {
        lastUse = Instant.now();
    }

    // ---- View ----

    synchronized GameView view(String player, boolean away) {
        Board board = game.getBoard();
        List<Integer> you = seatsOf(player);
        boolean canPlay = !isWaiting() && winner() == -1 && you.contains(game.getCurrentPawnIndex());
        List<PawnView> pawns = new ArrayList<>();
        for (Pawn pawn : pawns()) {
            Point position = pawn.getPosition();
            pawns.add(new PawnView(pawn.getColor().name().toLowerCase(), pawn.getStartingSide().getOpposite().name().toLowerCase(),
                    position.getX(), position.getY(), pawn.getAvailableFences(), game.getNbMaxTotalFences() / game.getNbPlayers(),
                    board.getDistanceToGoal(pawn), List.copyOf(trails.get(pawn.getId()))));
        }
        return new GameView(id, mode, level == null ? null : level.name().toLowerCase(), version, round, board.getNbCols(), board.getNbRows(),
                game.getCurrentPawnIndex(), winner(), you, isWaiting(), away, pawns, board.getFences().stream().map(Match::fenceView).toList(),
                canPlay ? moves() : List.of(),
                canPlay && game.getCurrentPawn().getAvailableFences() > 0
                        ? board.listPossibleFences().stream().map(Match::fenceView).toList() : List.of());
    }

    private boolean isWaiting() {
        for (String seat : seats) {
            if (seat == null) {
                return true;
            }
        }
        return false;
    }

    private int winner() {
        return game.getBoard().getWinner();
    }

    private List<Cell> moves() {
        return game.getBoard().listPossibleMoves(game.getCurrentPawn().getPosition()).stream().map(Match::cell).toList();
    }

    private Pawn[] pawns() {
        Pawn[] pawns = new Pawn[game.getNbPlayers()];
        for (int i = 0; i < pawns.length; i++) {
            pawns[i] = pawn(i);
        }
        return pawns;
    }

    private Pawn pawn(int i) {
        try {
            return game.getBoard().getPawn(i);
        } catch (IncorrectPawnIndexException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Fence fence(String orientation, int x, int y) {
        Orientation value = switch (orientation) {
            case "h" -> Orientation.HORIZONTAL;
            case "v" -> Orientation.VERTICAL;
            default -> throw new GameError(400, "A fence is either horizontal or vertical.");
        };
        return new Fence(FENCE_LENGTH, value, new Point(x, y));
    }

    private static Cell cell(Point point) {
        return new Cell(point.getX(), point.getY());
    }

    private static FenceView fenceView(Fence fence) {
        return new FenceView(fence.getOrientation() == Orientation.HORIZONTAL ? "h" : "v", fence.getStart().getX(), fence.getStart().getY());
    }
}
