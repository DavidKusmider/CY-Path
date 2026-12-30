package abstraction;

/*
 * Importing java classes needed for the Grid class
 * 
 * Importing classes from the java.util package
 */

import java.util.Set;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedList;
import java.util.List;


/**
 * Grid using as a data structure an undirected graph using an adjacency list
 * It contains a grid of nbRows x nbCols cells.
 * Each cell is an adjacency list containing all the cells connected to this one.
 * 
 * @author BARRE Romain, ETRILLARD Yann, GARCIA-MEGEVAND Thibault, KUSMIDER David, MENEUST Robin
 */

public class Grid {
	/**
	 * Hashmap of a position associated with its adjacent position
	 */
	private HashMap<Point,HashSet<Point>> adjacencyList;
	/**
	 * Number of rows
	 */
	private int nbRows;
	/**
	 * Number of columns
	 */
	private int nbCols;
	/**
	 * Constructor of the Grid
	 * 
	 * @param nbRows Number of rows in the grid
	 * @param nbCols Number of columns in the grid
	 */

	public Grid(int nbRows, int nbCols) {
		this.nbRows = nbRows;
		this.nbCols = nbCols;
		this.adjacencyList = new HashMap<Point,HashSet<Point>>();

		Point p = null;
		Point neighbor = null;
		HashSet<Point> neighborsList = null;
		for(int i=0; i<nbRows; i++){
			for(int j=0; j<nbCols; j++){
				p = new Point(j,i);
				neighborsList = new HashSet<Point>(4);
				if(i>0) {
					// Top neighbor
					neighbor = new Point(j,i-1);
					neighborsList.add(neighbor);
				}
				if(i<nbRows-1) {
					// Bottom neighbor
					neighbor = new Point(j,i+1);
					neighborsList.add(neighbor);
				}
				if(j>0) {
					// Left neighbor
					neighbor = new Point(j-1,i);
					neighborsList.add(neighbor);
				}
				if(j<nbCols-1) {
					// Right neighbor
					neighbor = new Point(j+1,i);
					neighborsList.add(neighbor);
				}
				this.adjacencyList.put(p, neighborsList);
			}
		}
	}

	/**
	 * Get the number of rows of the grid
	 * 
	 * @return Number of rows
	 */

	public int getNbRows() {
		return nbRows;
	}

	/**
	 * Get the number of columns of the grid
	 * 
	 * @return Number of columns
	 */

	public int getNbCols() {
		return nbCols;
	}

	/**
	 * Get the set of nodes of the grid
	 * 
	 * @return Set of nodes
	 */

	public Set<Point> getNodesList() {
		return this.getAdjacencyList().keySet();
	}

	/**
	 * Get the adjacency list of the graph
	 * @return Adjacency list of the graph
	 */
	public HashMap<Point,HashSet<Point>> getAdjacencyList(){
		return this.adjacencyList;
	}

	/**
	 * Add an edge between two nodes
	 * 
	 * @param p1 Coordinates of the first node
	 * @param p2 Coordinates of the second node
	 */

	public void addEdge(Point p1, Point p2) {
		if(p1 != null && p2 != null && this.getAdjacencyList() != null) {
			this.getAdjacencyList().get(p1).add(p2);
			this.getAdjacencyList().get(p2).add(p1);
		}
	}

	/**
	 * Remove an edge between two nodes
	 * 
	 * @param p1 Coordinates of the first node
	 * @param p2 Coordinates of the second node
	 */

	public void removeEdge(Point p1, Point p2) {
		if(p1 != null && p2 != null && this.getAdjacencyList() != null) {
			this.getAdjacencyList().get(p1).remove(p2);
			this.getAdjacencyList().get(p2).remove(p1);
		}
	}

	/**
	 * Check if two nodes are connected by an edge (so if they are neighbors)
	 * 
	 * @param p1 Coordinates of the first node
	 * @param p2 Coordinates of the second node
	 * @return Boolean value equals to true if they are connected and false otherwise
	 */

	public boolean areConnected(Point p1, Point p2) {
		if(p1 != null && p2 != null && this.getAdjacencyList().containsKey(p1))
			return this.getAdjacencyList().get(p1).contains(p2);
		else
			return false;
	}

	/**
	 * Check if two nodes are connected by an edge (so if they are neighbors)
	 * 
	 * @param x1 X coordinate of the first node
	 * @param y1 Y coordinate of the first node
	 * @param x2 X coordinate of the second node
	 * @param y2 Y coordinate of the second node
	 * @return True if two node are connected, false otherwise
	 */

	public boolean areConnected(int x1, int y1, int x2, int y2) {
		Point p1 = new Point(x1,y1);
		Point p2 = new Point(x2,y2);
		return areConnected(p1,p2);
	}

	/**
	 * Get the distance between a point and a Side
	 * 
	 * @param start Point whose distance is calculated
	 * @param destination Targeted side
	 * @return Distance
	 */

	public int getDistanceToSide(Point start, Side destination) {
		switch(destination) {
			case TOP: return start.getY();
			case BOTTOM: return this.getNbRows() - 1 - start.getY();
			case LEFT: return start.getX();
			case RIGHT: return this.getNbCols() - 1 - start.getX();
			default: return Integer.MAX_VALUE;
		}
	}

	/**
	 * Get the list of neighbors of a node
	 * 
	 * @param node Node whose neighbors are searched
	 * @return Set of neighbors from a node
	 */

	public HashSet<Point> getListNeighbors(Point node) {
		return this.getAdjacencyList().get(node);
	}

	/**
	 * Find the shortest path that connects a point to a side of the grid, with a breadth-first search
	 * 
	 * @param start Node from where the path starts
	 * @param sideDest Side where the path must go to
	 * @return Points of the path from the start to the side, both included. It's empty if there is no path
	 */

	public List<Point> shortestPath(Point start, Side sideDest) {
		HashMap<Point,Point> parents = new HashMap<Point,Point>();
		ArrayDeque<Point> nodesToBeExpanded = new ArrayDeque<Point>();
		LinkedList<Point> path = new LinkedList<Point>();

		parents.put(start, null);
		nodesToBeExpanded.add(start);
		while(!nodesToBeExpanded.isEmpty()) {
			Point currentNode = nodesToBeExpanded.poll();
			if(getDistanceToSide(currentNode, sideDest) == 0) {
				for(Point p = currentNode; p != null; p = parents.get(p)) {
					path.addFirst(p);
				}
				return path;
			}
			for(Point neighbor : getListNeighbors(currentNode)) {
				if(!parents.containsKey(neighbor)) {
					parents.put(neighbor, currentNode);
					nodesToBeExpanded.add(neighbor);
				}
			}
		}
		return path;
	}

	/**
	 * Function to determine if there is a path that connects a point to the side of the grid it must reach
	 * 
	 * @param start Node from where the path starts
	 * @param sideDest Side where the path must go to
	 * @return Boolean value equals to true if a path exists and false if it doesn't
	 */

	public boolean existPath(Point start, Side sideDest) {
		return !shortestPath(start, sideDest).isEmpty();
	}
}
