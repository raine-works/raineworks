/**
 * The order the featured projects are shown in, on the site's Home and the SSH app's home screen alike: the most stars
 * first. `GET /api/projects` lists every project by name and marks which are featured (the six with the most stars);
 * this keeps only those, and orders them.
 *
 * @module projects
 */

/** What ordering a project needs from it. */
export interface Ranked {
	featured: boolean;
	stars: number;
}

/**
 * The featured projects of `projects`, the most stars first. The sort is stable, so a tie keeps the order they came in
 * (the server's, by name). Returns a new array; `projects` is left as it was.
 */
export function featuredProjects<T extends Ranked>(projects: readonly T[]): T[] {
	return projects.filter((project) => project.featured).toSorted((a, b) => b.stars - a.stars);
}
