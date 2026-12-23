export function Loading({ children }: { children: string }) {
	return (
		<div className="loadingState" role="status">
			<span>{children}</span>
			<div aria-hidden="true" />
		</div>
	);
}
export default function RouteLoading() {
	return <Loading>Loading…</Loading>;
}
