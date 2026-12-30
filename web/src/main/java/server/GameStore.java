package server;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Games in the database
 */
@Repository
class GameStore {
    private final JdbcClient db;

    GameStore(JdbcClient db) {
        this.db = db;
    }

    /** Write the game. The lock keeps two changes in their order */
    void save(Match match) {
        synchronized (match) {
            db.sql("merge into game (id, content, last_use) key (id) values (?, ?, ?)")
                    .params(match.id, match.toJSON(), time(match.lastUse())).update();
        }
    }

    Optional<Match> find(String id) {
        return db.sql("select content, last_use from game where id = ?").param(id)
                .query((row, i) -> Match.fromJSON(id, row.getString("content"), row.getObject("last_use", OffsetDateTime.class).toInstant())).optional();
    }

    int count() {
        return db.sql("select count(*) from game").query(Integer.class).single();
    }

    int deleteOlderThan(Instant limit) {
        return db.sql("delete from game where last_use < ?").param(time(limit)).update();
    }

    private static OffsetDateTime time(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
