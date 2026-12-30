package server;

import org.json.JSONArray;

/**
 * What a player did. A game is the list of its turns, so they are all it takes to store it or to show it again
 *
 * @param type What happened
 * @param o Orientation of the fence, or null
 */
public record Turn(Type type, String o, int x, int y) {
    /** Kinds of turns. A player who can't move skips, and a player who is too slow loses the turn */
    public enum Type { MOVE, FENCE, SKIP, TIMEOUT }

    static Turn move(int x, int y) {
        return new Turn(Type.MOVE, null, x, y);
    }

    static Turn fence(String o, int x, int y) {
        return new Turn(Type.FENCE, o, x, y);
    }

    static Turn of(Type type) {
        return new Turn(type, null, 0, 0);
    }

    JSONArray toJSON() {
        return new JSONArray().put(type.name()).put(o == null ? "" : o).put(x).put(y);
    }

    static Turn fromJSON(JSONArray json) {
        String o = json.getString(1);
        return new Turn(Type.valueOf(json.getString(0)), o.isEmpty() ? null : o, json.getInt(2), json.getInt(3));
    }
}
