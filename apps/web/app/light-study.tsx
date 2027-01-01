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
	const [chapter, select] = useState(0);
	const scene = useRef<HTMLElement>(null);
	const ignition = useRef<HTMLVideoElement>(null);
	const turn = useRef<HTMLVideoElement>(null);
	const titles = ["After dark", "In profile", "Final cut"];
	function jump(index: number) {
		const el = scene.current;
		if (!el) return;
		const distance =
			el.offsetHeight - (el.firstElementChild?.clientHeight ?? 0);
		window.scrollTo({
			top:
				window.scrollY +
				el.getBoundingClientRect().top +
				(distance * index) / 2,
			behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
				? "instant"
				: "smooth",
		});
	}
	useEffect(() => {
		const el = scene.current,
			intro = ignition.current,
			orbit = turn.current;
		if (!el || !intro || !orbit) return;
		const reduced = matchMedia("(prefers-reduced-motion: reduce)");
		const clamp = (value: number) => Math.min(1, Math.max(0, value));
		const ease = (x: number) => {
			const t = clamp(x);
			return t * t * (3 - 2 * t);
		};
		let frame = 0;
		let position = NaN;
		let previous = 0;
		function draw(time: number) {
			frame = 0;
			if (!el || !orbit) return;
			const range = el.offsetHeight - (el.firstElementChild?.clientHeight ?? 0);
			const progress =
				clamp(-el.getBoundingClientRect().top / Math.max(1, range)) * 2;
			// Follow the scroll at the same rate on 60 and 120 Hz displays.
			const dt = Math.min(64, time - previous);
			previous = time;
			if (reduced.matches || !Number.isFinite(position)) {
				position = reduced.matches ? Math.round(progress) : progress;
			} else {
				position += (progress - position) * (1 - Math.exp(-dt / 72));
				if (Math.abs(position - progress) < 0.001) position = progress;
				else schedule();
			}
			select(Math.round(position));
			const enter = ease((position - 0.17) / 0.18);
			const exit = ease((position - 1.29) / 0.42);
			el.style.setProperty("--enter", String(enter));
			el.style.setProperty(
				"--profile",
				position >= 0.25 && position < 1.5 ? "1" : "0",
			);
			el.style.setProperty("--front", position < 0.25 ? "1" : "0");
			el.style.setProperty("--exit", String(exit));
			const turnProgress = ease((position - 0.34) / 0.66);
			el.style.setProperty("--turn", String(turnProgress));
			if (reduced.matches || position <= 0) return;
			if (!orbit.src) orbit.src = "/study/turn.mp4#t=0.13";
			if (orbit.readyState >= 2 && !orbit.seeking) {
				// The orbit passes through the matching head-on angle at 0.13s.
				const target =
					0.13 + turnProgress * Math.max(0, orbit.duration - 0.13 - 1 / 48);
				if (Math.abs(orbit.currentTime - target) > 0.012)
					orbit.currentTime = target;
				else orbit.classList.add("ready");
			}
		}
		function schedule() {
			if (!frame) frame = requestAnimationFrame(draw);
		}
		function preference() {
			if (!intro || !el || !orbit) return;
			if (reduced.matches) {
				intro.pause();
				orbit.hidden = true;
				intro.hidden = true;
				el.style.removeProperty("--drift");
			} else orbit.hidden = false;
			schedule();
		}
		function move(e: PointerEvent) {
			if (!reduced.matches && e.pointerType === "mouse")
				el?.style.setProperty(
					"--drift",
					`${(e.clientX / innerWidth - 0.5) * 20}px`,
				);
		}
		if (!reduced.matches && window.scrollY < 10) {
			intro.src = "/study/ignition.mp4#t=1.2";
			intro.playbackRate = 0.85;
			intro.play().catch(() => {
				if (intro.paused) intro.hidden = true;
			});
		}
		draw(performance.now());
		reduced.addEventListener("change", preference);
		el.addEventListener("pointermove", move);
		orbit.addEventListener("loadeddata", schedule);
		orbit.addEventListener("seeked", schedule);
		window.addEventListener("scroll", schedule, { passive: true });
		window.addEventListener("resize", schedule);
		return () => {
			cancelAnimationFrame(frame);
			reduced.removeEventListener("change", preference);
			el.removeEventListener("pointermove", move);
			orbit.removeEventListener("loadeddata", schedule);
			orbit.removeEventListener("seeked", schedule);
			window.removeEventListener("scroll", schedule);
			window.removeEventListener("resize", schedule);
		};
	}, []);
	return (
		<>
			<section ref={scene} className="study" aria-label="Concept car showcase">
				<div className="studyStage">
					<div key={chapter} className="studyTitle">
						<small>Studio series　 /　 0{chapter + 1}</small>
						<h1>{titles[chapter]}</h1>
					</div>
					<div
						className="studyShots"
						data-rear={chapter === 2}
						aria-hidden="true"
					>
						<div className="studyFront">
							<video
								ref={ignition}
								muted
								playsInline
								onPlaying={(e) => {
									if (matchMedia("(prefers-reduced-motion: reduce)").matches)
										return;
									e.currentTarget.hidden = false;
									e.currentTarget.classList.add("ready");
								}}
								onError={(e) => {
									e.currentTarget.hidden = true;
								}}
							/>
						</div>
						<div className="studySide">
							<video
								ref={turn}
								muted
								playsInline
								onError={(e) => {
									e.currentTarget.hidden = true;
								}}
							/>
						</div>
						<div className="studyRear" />
					</div>
					<div className="studyRail">
						{titles.map((name, i) => (
							<button
								type="button"
								key={name}
								onClick={() => jump(i)}
								aria-label={`Show ${name}`}
								aria-current={chapter === i ? "step" : undefined}
							/>
						))}
					</div>
					<div className="studyBar">
						{chapter === 2 ? (
							<a href="#atelier">Wheel studio ↓</a>
						) : (
							<button
								className="nextShot"
								type="button"
								onClick={() => jump(chapter + 1)}
							>
								Scroll to explore ↓
							</button>
						)}
						<Link href="/showroom">Customize my car　↗</Link>
					</div>
				</div>
			</section>
			<Atelier />
		</>
	);
}
