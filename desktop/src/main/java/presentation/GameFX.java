package presentation;

import abstraction.*;
import javafx.beans.property.BooleanProperty;
import javafx.beans.property.SimpleBooleanProperty;
import java.util.HashMap;

/*
 * Importing java classes needed for the GameFX class
 * 
 * Importing classes from the java.util package
 */

/*
 * Importing javafx classes needed for the CYPathFX class
 */

import javafx.beans.property.SimpleStringProperty;
import javafx.beans.property.StringProperty;

/**
 * Current game launched in window mode with JavaFX
 * 
 * @author BARRE Romain, ETRILLARD Yann, GARCIA-MEGEVAND Thibault, KUSMIDER David, MENEUST Robin
 */

@SuppressWarnings("deprecation")
public class GameFX extends GameAbstract {
    /**
     * The StringProperty representing the current action.
     */
    private StringProperty action;

    /**
     * The BooleanProperty indicating if it is the end of the game.
     */
    private BooleanProperty isEndGame;

   /**
	 * Create a GameFX object by giving all of its attributes
	 * @param players Array of the players
	 * @param nbMaxTotalFences Maximum number of fences that can be placed in total
	 * @param nbRows Number of rows of the board
	 * @param nbCols Number of columns of the board
     * @param playersPawnIndex Player associated to each pawn index associated
     * @param fenceLength Length of the fences
	 * @throws InvalidNumberOfPlayersException If the number of players is incorrect
	 * @throws PlayersPawnMapInvalidException If all players aren't associated to a pawn
	 * @throws InvalidBoardSizeException If the board size is incorrect (too small)
	 * @throws InvalidFenceLengthException If the fence length is incorrect (negative, equals to 0 or too large for the board)
	 */

    public GameFX(Player[] players, int nbMaxTotalFences, int nbRows, int nbCols, HashMap<Integer,Player> playersPawnIndex, int fenceLength) throws InvalidNumberOfPlayersException, PlayersPawnMapInvalidException, InvalidBoardSizeException, InvalidFenceLengthException  {
        super(players, nbMaxTotalFences, nbRows, nbCols, playersPawnIndex, fenceLength);
        this.action = new SimpleStringProperty("Place fence");
        this.isEndGame = new SimpleBooleanProperty(false);
    }

	/**
	 * Create a GameFX object by giving all of its attributes
	 * @param players Array of the players
	 * @param nbMaxTotalFences Maximum number of fences that can be placed in total
	 * @param nbRows Number of rows of the board
	 * @param nbCols Number of columns of the board
	 * @param playersPawnIndex Player associated to each pawn index associated
	 * @param pawns Table of pawns to be assigned for every player
	 * @param currentPlayerIndex Set the player ready to be played
     * @param fenceLength Length of the fences
	 * @throws InvalidNumberOfPlayersException If the number of players is incorrect
	 * @throws PlayersPawnMapInvalidException If all players aren't associated to a pawn
	 * @throws InvalidBoardSizeException If the board size is incorrect (too small)
	 * @throws InvalidFenceLengthException If the fence length is incorrect (negative, equals to 0 or too large for the board)
	 */
    public GameFX(Player[] players, int nbMaxTotalFences, int nbRows, int nbCols, HashMap<Integer,Player> playersPawnIndex, Pawn[] pawns, int currentPlayerIndex, int fenceLength) throws InvalidNumberOfPlayersException, PlayersPawnMapInvalidException, InvalidBoardSizeException, InvalidFenceLengthException  {
        super(players, nbMaxTotalFences, nbRows, nbCols, playersPawnIndex, pawns, currentPlayerIndex, fenceLength);
        this.action = new SimpleStringProperty("Place fence");
        this.isEndGame = new SimpleBooleanProperty(false);
    }

    /**
	 * Get a string that corresponds to a type of action to perform
	 *
	 * @return Action : a string property
	 */

    public StringProperty getAction() {
        return this.action;
    }

    /**
	 * Set a type of action to perform
	 * 
	 * @param a String that corresponds to a type of action (move,...)
	 */

	public void setAction(String a){
		this.action.set(a);
	}

	/**
	 * Get the value if it's the end of a game
	 * @return True if the game ended, false otherwise
	 */
	public BooleanProperty getIsEndGame(){
		return this.isEndGame;
	}


	/**
	 * Set the end of the game
	 * @param endGame True if the game ended, false otherwise
	 */
	public void setIsEndGame(BooleanProperty endGame){
		this.isEndGame = endGame;
	}

    /**
     * Launch the game: announce the first turn. Then the interface calls nextTurn after each action
     */
    @Override
    public void launch() {
        announceTurn();
    }

    /**
     * End the turn of the current player. If there is a winner the game ends, otherwise the next player is announced
     */
    public void nextTurn() {
        this.getBoard().clearCurrentPossibleMoves();
        if(this.getBoard().getWinner() != -1) {
            this.getIsEndGame().set(true);
        } else {
            this.endPlayerTurn();
            announceTurn();
        }
    }

    /**
     * Tell the observers and the terminal who the current player is
     */
    private void announceTurn() {
        this.getBoard().displayBoard(DisplayType.NO_COORD);
        System.out.println("Turn of player: " + this.getCurrentPlayer());
        this.setChanged();
        this.notifyObservers(this.getCurrentPawnIndex());
    }
}
