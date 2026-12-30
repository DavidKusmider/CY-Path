package server;

import java.io.IOException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.IntStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import abstraction.ComputerPlayer;
import abstraction.SaveFileFormatInvalidException;
import jakarta.annotation.PreDestroy;

/**
 * Runs the games: sends each change to the browsers that watch them, plays for the computer, and watches the timers.
 * The games in use are in memory, and every change is also written in the database
 */
@Service
class GameService {
    private static final Logger LOG = LoggerFactory.getLogger(GameService.class);
    /** No letter or digit that looks like another one: a code can be read aloud */
    private static final String ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
    private static final int CODE_LENGTH = 10;

    private static class Watcher {
        final String player;
        final SseEmitter emitter;

        Watcher(String player, SseEmitter emitter) {
            this.player = player;
            this.emitter = emitter;
        }
    }

    private final Map<String, Match> matches = new ConcurrentHashMap<>();
    private final Map<String, List<Watcher>> watchers = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final GameStore store;
    private final TaskScheduler scheduler;
    private final GameSettings settings;

    GameService(GameStore store, TaskScheduler scheduler, GameSettings settings) {
        this.store = store;
        this.scheduler = scheduler;
        this.settings = settings;
    }

    // ---- Games ----

    Match create(Mode mode, ComputerPlayer.Level level, int nbPlayers, int seconds, List<String> names, String player) {
        return add(Match.create(newCode(), mode, level, nbPlayers, seconds, names, player));
    }

    Match load(String save, String player) {
        try {
            return add(Match.fromSave(newCode(), save, player));
        } catch (SaveFileFormatInvalidException e) {
            throw new GameError(422, "save");
        }
    }

    private Match add(Match match) {
        if (store.count() >= settings.maxGames()) {
            throw new GameError(503, "server-full");
        }
        matches.put(match.id, match);
        changed(match);
        return match;
    }

    Match get(String id) {
        Match match = matches.get(id);
        return match != null ? match : read(id);
    }

    /** Take a game back from the database, once even if two browsers ask for it */
    private synchronized Match read(String id) {
        Match match = matches.get(id);
        if (match == null) {
            match = store.find(id).orElseThrow(() -> new GameError(404, "gone"));
            matches.put(id, match);
            letComputerPlay(match);
        }
        return match;
    }

    /** Store a change, tell every browser, then let the computer or the timer act */
    void changed(Match match) {
        store.save(match);
        startClock(match);
        broadcast(match);
        letComputerPlay(match);
    }

    private void letComputerPlay(Match match) {
        if (match.isComputerTurn()) {
            Thread.startVirtualThread(() -> playComputer(match));
        }
    }

    private void playComputer(Match match) {
        long version = match.version();
        try {
            Thread.sleep(settings.computerDelay());
            if (match.playComputer(match.think(new ComputerPlayer(match.level, new Random())), version)) {
                changed(match);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException e) {
            LOG.error("The computer couldn't play", e);
        }
    }

    // ---- Timer. It only runs while somebody watches the game ----

    private void startClock(Match match) {
        if (watchersOf(match).isEmpty()) {
            return;
        }
        Instant deadline = match.startClock(settings.clockMargin());
        if (deadline != null) {
            long version = match.version();
            scheduler.schedule(() -> {
                if (match.timeout(version, deadline)) {
                    changed(match);
                }
            }, deadline);
        }
    }

    // ---- Browsers ----

    GameView view(Match match, String player) {
        return match.view(player, away(match));
    }

    private List<Watcher> watchersOf(Match match) {
        return watchers.getOrDefault(match.id, List.of());
    }

    /** Players of an online game who have a seat, but no open page */
    private List<Integer> away(Match match) {
        if (match.mode != Mode.NET) {
            return List.of();
        }
        List<Integer> here = watchersOf(match).stream().flatMap(w -> match.seatsOf(w.player).stream()).toList();
        return IntStream.range(0, match.nbSeats()).filter(i -> match.isTaken(i) && !here.contains(i)).boxed().toList();
    }

    /** Open a stream of server-sent events: the browser receives the game now, then at each change */
    SseEmitter watch(Match match, String player) {
        SseEmitter emitter = new SseEmitter(0L);
        Watcher watcher = new Watcher(player, emitter);
        watchers.computeIfAbsent(match.id, k -> new CopyOnWriteArrayList<>()).add(watcher);
        emitter.onCompletion(() -> leave(match, watcher));
        emitter.onError(e -> leave(match, watcher));
        startClock(match);
        // The other players learn that this one is here
        broadcast(match);
        return emitter;
    }

    private void leave(Match match, Watcher watcher) {
        List<Watcher> list = watchers.get(match.id);
        if (list != null && list.remove(watcher)) {
            if (list.isEmpty()) {
                match.stopClock();
            } else if (match.mode == Mode.NET) {
                broadcast(match);
            }
        }
    }

    private void broadcast(Match match) {
        for (Watcher watcher : watchersOf(match)) {
            // Each browser has its own thread, so a slow one doesn't delay the others
            Thread.startVirtualThread(() -> send(match, watcher));
        }
    }

    private void send(Match match, Watcher watcher) {
        try {
            // One message at a time, so that the last one sent always has the last state
            synchronized (watcher) {
                watcher.emitter.send(SseEmitter.event().name("game").data(view(match, watcher.player)));
            }
        } catch (IOException | IllegalStateException e) {
            leave(match, watcher);
        }
    }

    /** A closed browser is only noticed when something is sent to it. It also keeps the proxies from closing the stream */
    @Scheduled(fixedRate = 5_000)
    void heartbeat() {
        watchers.forEach((id, list) -> {
            Match match = matches.get(id);
            for (Watcher watcher : list) {
                Thread.startVirtualThread(() -> {
                    try {
                        watcher.emitter.send(SseEmitter.event().comment("still here"));
                    } catch (IOException | IllegalStateException e) {
                        if (match != null) {
                            leave(match, watcher);
                        }
                    }
                });
            }
        });
    }

    // ---- Cleaning ----

    @Scheduled(fixedRate = 60_000)
    void clean() {
        Instant old = Instant.now().minus(settings.gameLifetime());
        Instant unused = Instant.now().minus(settings.memoryLifetime());
        store.deleteOlderThan(old);
        matches.values().removeIf(match -> match.lastUse().isBefore(old)
                || match.lastUse().isBefore(unused) && watchersOf(match).isEmpty());
        watchers.entrySet().removeIf(entry -> {
            if (!matches.containsKey(entry.getKey())) {
                entry.getValue().forEach(w -> w.emitter.complete());
                return true;
            }
            return false;
        });
    }

    /** An open stream would hold the server for the whole graceful shutdown */
    @PreDestroy
    void close() {
        watchers.values().forEach(list -> list.forEach(w -> w.emitter.complete()));
    }

    private String newCode() {
        StringBuilder code = new StringBuilder();
        for (int i = 0; i < CODE_LENGTH; i++) {
            code.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        }
        return code.toString();
    }
}
