"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Plus, MapPin, Menu, X } from "lucide-react";
import { Wordmark } from "./branding";
import { useBrand } from "./studio-name";
import { api } from "./studio-api";
import {
	StudioMap,
	ContactLinks,
	sampleContact,
	type Live,
} from "./studio-info";
import "./home.css";
import { Reviews } from "./reviews";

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
export default function Home() {
	const brand = useBrand();
	const [live, set] = useState<Live>([]),
		[menu, toggle] = useState(false),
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
					if (request === version)
						setDashboard(
							u.role === "Customer"
								? "customer"
								: u.permissions?.includes("accounts.manage")
									? "admin"
									: "staff",
						);
				})
				.catch((error) => {
					if (request === version)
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
			<header>
				<div className="homeWrap homeNav">
					<Link href="/" aria-label={brand.name + " home"}>
						<Wordmark />
					</Link>
					<nav id="homeMenu" aria-label="Main menu" data-open={menu}>
						{Object.entries({
							"/showroom": "Showroom",
							"#services": "Services",
							"/gallery": "Gallery",
							"/reviews": "Reviews",
							"#blog": "Blog",
							"#contact": "Contact us",
						}).map(([href, title]) => (
							<Link key={href} href={href} onClick={() => toggle(false)}>
								{title}
							</Link>
						))}
					</nav>
					<div className="homeAccount">
						{dashboard === undefined ? null : dashboard ? (
							<Link className="homeCta" href={`/${dashboard}`}>
								{dashboard === "customer" ? (
									"My account"
								) : (
									<>
										{dashboard === "admin" ? "Admin" : "Staff"}
										<span className="dashboardSuffix"> dashboard</span>
									</>
								)}
							</Link>
						) : (
							<>
								<Link href="/customer">Sign in</Link>
								<Link className="homeCta" href="/customer?create=1">
									Sign up <ArrowUpRight size={16} />
								</Link>
							</>
						)}
						<button
							type="button"
							aria-expanded={menu}
							aria-controls="homeMenu"
							aria-label="Menu"
							onClick={() => toggle(!menu)}
						>
							{menu ? <X /> : <Menu />}
						</button>
					</div>
				</div>
			</header>
			<main>
				<div>
					<div className="homeHero">
						<div className="homeWrap">
							<div className="homeLabel">360° CAR CUSTOMISATION</div>
							<h1>
								Your car.
								<br />
								<em>Your style.</em>
							</h1>
							<p>
								Preview wheels, lighting and paint finishes on your car. Build a
								configuration and take your estimate with you.
							</p>
							<Link className="homeCta" href="/showroom">
								Explore showroom <ArrowRight size={19} />
							</Link>
						</div>
					</div>
					<section id="services" className="homeWrap homeBlock">
						<div className="homeLabel">OUR SERVICES</div>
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
