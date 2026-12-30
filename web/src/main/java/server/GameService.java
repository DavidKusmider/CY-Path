package server;

import java.io.IOException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import abstraction.ComputerPlayer;
import abstraction.SaveFileFormatInvalidException;
import jakarta.annotation.PreDestroy;

/**
 * Keeps the games in memory, sends each change to the browsers that watch them, and plays for the computer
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
    private final GameSettings settings;

    GameService(GameSettings settings) {
        this.settings = settings;
    }

    Match create(Mode mode, ComputerPlayer.Level level, String player) {
        return add(new Match(newCode(), mode, mode == Mode.CPU ? (level == null ? ComputerPlayer.Level.NORMAL : level) : null, player));
    }

    Match load(String save, String player) {
        try {
            return add(Match.fromSave(newCode(), save, player));
        } catch (SaveFileFormatInvalidException e) {
            throw new GameError(422, "This file isn't a CY Path save, or it was changed. Your current game is still here.");
        }
    }

    Match get(String id) {
        Match match = matches.get(id);
        if (match == null) {
            throw new GameError(404, "This game doesn't exist any more. Start a new one from the main menu.");
        }
        return match;
    }

    /** Tell every browser that the game changed, then let the computer play if it's its turn */
    void changed(Match match) {
        for (Watcher watcher : watchers.getOrDefault(match.id, List.of())) {
            // Each browser has its own thread, so a slow one doesn't delay the others
            Thread.startVirtualThread(() -> send(match, watcher));
        }
        if (match.isComputerTurn()) {
            Thread.startVirtualThread(() -> playComputer(match));
        }
    }

    private void playComputer(Match match) {
        long version = match.version();
        try {
            Thread.sleep(settings.computerDelay());
            match.playComputer(match.think(new ComputerPlayer(match.level, new Random())), version);
            changed(match);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException e) {
            LOG.error("The computer couldn't play", e);
        }
    }

    GameView view(Match match, String player) {
        return match.view(player, isOtherAway(match, player));
    }

    private boolean isOtherAway(Match match, String player) {
        return match.mode == Mode.NET
                && watchers.getOrDefault(match.id, List.of()).stream().noneMatch(w -> !w.player.equals(player) && match.isPlayer(w.player));
    }

    /** Open a stream of server-sent events: the browser receives the game now, then at each change */
    SseEmitter watch(Match match, String player) {
        SseEmitter emitter = new SseEmitter(0L);
        Watcher watcher = new Watcher(player, emitter);
        watchers.computeIfAbsent(match.id, k -> new CopyOnWriteArrayList<>()).add(watcher);
        emitter.onCompletion(() -> leave(match, watcher));
        emitter.onError(e -> leave(match, watcher));
        // The other player learns that this one is here
        if (match.mode == Mode.NET) {
            changed(match);
        } else {
            send(match, watcher);
        }
        return emitter;
    }

    private void leave(Match match, Watcher watcher) {
        List<Watcher> list = watchers.get(match.id);
        if (list != null && list.remove(watcher) && match.mode == Mode.NET) {
            changed(match);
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

    @Scheduled(fixedRate = 60_000)
    void removeOldGames() {
        Instant limit = Instant.now().minus(settings.gameLifetime());
        matches.values().stream().filter(match -> match.lastUse().isBefore(limit)).toList().forEach(match -> {
            matches.remove(match.id);
            List<Watcher> list = watchers.remove(match.id);
            if (list != null) {
                list.forEach(w -> w.emitter.complete());
            }
        });
    }

    /** An open stream would hold the server for the whole graceful shutdown */
    @PreDestroy
    void close() {
        watchers.values().forEach(list -> list.forEach(w -> w.emitter.complete()));
    }

    private Match add(Match match) {
        if (matches.size() >= settings.maxGames()) {
            throw new GameError(503, "The server is full. Try again in a few minutes.");
        }
        matches.put(match.id, match);
        if (match.isComputerTurn()) {
            changed(match);
        }
        return match;
    }

    private String newCode() {
        String code;
        do {
            StringBuilder builder = new StringBuilder();
            for (int i = 0; i < CODE_LENGTH; i++) {
                builder.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
            }
            code = builder.toString();
        } while (matches.containsKey(code));
        return code;
    }
}
