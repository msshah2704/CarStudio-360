import { Component, type ReactNode } from "react";
export class FeatureBoundary extends Component<{
	children: ReactNode;
	back: () => void;
}> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	render() {
		return this.state.failed ? (
			<article>
				<h1>Catalogue unavailable</h1>
				<button type="button" onClick={() => this.setState({ failed: false })}>
					Retry
				</button>
				<button type="button" onClick={this.props.back}>
					Staff portal
				</button>
			</article>
		) : (
			this.props.children
		);
	}
}
