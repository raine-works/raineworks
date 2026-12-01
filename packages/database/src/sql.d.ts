/**
 * A `.sql` file imported as text (`with { type: 'text' }`): a migration, embedded in whatever bundles it.
 *
 * @module sql
 */
declare module '*.sql' {
	const text: string;
	export default text;
}
