package abstraction;

import java.util.HashMap;

/**
 * Game without interface, used by the tests
 */
class TestGame extends GameAbstract {

    TestGame(Player[] players, int nbMaxTotalFences, int nbRows, int nbCols, HashMap<Integer, Player> pawns, int fenceLength) throws Exception {
        super(players, nbMaxTotalFences, nbRows, nbCols, pawns, fenceLength);
    }

    TestGame(Player[] players, int nbMaxTotalFences, int nbRows, int nbCols, HashMap<Integer, Player> playersPawnIndex, Pawn[] pawns,
            int currentPawnIndex, int fenceLength) throws Exception {
        super(players, nbMaxTotalFences, nbRows, nbCols, playersPawnIndex, pawns, currentPawnIndex, fenceLength);
    }

    @Override
    public void launch() {
    }
}
