package server;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

import org.json.JSONArray;
import org.json.JSONObject;

import abstraction.ComputerPlayer;
import abstraction.IncorrectPawnIndexException;
import abstraction.SaveFileFormatInvalidException;
import server.GameView.Step;

/**
 * A game, the browsers that play it and its turns.
 * Several requests can come at the same time, so every public method is synchronized
 */
class Match {
    /** Seat of the computer. A browser is known by a hash of 64 characters, so it can't take this one */
    static final String COMPUTER = "computer";
    static final int MAX_NAME_LENGTH = 20;
    private static final int MAX_TURNS = 1000;
    private static final int MAX_PAST_ROUNDS = 10;
    /** Number of turns that the browser shows next to the board */
    private static final int NB_LAST_TURNS = 4;
    /** After this number of rounds where nobody plays, the timer stops until somebody comes back */
    private static final int MAX_IDLE_ROUNDS = 2;

    /** One game from its start to now. The start is a save, or null for a new game */
    private record Round(int number, String start, String[] names, List<Turn> turns) {
        Position startPosition() {
            try {
                return start == null ? new Position(names.length) : new Position(start);
            } catch (SaveFileFormatInvalidException e) {
                throw new IllegalStateException(e);
            }
        }
    }

    final String id;
    final Mode mode;
    final ComputerPlayer.Level level;
    /** Time to play a turn, or 0 */
    final int seconds;
    /** Browser that plays each pawn, or null while the seat is free */
    private final String[] seats;
    private final List<Round> past = new ArrayList<>();
    private Round round;
    private Position position;
    private long version = 1;
    private Instant lastUse = Instant.now();
    private Instant deadline;
    private int idleTurns;

    private Match(String id, Mode mode, ComputerPlayer.Level level, int seconds, String[] seats, Round round) {
        this.id = id;
        this.mode = mode;
        this.level = level;
        this.seconds = seconds;
        this.seats = seats;
        this.round = round;
        this.position = round.startPosition();
    }

    /**
     * Create a new game
     *
     * @param names Names given by the browser that creates the game. Only the first one is used if it plays one pawn
     */
    static Match create(String id, Mode mode, ComputerPlayer.Level level, int nbPlayers, int seconds, List<String> names, String owner) {
        return create(id, mode, level, nbPlayers, seconds, names, owner, null);
    }

    private static Match create(String id, Mode mode, ComputerPlayer.Level level, int nbPlayers, int seconds, List<String> names, String owner, String start) {
        String[] seats = new String[nbPlayers];
        String[] seatNames = new String[nbPlayers];
        for (int i = 0; i < nbPlayers; i++) {
            seats[i] = i == 0 || mode == Mode.TWO || mode == Mode.FOUR ? owner : mode == Mode.CPU ? COMPUTER : null;
            seatNames[i] = owner.equals(seats[i]) ? cleanName(i < names.size() ? names.get(i) : null, i) : null;
        }
        return new Match(id, mode, level, seconds, seats, new Round(1, start, seatNames, new ArrayList<>()));
    }

    /**
     * Start from a save, made by this server or by the desktop game
     */
    static Match fromSave(String id, String save, String owner) throws SaveFileFormatInvalidException {
        int nbPlayers = new Position(save).nbPlayers();
        // The desktop game ignores the part "web", and doesn't write it
        JSONObject web = new JSONObject(save).optJSONObject("web", new JSONObject());
        JSONArray saved = web.optJSONArray("names", new JSONArray());
        List<String> names = new ArrayList<>();
        for (int i = 0; i < nbPlayers; i++) {
            names.add(saved.optString(i, null));
        }
        int seconds = GameController.SECONDS.contains(web.optInt("seconds")) ? web.optInt("seconds") : 0;
        int computer = web.optInt("computer", -1);
        if (nbPlayers == 2 && (computer == 0 || computer == 1)) {
            ComputerPlayer.Level level = web.optEnum(ComputerPlayer.Level.class, "level", ComputerPlayer.Level.NORMAL);
            Match match = create(id, Mode.CPU, level, 2, seconds, List.of(cleanName(names.get(1 - computer), 1 - computer)), owner, save);
            if (computer == 0) {
                match.nextSeats();
            }
            return match;
        }
        return create(id, nbPlayers == 4 ? Mode.FOUR : Mode.TWO, null, nbPlayers, seconds, names, owner, save);
    }

    /** A name is shown to the other players: one line, without invisible characters */
    static String cleanName(String name, int seat) {
        String clean = name == null ? "" : name.replaceAll("[\\p{C}\\p{Z}\\s]+", " ").strip();
        if (clean.isEmpty()) {
            return abstraction.ColorPawn.values()[seat].getName();
        }
        return clean.codePointCount(0, clean.length()) <= MAX_NAME_LENGTH ? clean : clean.substring(0, clean.offsetByCodePoints(0, MAX_NAME_LENGTH)).strip();
    }

    // ---- Storage ----

    synchronized String toJSON() {
        JSONArray rounds = new JSONArray();
        for (Round r : past) {
            rounds.put(roundToJSON(r));
        }
        rounds.put(roundToJSON(round));
        JSONObject json = new JSONObject().put("mode", mode.name()).put("seconds", seconds).put("version", version).put("rounds", rounds);
        if (level != null) {
            json.put("level", level.name());
        }
        JSONArray seatsJSON = new JSONArray();
        for (String seat : seats) {
            seatsJSON.put(seat == null ? JSONObject.NULL : seat);
        }
        return json.put("seats", seatsJSON).toString();
    }

    private static JSONObject roundToJSON(Round round) {
        JSONArray turns = new JSONArray();
        round.turns.forEach(turn -> turns.put(turn.toJSON()));
        JSONArray names = new JSONArray();
        for (String name : round.names) {
            names.put(name == null ? JSONObject.NULL : name);
        }
        JSONObject json = new JSONObject().put("number", round.number).put("names", names).put("turns", turns);
        return round.start == null ? json : json.put("start", round.start);
    }

    static Match fromJSON(String id, String text, Instant lastUse) {
        JSONObject json = new JSONObject(text);
        List<Round> rounds = new ArrayList<>();
        for (Object item : json.getJSONArray("rounds")) {
            JSONObject r = (JSONObject) item;
            List<Turn> turns = new ArrayList<>();
            r.getJSONArray("turns").forEach(turn -> turns.add(Turn.fromJSON((JSONArray) turn)));
            rounds.add(new Round(r.getInt("number"), r.optString("start", null), strings(r.getJSONArray("names")), turns));
        }
        Match match = new Match(id, Mode.valueOf(json.getString("mode")), json.optEnum(ComputerPlayer.Level.class, "level"), json.getInt("seconds"),
                strings(json.getJSONArray("seats")), rounds.removeLast());
        match.past.addAll(rounds);
        match.round.turns.forEach(match.position::play);
        match.version = json.getLong("version");
        match.lastUse = lastUse;
        return match;
    }

    private static String[] strings(JSONArray json) {
        return IntStream.range(0, json.length()).mapToObj(i -> json.isNull(i) ? null : json.getString(i)).toArray(String[]::new);
    }

    // ---- Players ----

    /** Take a free seat of an online game. Do nothing if the browser already plays */
    synchronized boolean join(String player, String name) {
        if (isPlayer(player)) {
            return false;
        }
        for (int i = 0; i < seats.length; i++) {
            if (seats[i] == null) {
                seats[i] = player;
                round.names[i] = cleanName(name, i);
                changed();
                return true;
            }
        }
        throw new GameError(409, "seats");
    }

    synchronized List<Integer> seatsOf(String player) {
        return IntStream.range(0, seats.length).filter(i -> player.equals(seats[i])).boxed().toList();
    }

    synchronized boolean isPlayer(String player) {
        return !seatsOf(player).isEmpty();
    }

    int nbSeats() {
        return seats.length;
    }

    synchronized boolean isTaken(int seat) {
        return seats[seat] != null;
    }

    synchronized boolean isComputerTurn() {
        return !isFinished() && COMPUTER.equals(seats[position.current()]);
    }

    synchronized boolean isFinished() {
        return position.winner() != -1;
    }

    synchronized Instant lastUse() {
        return lastUse;
    }

    synchronized long version() {
        return version;
    }

    private int missing() {
        return (int) IntStream.range(0, seats.length).filter(i -> seats[i] == null).count();
    }

    // ---- Turns. The rules are the ones of the engine ----

    synchronized void move(String player, int x, int y) {
        checkTurn(player);
        play(Turn.move(x, y), "move");
    }

    synchronized void placeFence(String player, String o, int x, int y) {
        checkTurn(player);
        if (!"h".equals(o) && !"v".equals(o)) {
            throw new GameError(400, "unreadable");
        }
        if (position.pawn(position.current()).getAvailableFences() == 0) {
            throw new GameError(422, "no-fence");
        }
        play(Turn.fence(o, x, y), "fence");
    }

    /** A turn is only skipped by a player who can't move */
    synchronized void skip(String player) {
        checkTurn(player);
        play(Turn.of(Turn.Type.SKIP), "skip");
    }

    private void play(Turn turn, String error) {
        if (round.turns.size() >= MAX_TURNS) {
            throw new GameError(409, "too-long");
        }
        if (!position.play(turn)) {
            throw new GameError(422, error);
        }
        round.turns.add(turn);
        idleTurns = turn.type() == Turn.Type.TIMEOUT ? idleTurns + 1 : 0;
        changed();
    }

    /** Play again with the same players. The next one starts */
    synchronized void rematch(String player) {
        if (!isPlayer(player)) {
            throw new GameError(403, "watcher");
        }
        if (!isFinished()) {
            throw new GameError(409, "unfinished");
        }
        past.add(round);
        if (past.size() > MAX_PAST_ROUNDS) {
            past.removeFirst();
        }
        round = new Round(round.number + 1, null, round.names.clone(), new ArrayList<>());
        nextSeats();
        position = round.startPosition();
        changed();
    }

    /** Everybody takes the seat of the player before, with their name */
    private void nextSeats() {
        String seat = seats[0];
        String name = round.names[0];
        for (int i = 1; i < seats.length; i++) {
            seats[i - 1] = seats[i];
            round.names[i - 1] = round.names[i];
        }
        seats[seats.length - 1] = seat;
        round.names[seats.length - 1] = name;
    }

    private void checkTurn(String player) {
        if (!isPlayer(player)) {
            throw new GameError(403, "watcher");
        }
        if (isFinished()) {
            throw new GameError(409, "finished");
        }
        if (missing() > 0) {
            throw new GameError(409, "waiting");
        }
        if (!player.equals(seats[position.current()])) {
            throw new GameError(409, "not-your-turn");
        }
    }

    private void changed() {
        version++;
        lastUse = Instant.now();
        deadline = null;
    }

    // ---- Computer ----

    /** Find the action of the computer on a copy, without keeping the game locked */
    ComputerPlayer.Action think(ComputerPlayer computer) {
        try {
            Position copy = new Position(positionSave());
            return computer.choose(copy.board(), copy.current());
        } catch (SaveFileFormatInvalidException | IncorrectPawnIndexException e) {
            throw new IllegalStateException(e);
        }
    }

    private synchronized String positionSave() {
        return position.save().toString();
    }

    /** Play the action of the computer, unless the game changed while it was thinking */
    synchronized boolean playComputer(ComputerPlayer.Action action, long expectedVersion) {
        if (version != expectedVersion || !isComputerTurn()) {
            return false;
        }
        if (action.move() != null) {
            play(Turn.move(action.move().getX(), action.move().getY()), "move");
        } else if (action.fence() != null) {
            var fence = Position.fence(action.fence());
            play(Turn.fence(fence.o(), fence.x(), fence.y()), "fence");
        } else {
            play(Turn.of(Turn.Type.SKIP), "skip");
        }
        return true;
    }

    // ---- Timer ----

    /**
     * Start the timer of the current turn, if this game has one and if it doesn't run yet
     *
     * @return Time when the turn is lost, or null
     */
    synchronized Instant startClock(Duration margin) {
        boolean runs = seconds > 0 && !isFinished() && missing() == 0 && !isComputerTurn() && idleTurns < MAX_IDLE_ROUNDS * seats.length;
        if (!runs || deadline != null) {
            return null;
        }
        deadline = Instant.now().plusSeconds(seconds).plus(margin);
        return deadline;
    }

    synchronized void stopClock() {
        deadline = null;
    }

    /** The current player was too slow. Nothing happens if they played in the meantime */
    synchronized boolean timeout(long expectedVersion, Instant expectedDeadline) {
        if (version != expectedVersion || !expectedDeadline.equals(deadline) || round.turns.size() >= MAX_TURNS) {
            return false;
        }
        play(Turn.of(Turn.Type.TIMEOUT), "skip");
        return true;
    }

    // ---- What the browsers see ----

    synchronized GameView view(String player, List<Integer> away) {
        List<Integer> you = seatsOf(player);
        boolean canPlay = missing() == 0 && !isFinished() && you.contains(position.current());
        Long remaining = deadline == null ? null : Math.clamp(Duration.between(Instant.now(), deadline).toMillis(), 0, seconds * 1000L);
        return new GameView(id, mode, levelName(), seconds, remaining, version, round.number, position.board().getNbCols(), position.board().getNbRows(),
                position.current(), position.winner(), you, missing(), away,
                lastTurns(), position.pawns(round.names), position.fences(),
                canPlay ? position.moves() : List.of(), canPlay ? position.spots() : List.of());
    }

    /** The players play one after the other, so the pawn of each turn is found from the current one */
    private List<GameView.LastTurn> lastTurns() {
        int nbTurns = round.turns.size();
        int next = position.current() + (isFinished() ? 1 : 0);
        List<GameView.LastTurn> last = new ArrayList<>();
        for (int i = Math.max(0, nbTurns - NB_LAST_TURNS); i < nbTurns; i++) {
            last.add(new GameView.LastTurn(Math.floorMod(next - (nbTurns - i), seats.length), round.turns.get(i)));
        }
        return last;
    }

    /** Every position of a finished game */
    synchronized GameView.Replay replay(int number) {
        Round wanted = number == round.number ? round : past.stream().filter(r -> r.number == number).findFirst().orElse(null);
        if (wanted == null) {
            throw new GameError(404, "gone");
        }
        if (wanted == round && !isFinished()) {
            throw new GameError(409, "unfinished");
        }
        Position replayed = wanted.startPosition();
        List<Step> steps = new ArrayList<>();
        steps.add(step(null, replayed, wanted));
        for (Turn turn : wanted.turns) {
            replayed.play(turn);
            steps.add(step(turn, replayed, wanted));
        }
        return new GameView.Replay(id, mode, levelName(), number, replayed.board().getNbCols(), replayed.board().getNbRows(), steps);
    }

    private static Step step(Turn turn, Position position, Round round) {
        return new Step(turn, position.current(), position.winner(), position.pawns(round.names), position.fences());
    }

    /** File for the player. The desktop game can load it too */
    synchronized String save() {
        JSONArray names = new JSONArray();
        for (String name : round.names) {
            names.put(name == null ? "" : name);
        }
        JSONObject web = new JSONObject().put("names", names).put("seconds", seconds);
        if (mode == Mode.CPU) {
            web.put("level", level.name()).put("computer", COMPUTER.equals(seats[0]) ? 0 : 1);
        }
        return position.save().put("web", web).toString(2);
    }

    private String levelName() {
        return level == null ? null : level.name().toLowerCase();
    }
}
