package abstraction;

/*
 * Importing java classes needed for the SaveDataInJSONFile class
 * 
 * Importing classes from the java.util package
 */

import java.util.ArrayList;
import java.util.regex.Pattern;
import java.io.File;
import java.io.FileNotFoundException;

/*
 * Importing classes from the java.io package
 * 
 * It provides input/output functionality for read and write data operations.
 */

import java.io.FileReader;
import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.nio.file.Paths;

/*
 * Importing classes from the org.json package
 */

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * This class stores the elements of the current part in a .json file
 * 
 * @author BARRE Romain, ETRILLARD Yann, GARCIA-MEGEVAND Thibault, KUSMIDER David, MENEUST Robin
 */

public class LoadDataFromJSONFile {
	/**
	 * Maximal size of a save file in bytes. The largest valid game is far smaller
	 */
	private static final long MAX_FILE_SIZE = 100_000;
	/**
	 * Number of rows
	 */
	private int rows;
	/**
	 * Number of columns
	 */
	private int columns;
	/**
	 * Maximal number of fence available
	 */
	private int maxNbFences;
	/**
	 * List of fences to placed on the board
	 */
	private ArrayList<Fence> listFences;
	/**
	 * Table of pawns to placed on the board
	 */
	private Pawn[] pawns;
	/**
	 * Index of current pawn playing
	 */
	private int currentPawnIndex;
	
	/**
	 * Create a constructor that retrieves the elements that make up a backup file of a part of CY-PATH
	 */

	public LoadDataFromJSONFile() {
		this.rows = 0;
		this.columns = 0;
		this.listFences = null;
		this.maxNbFences = 0;
		this.pawns = null;
		this.currentPawnIndex = 0;
	}

	/**
	 * Get the number of rows
	 *
	 * @return Number of rows
	 */

	public int getRows() {
		return rows;
	}

	/**
	 * Get the number of columns
	 *
	 * @return Number of columns
	 */

	public int getColumns() {
		return columns;
	}

	/**
	 * Get the number of maximum fence
	 *
	 * @return Number of maximum fence
	 */

	public int getMaxNbFences() {
		return maxNbFences;
	}

	/**
	 * Get the list of every fence placed
	 *
	 * @return list of every fence placed
	 */

	public ArrayList<Fence> getListFences() {
		return listFences;
	}

	/**
	 * Get the table of pawns
	 *
	 * @return Table of pawns
	 */

	public Pawn[] getPawns() {
		return pawns;
	}

	/**
	 * Get the current index of the pawn playing
	 *
	 * @return Current index of the pawn playing
	 */

	public int getCurrentPawnIndex() {
		return currentPawnIndex;
	}

	/**
	 * Checks if the backup file name entered by the user is correct
	 * 
	 * @param fileName Name of the file
	 * @return True if the save's name file contains only letters, numbers, the _, the - and the . else false
	 */

	public static boolean isFileNameValid(String fileName) {
		// Using a regular expression to check the characters of the file name.
		String pattern = "^[a-zA-Z0-9_.-]+$";
		return Pattern.matches(pattern, fileName);
	}
 
	/**
	 * It provides the name of the load file
	 * 
	 * @param filePath The path of the save file you want loaded
	 * @return The save's name file without extension or the empty string if the save's name file is incorrect
	 */
 
	public static String extractFileNameWithoutExtension(String filePath) {
		Path path = Paths.get(filePath);
		String fileName = path.getFileName().toString();
		int dotIndex = fileName.lastIndexOf(".json");
		if (dotIndex > 0) {
			return fileName.substring(0, dotIndex);
		} else {
			return "";
		}
	}

	/**
	 * Get an object from a JSON object
	 * 
	 * @param obj JSON object
	 * @param key Key of the value got from obj
	 * @return JSON object at the given key
	 * @throws SaveFileFormatInvalidException If the format of the file is incorrect
	 */

	public static JSONObject getJSONObjectFromJSON(JSONObject obj, String key) throws SaveFileFormatInvalidException {
		if(obj.opt(key) instanceof JSONObject)
			return (JSONObject) obj.opt(key);
		throw new SaveFileFormatInvalidException();
	}

	/**
	 * Get an object from a JSON object and cast it to an int if it is one
	 * 
	 * @param obj JSON object
	 * @param key Key of the value got from obj
	 * @param minValue Minimum value of the integer associated to the key
	 * @return Value in the JSON object at the given key
	 * @throws SaveFileFormatInvalidException If the format of the file is incorrect
	 */

	public static int getIntegerFromJSON(JSONObject obj, String key, int minValue) throws SaveFileFormatInvalidException {
		if(obj.opt(key) instanceof Integer) {
			int value = (Integer) obj.opt(key);
			if(value >= minValue)
				return value;
		}
		throw new SaveFileFormatInvalidException();
	}

	/**
	 * Get an object from a JSON object and cast it to a String if it is one
	 * 
	 * @param obj JSON object
	 * @param key Key of the value got from obj
	 * @return Value in the JSON object at the given key
	 * @throws SaveFileFormatInvalidException If the format of the file is incorrect
	 */

	public static String getStringFromJSON(JSONObject obj, String key) throws SaveFileFormatInvalidException {
		if(obj.opt(key) instanceof String)
			return (String) obj.opt(key);
		throw new SaveFileFormatInvalidException();
	}

	/**
	 * Load the save file and check its content.
	 * The file can be edited by hand, so nothing in it is trusted
	 * 
	 * @param filePath Path of the save file
	 * @throws FileNotFoundException If the file doesn't exist
	 * @throws IOException If the file can't be read
	 * @throws FileNameException If the file name is incorrect
	 * @throws SaveFileFormatInvalidException If the content isn't a valid game
	 */

	public void load(String filePath) throws FileNotFoundException, IOException, FileNameException, SaveFileFormatInvalidException {
		File file = new File(filePath);

		if (!file.isFile()) {
			throw new FileNotFoundException("The file doesn't exist");
		}

		if(!isFileNameValid(extractFileNameWithoutExtension(filePath))) {
			throw new FileNameException();
		}

		if(file.length() > MAX_FILE_SIZE) {
			throw new SaveFileFormatInvalidException();
		}

		try (Reader reader = new FileReader(file, StandardCharsets.UTF_8)) {
			read(reader);
		}
	}

	/**
	 * Read a game, wherever it comes from, and check its content.
	 * It can be written by hand, so nothing in it is trusted
	 * 
	 * @param reader Text of the save
	 * @throws SaveFileFormatInvalidException If the content isn't a valid game
	 */

	public void read(Reader reader) throws SaveFileFormatInvalidException {
		try {
			JSONObject gameObjects = new JSONObject(new JSONTokener(reader));

			this.setRows(getIntegerFromJSON(gameObjects, "rows", 2));
			this.setColumns(getIntegerFromJSON(gameObjects, "columns", 2));
			this.setMaxNbFences(getIntegerFromJSON(gameObjects, "maxNbFences", 0));
			this.setCurrentPawnIndex(getIntegerFromJSON(gameObjects, "currentPawnIndex", 0));

			this.setListFences(new ArrayList<Fence>());
			for(JSONObject fenceJSON : getListFromJSON(gameObjects, "listFences")) {
				Orientation orientation = Orientation.valueOf(getStringFromJSON(fenceJSON, "orientation"));
				this.getListFences().add(new Fence(orientation, getPointFromJSON(fenceJSON, "start"), getPointFromJSON(fenceJSON, "end")));
			}

			ArrayList<JSONObject> listPawnsJSON = getListFromJSON(gameObjects, "listPawns");
			this.setPawns(new Pawn[listPawnsJSON.size()]);
			for(int i=0; i<listPawnsJSON.size(); i++) {
				JSONObject pawnJSON = listPawnsJSON.get(i);
				this.setPawn(i, new Pawn(
					getIntegerFromJSON(pawnJSON, "id", 0),
					Side.valueOf(getStringFromJSON(pawnJSON, "startingSide")),
					ColorPawn.valueOf(getStringFromJSON(pawnJSON, "color")),
					getPointFromJSON(pawnJSON, "pos"),
					getIntegerFromJSON(pawnJSON, "nbRemainingFences", 0)));
			}
		} catch (JSONException | IllegalArgumentException e) {
			// It isn't JSON, or a side, a color or an orientation doesn't exist
			throw new SaveFileFormatInvalidException();
		}

		checkPawns();
	}

	/**
	 * Check that the pawns describe a game in progress.
	 * The fences are checked by the board, when they are put back on it
	 * 
	 * @throws SaveFileFormatInvalidException If the number of pawns, or the data of one of them, is incorrect
	 */

	private void checkPawns() throws SaveFileFormatInvalidException {
		int nbPawns = this.pawns.length;
		boolean valid = (nbPawns == 2 || nbPawns == 4) && this.currentPawnIndex < nbPawns;

		for(int i=0; valid && i<nbPawns; i++) {
			Pawn pawn = this.pawns[i];
			Point pos = pawn.getPosition();
			valid = pawn.getId() == i
				&& pawn.getStartingSide() == Side.values()[i]
				&& pawn.getColor() == ColorPawn.values()[i]
				&& pawn.getAvailableFences() <= this.maxNbFences
				&& pos.getX() < this.columns && pos.getY() < this.rows
				&& !isOnGoal(pawn);
			for(int j=0; valid && j<i; j++) {
				valid = !this.pawns[j].getPosition().equals(pos);
			}
		}

		if(!valid) {
			throw new SaveFileFormatInvalidException();
		}
	}

	/**
	 * Check if a pawn has already reached the side that makes it win
	 * 
	 * @param pawn Pawn checked
	 * @return Boolean value equals to true if the pawn is on its goal
	 */

	private boolean isOnGoal(Pawn pawn) {
		switch(pawn.getStartingSide()) {
			case BOTTOM: return pawn.getPosition().getY() == 0;
			case TOP: return pawn.getPosition().getY() == this.rows - 1;
			case LEFT: return pawn.getPosition().getX() == this.columns - 1;
			default: return pawn.getPosition().getX() == 0;
		}
	}

	/**
	 * Get a list of JSON objects associated to a key
	 * 
	 * @param obj JSON object read
	 * @param key Key of the list
	 * @return List of the JSON objects
	 * @throws SaveFileFormatInvalidException If it isn't a list, or if one of its elements isn't an object
	 */

	private static ArrayList<JSONObject> getListFromJSON(JSONObject obj, String key) throws SaveFileFormatInvalidException {
		if(!(obj.opt(key) instanceof JSONArray)) {
			throw new SaveFileFormatInvalidException();
		}
		ArrayList<JSONObject> list = new ArrayList<JSONObject>();
		for(Object element : (JSONArray) obj.opt(key)) {
			if(!(element instanceof JSONObject)) {
				throw new SaveFileFormatInvalidException();
			}
			list.add((JSONObject) element);
		}
		return list;
	}

	/**
	 * Get a point associated to a key
	 * 
	 * @param obj JSON object read
	 * @param key Key of the point
	 * @return Point with positive coordinates
	 * @throws SaveFileFormatInvalidException If a coordinate is missing or negative
	 */

	private static Point getPointFromJSON(JSONObject obj, String key) throws SaveFileFormatInvalidException {
		JSONObject point = getJSONObjectFromJSON(obj, key);
		return new Point(getIntegerFromJSON(point, "x", 0), getIntegerFromJSON(point, "y", 0));
	}

	/**
	 * Set the number of rows
	 * @param rows Number of rows
	 */
	public void setRows(int rows) {
		this.rows = rows;
	}

	/**
	 * Set the number of columns
	 * @param columns Number of columns
	 */
	public void setColumns(int columns) {
		this.columns = columns;
	}

	/**
	 * Set the maximal number of fences
	 * @param maxNbFences Maximal number of fences
	 */
	public void setMaxNbFences(int maxNbFences) {
		this.maxNbFences = maxNbFences;
	}

	/**
	 * Set the list of fences
	 * @param listFences List of fences
	 */
	public void setListFences(ArrayList<Fence> listFences) {
		this.listFences = listFences;
	}

	/**
	 * Set the index of the pawn being played
	 * @param currentPawnIndex Index of the pawn being played
	 */
	public void setCurrentPawnIndex(int currentPawnIndex) {
		this.currentPawnIndex = currentPawnIndex;
	}

	/**
	 * Set the table of pawns
	 * @param pawns Table of pawns
	 */
	public void setPawns(Pawn[] pawns) {
		this.pawns = pawns;
	}

	/**
	 * Get a pawn from the tables of pawns
	 * @param index Index of the pawn
	 * @return Pawn selected by the index
	 */
	public Pawn getPawn(int index){
		return this.pawns[index];
	}

	/**
	 * Set the pawn in the table of pawns with its index
	 * @param index Index of the pawn wanted to be set
	 * @param pawn Pawn wanting to be placed in the table
	 */
	public void setPawn(int index, Pawn pawn){
		this.pawns[index] = pawn;
	}
}
