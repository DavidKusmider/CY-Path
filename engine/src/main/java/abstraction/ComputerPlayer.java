package abstraction;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

/**
 * Computer that plays a game of two players.
 * It looks a few turns ahead, and it prefers the positions where its own path is short and the path of the other player is long
 */

public class ComputerPlayer {
	/**
	 * Strength of the computer
	 */
	public enum Level {
		/** Looks at its own turn only, and often forgets to use its fences */
		EASY(1),
		/** Looks at the answer of the other player */
		NORMAL(2),
		/** Looks at its next turn too */
		HARD(3);

		private final int depth;

		Level(int depth) {
			this.depth = depth;
		}
	}

	/**
	 * What the computer decides to do: a move, a fence, or nothing if it is blocked
	 * 
	 * @param move New position of the pawn, or null
	 * @param fence Fence to place, or null
	 */
	public record Action(Point move, Fence fence) {}

	/**
	 * Score of a victory. It's larger than any other score
	 */
	private static final int VICTORY = 100_000;

	private final Level level;
	private final Random random;

	/**
	 * Create a computer player
	 * 
	 * @param level Strength of the computer
	 * @param random Source of the choices between actions that are as good as each other
	 */

	public ComputerPlayer(Level level, Random random) {
		this.level = level;
		this.random = random;
	}

	/**
	 * Choose the action of a pawn.
	 * The search plays on the board and takes everything back: use a copy if someone else can read the board
	 * 
	 * @param board Board of a game of two players
	 * @param pawnId Id of the pawn of the computer
	 * @return Best action found
	 * @throws IncorrectPawnIndexException If the pawn index is out of bounds
	 */

	public Action choose(Board board, int pawnId) throws IncorrectPawnIndexException {
		Pawn me = board.getPawn(pawnId);
		Pawn other = board.getPawn(1 - pawnId);
		boolean onlyMoves = level == Level.EASY && random.nextInt(3) > 0;
		List<Action> best = new ArrayList<Action>();
		int bestScore = Integer.MIN_VALUE;

		for(Action action : listActions(board, me, other)) {
			if(onlyMoves && action.fence() != null) {
				continue;
			}
			// The window is one point wider than the best score, so that equal actions are all found
			int score = play(board, me, other, action, level.depth, -VICTORY * 2, bestScore == Integer.MIN_VALUE ? VICTORY * 2 : -(bestScore - 1));
			if(score > bestScore) {
				best.clear();
				bestScore = score;
			}
			if(score == bestScore) {
				best.add(action);
			}
		}
		return best.isEmpty() ? new Action(null, null) : best.get(random.nextInt(best.size()));
	}

	/**
	 * Play an action, evaluate the position, and take the action back
	 */

	private int play(Board board, Pawn me, Pawn other, Action action, int depth, int alpha, int beta) {
		if(action.move() != null) {
			Point before = me.getPosition();
			me.setPosition(action.move());
			int score = -search(board, other, me, depth - 1, alpha, beta);
			me.setPosition(before);
			return score;
		}
		board.addFenceToData(action.fence());
		me.setAvailableFences(me.getAvailableFences() - 1);
		int score = -search(board, other, me, depth - 1, alpha, beta);
		me.setAvailableFences(me.getAvailableFences() + 1);
		board.removeFenceFromData(action.fence());
		return score;
	}

	/**
	 * Negamax search with alpha-beta pruning
	 * 
	 * @return Score of the position for the pawn "me", whose turn it is
	 */

	private int search(Board board, Pawn me, Pawn other, int depth, int alpha, int beta) {
		int otherDistance = board.getDistanceToGoal(other);
		if(otherDistance == 0) {
			// The sooner the victory, the better
			return -VICTORY - depth;
		}
		if(depth == 0) {
			return 10 * (otherDistance - board.getDistanceToGoal(me)) + 3 * (me.getAvailableFences() - other.getAvailableFences()) + 5;
		}
		int best = -VICTORY * 2;
		for(Action action : listActions(board, me, other)) {
			best = Math.max(best, play(board, me, other, action, depth, -beta, -Math.max(alpha, best)));
			if(best >= beta) {
				return best;
			}
		}
		// A blocked player skips its turn
		return best == -VICTORY * 2 ? -search(board, other, me, depth - 1, -beta, -alpha) : best;
	}

	/**
	 * List the actions worth a look: every move, and the fences that cut the shortest path of the other player
	 */

	private List<Action> listActions(Board board, Pawn me, Pawn other) {
		List<Action> actions = new ArrayList<Action>();
		Side goal = me.getStartingSide().getOpposite();
		List<Point> moves = board.listPossibleMoves(me.getPosition());
		moves.sort((a, b) -> Integer.compare(board.getGrid().shortestPath(a, goal).size(), board.getGrid().shortestPath(b, goal).size()));
		for(Point move : moves) {
			actions.add(new Action(move, null));
		}

		if(me.getAvailableFences() > 0) {
			List<Point> path = board.getGrid().shortestPath(other.getPosition(), other.getStartingSide().getOpposite());
			for(int i=1; i<path.size(); i++) {
				for(Fence fence : listCuts(board, path.get(i-1), path.get(i))) {
					if(board.isFencePositionValid(fence)) {
						actions.add(new Action(null, fence));
					}
				}
			}
		}
		return actions;
	}

	/**
	 * List the fences that separate two neighbor cells
	 */

	private static List<Fence> listCuts(Board board, Point a, Point b) {
		int x = Math.max(a.getX(), b.getX());
		int y = Math.max(a.getY(), b.getY());
		List<Fence> cuts = new ArrayList<Fence>();
		for(int i=0; i<board.getFenceLength(); i++) {
			if(a.getX() == b.getX()) {
				cuts.add(new Fence(board.getFenceLength(), Orientation.HORIZONTAL, new Point(x-i, y)));
			} else {
				cuts.add(new Fence(board.getFenceLength(), Orientation.VERTICAL, new Point(x, y-i)));
			}
		}
		Collections.reverse(cuts);
		return cuts;
	}
}
