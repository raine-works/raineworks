import { describe, expect, test } from 'bun:test';

import { featuredProjects } from '@raineworks/tools/projects';

const project = (name: string, stars: number, featured = true) => ({ name, stars, featured });

describe('the featured projects', () => {
	test('are only the featured ones, the most stars first, a tie keeping the order they came in', () => {
		const byName = [
			project('alpha', 1),
			project('beta', 5),
			project('gamma', 0, false),
			project('delta', 2),
			project('epsilon', 2),
			project('zeta', 1),
		];
		expect(featuredProjects(byName).map((each) => each.name)).toEqual(['beta', 'delta', 'epsilon', 'alpha', 'zeta']);
	});

	test('leave the list they’re given as it was', () => {
		const list = [project('alpha', 1), project('beta', 5)];
		featuredProjects(list);
		expect(list.map((each) => each.name)).toEqual(['alpha', 'beta']);
	});

	test('are none when nothing is featured', () => {
		expect(featuredProjects([project('alpha', 3, false)])).toEqual([]);
	});
});
