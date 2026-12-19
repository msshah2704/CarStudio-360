"use client";
export default function RouteError({ retry }: { retry: () => void }) {
	return (
		<article>
			<h1>Staff portal interrupted</h1>
			<p>The page could not load.</p>
			<button type="button" onClick={retry}>
				Try again
			</button>
		</article>
	);
}
