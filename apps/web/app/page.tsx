"use client";
import { ArrowUpRight, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Wordmark } from "./branding";
import { LightStudy } from "./light-study";
import { PublicHeader } from "./public-header";
import { Reviews } from "./reviews";
import { api } from "./studio-api";
import {
	ContactLinks,
	type Live,
	StudioMap,
	sampleContact,
} from "./studio-info";
import { useBrand } from "./studio-name";

const services = [
	["Alloy wheels", "100% 100%", "Compare designs and finishes for your model."],
	[
		"Paint protection film",
		"100% 0",
		"Explore clear protection and colour finishes.",
	],
	["Headlights", "0 0", "Find lighting options for your variant."],
	[
		"Ceramic coating",
		"0 100%",
		"Give your paint a glossy, easy-to-clean finish.",
	],
];
const stories = [
	[
		"Protection",
		"Clear PPF or colour PPF?",
		"Start with the paint you already have. Clear film lets the factory shade show through. Colour film changes the appearance, and the same colour can look very different in gloss and satin. Ask to see a sample against your car in daylight and shade.",
		"Before choosing, compare coverage. Ask which panels, edges and mirrors are included in the estimate, and how the installer handles seams. Keep the film’s care instructions and warranty with your invoice.",
	],
	[
		"Wheels",
		"Choosing alloys for your exact variant",
		"Start with the make, model, year and trim. Two versions of the same car can have different wheel sizes and brake clearances. Compare designs on your selected car and make a shortlist.",
		"Bring the tyre size and a photo of your current wheels to the studio. Ask the installer to confirm the bolt pattern, offset, load rating and clearance before ordering. Compare the installed prices, including any required hardware.",
	],
	[
		"Studio guide",
		"From a 360° preview to an estimate",
		"Open the showroom and choose your model, variant and colour. Try one upgrade at a time. Rotate the preview to compare how a finish looks from the front and side. A preview is an illustration, so check physical samples before deciding.",
		"Check the quantity for each product, especially wheels. Download the configuration PDF, then make a second version with different choices. Bring both to the studio to compare availability, installation and final prices.",
	],
];
// One ignition per document. Returning via client navigation must stay silent.
let ignitionAttempted = false;

function useIgnitionSound() {
	useEffect(() => {
		const [navigation] = performance.getEntriesByType("navigation");
		if (
			ignitionAttempted ||
			(navigation && new URL(navigation.name).pathname !== "/")
		)
			return;

		const sound = new Audio("/study/ignition.mp3?v=2");
		let stopped = false;
		let moved = false;
		let deadline: number;
		const frame = requestAnimationFrame(() => {
			if (document.hidden || location.pathname !== "/") return;
			ignitionAttempted = true;
			play(true);
		});

		function startTouch() {
			moved = false;
		}
		function moveTouch() {
			moved = true;
		}
		function removeFallback() {
			window.removeEventListener("touchstart", startTouch, true);
			window.removeEventListener("touchmove", moveTouch, true);
			window.removeEventListener("touchend", tap, true);
			window.removeEventListener("click", tap, true);
		}
		function tap(event: Event) {
			if (!event.isTrusted || (event.type === "touchend" && moved)) return;
			// A touch can also generate a click. Consume the retry before playing.
			removeFallback();
			play(false);
		}
		function play(automatic: boolean) {
			if (stopped || document.hidden || location.pathname !== "/") return;
			deadline = window.setTimeout(stop, 4000);
			void sound.play().then(
				() => clearTimeout(deadline),
				(error: DOMException) => {
					clearTimeout(deadline);
					if (stopped) return;
					if (automatic && error.name === "NotAllowedError") {
						const options = { capture: true, passive: true };
						window.addEventListener("touchstart", startTouch, options);
						window.addEventListener("touchmove", moveTouch, options);
						window.addEventListener("touchend", tap, options);
						window.addEventListener("click", tap, options);
					} else if (error.name !== "AbortError")
						console.info("Homepage engine audio unavailable", error.name);
				},
			);
		}
		function stop() {
			stopped = true;
			removeFallback();
			clearTimeout(deadline);
			cancelAnimationFrame(frame);
			sound.pause();
		}
		function onVisibilityChange() {
			if (document.hidden) stop();
		}
		document.addEventListener("visibilitychange", onVisibilityChange);
		window.addEventListener("pagehide", stop);
		return () => {
			stop();
			document.removeEventListener("visibilitychange", onVisibilityChange);
			window.removeEventListener("pagehide", stop);
		};
	}, []);
}

export default function Home() {
	useIgnitionSound();
	const brand = useBrand();
	const [staffName, setStaffName] = useState("");
	const [live, set] = useState<Live>([]),
		[dashboard, setDashboard] = useState<
			"admin" | "staff" | "customer" | null
		>();
	useEffect(() => {
		api("cms/public")
			.then((data) => {
				if (Array.isArray(data)) set(data);
			})
			.catch(() => {});
		let version = 0;
		function refresh() {
			const request = ++version;
			api("me")
				.then((u) => {
					if (request !== version) return;
					setStaffName(u.name ?? "");
					setDashboard(
						u.role === "Customer"
							? "customer"
							: u.permissions?.includes("accounts.manage")
								? "admin"
								: "staff",
					);
				})
				.catch((error) => {
					if (request !== version) return;
					setStaffName("");
					setDashboard(error.message === "401" ? null : undefined);
				});
		}
		refresh();
		window.addEventListener("focus", refresh);
		window.addEventListener("pageshow", refresh);
		return () => {
			version++;
			window.removeEventListener("focus", refresh);
			window.removeEventListener("pageshow", refresh);
		};
	}, []);
	const about = live.find((r) => r.id === "about")?.data,
		contact = live.find((r) => r.id === "contact")?.data ?? sampleContact;
	const location = contact?.coordinates || contact?.address;
	const maps =
		contact?.map ||
		(location
			? "https://www.google.com/maps/search/?api=1&query=" +
				encodeURIComponent(location)
			: "");
	return (
		<div className="homeSite" id="top">
			<PublicHeader
				dashboard={dashboard}
				staffName={dashboard === "staff" ? staffName : undefined}
			/>
			<main>
				<div>
					<LightStudy />
					<section id="services" className="homeWrap homeBlock">
						<div className="homeLabel">03　/　OUR SERVICES</div>
						<h2>Customise your car</h2>
						<div className="homeGrid">
							{services.map(([title, position, copy]) => (
								<Link key={title} href="/showroom">
									<div style={{ backgroundPosition: position }} />
									<h3>
										{title}
										<ArrowUpRight size={18} />
									</h3>
									<p>{copy}</p>
								</Link>
							))}
						</div>
					</section>
					<div className="homeBand">
						<section className="homeWrap homeBlock homeSplit" id="blog">
							<div>
								<div className="homeLabel">STUDIO BLOG</div>
								<h2>Before you upgrade</h2>
								<p>Practical guides for choosing your next upgrade.</p>
							</div>
							<div>
								{stories.map(([tag, title, first, second]) => (
									<details key={title}>
										<summary>
											<span>{tag}</span>
											{title}
											<Plus size={20} />
										</summary>
										<p>{first}</p>
										<p>{second}</p>
									</details>
								))}
							</div>
						</section>
					</div>
					<section id="contact" className="homeWrap homeBlock homeSplit">
						<div>
							<div className="homeLabel">VISIT THE STUDIO</div>
							<h2>Contact us</h2>
							{contact === sampleContact && <p>Sample contact details</p>}
							<p>{contact?.address || brand.name}</p>
							{contact?.hours && (
								<p>
									{contact.hours}{" "}
									{contact.holidays && " · Closed " + contact.holidays}
								</p>
							)}
							<ContactLinks contact={contact} />
							{maps && (
								<a
									className="homeCta"
									href={maps}
									target="_blank"
									rel="noreferrer"
								>
									Get directions <MapPin size={17} />
								</a>
							)}
							{!maps && (
								<p>
									Studio location and directions will appear here when
									available.
								</p>
							)}
						</div>
						{location ? (
							<StudioMap location={location} />
						) : (
							<div className="homeAbout">
								<h3>{about?.title || "About " + brand.name}</h3>
								<p>
									{about?.description ||
										"Explore accessories by model and variant, compare finishes and save a personalised estimate. Customers can view invoices and payment history in My account."}
								</p>
								<Link href="/about">About us →</Link>
							</div>
						)}
					</section>
				</div>
				<div className="homeWrap">
					<Reviews mode="home" />
				</div>
			</main>
			<footer>
				<div className="homeWrap">
					<Wordmark />
					<Link href="/about">About us</Link>
					<Link href="/gallery">Gallery</Link>
					<Link href="/contact">Contact us</Link>
					<a href="#top">Back to top ↑</a>
					<span>
						© {new Date().getFullYear()} {brand.name}
					</span>
				</div>
			</footer>
		</div>
	);
}
