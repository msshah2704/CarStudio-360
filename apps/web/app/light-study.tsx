import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import "./light.css";

type Wheel = { finish: (index: number) => void; dispose: () => void };
function Atelier() {
	const stage = useRef<HTMLElement>(null),
		wheel = useRef<Wheel | null>(null);
	const [live, setLive] = useState(false),
		[finish, set] = useState(0);
	useEffect(() => {
		const el = stage.current;
		if (!el) return;
		let active = true;
		function failed() {
			if (active) {
				wheel.current?.dispose();
				wheel.current = null;
				setLive(false);
			}
		}
		const io = new IntersectionObserver(
			async ([entry]) => {
				if (!entry.isIntersecting) return;
				io.disconnect();
				try {
					const url = "/generated/wheel.js";
					const module = await import(/* webpackIgnore: true */ url);
					if (active) {
						wheel.current = module.mount(el, failed);
						setLive(true);
					}
				} catch {
					failed();
				}
			},
			{ rootMargin: "150px" },
		);
		io.observe(el);
		return () => {
			active = false;
			io.disconnect();
			wheel.current?.dispose();
			wheel.current = null;
		};
	}, []);
	return (
		<section className="atelier" id="atelier">
			<div>
				<small>02　/　Form study</small>
				<h2>
					Turn the
					<br />
					light.
				</h2>
				<p>
					{live
						? "Drag the wheel or use the arrow keys to rotate."
						: "Explore the wheel collection in the showroom."}
				</p>
				{live && (
					<div className="metals">
						{["Silver", "Bronze", "Graphite"].map((name, i) => (
							<button
								type="button"
								key={name}
								aria-pressed={finish === i}
								onClick={() => {
									set(i);
									wheel.current?.finish(i);
								}}
							>
								{name}
							</button>
						))}
					</div>
				)}
				<Link href="/showroom">Explore showroom ↗</Link>
			</div>
			<figure
				ref={stage}
				className="rimStage"
				aria-label="Concept wheel"
				tabIndex={live ? 0 : -1}
			/>
		</section>
	);
}
export function LightStudy() {
	const [tone, set] = useState(0);
	const scene = useRef<HTMLElement>(null);
	useEffect(() => {
		const el = scene.current;
		if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		function move(e: PointerEvent) {
			if (e.pointerType === "mouse")
				el?.style.setProperty("--x", String(e.clientX / innerWidth - 0.5));
		}
		function scroll() {
			el?.style.setProperty(
				"--depth",
				String(Math.min(1, scrollY / innerHeight)),
			);
		}
		el.addEventListener("pointermove", move);
		window.addEventListener("scroll", scroll, { passive: true });
		return () => {
			el.removeEventListener("pointermove", move);
			window.removeEventListener("scroll", scroll);
		};
	}, []);
	return (
		<>
			<section ref={scene} className="study">
				<div className="coupe" data-tone={tone}>
					<div />
				</div>
				<div className="studyTitle">
					<small>01　/　Light study</small>
					<h1>Light in motion.</h1>
				</div>
				<nav aria-label="Chapters">
					{["top", "atelier", "services"].map((id) => (
						<a key={id} href={"#" + id} aria-label={id}>
							<span>{id}</span>
						</a>
					))}
				</nav>
				<div className="studyBar">
					<a href="#atelier">01　 ━━━　03　↓</a>
					<div>
						{["Petrol", "Silver", "Copper"].map((name, i) => (
							<button
								type="button"
								key={name}
								title={name}
								aria-label={name + " concept finish"}
								aria-pressed={tone === i}
								onClick={() => set(i)}
							/>
						))}
					</div>
					<Link href="/showroom">Customize my car　↗</Link>
				</div>
			</section>
			<Atelier />
		</>
	);
}
