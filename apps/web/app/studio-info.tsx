import Link from "next/link";
import { useState } from "react";
import { demoCars } from "./demo/garage";
import { Photo } from "./studio-photo";

export function StudioInfo({
	page,
	showroom,
}: {
	page: "about" | "contact" | "gallery";
	showroom?: string;
}) {
	const [message, set] = useState(""),
		[status, notify] = useState("");
	if (page === "gallery")
		return (
			<>
				<h1>Gallery</h1>
				<p>Explore sample vehicles from the CarStudio 360 collection.</p>
				<div className="models">
					{demoCars
						.filter(
							(car, i, all) =>
								all.findIndex((x) => x.image === car.image) === i,
						)
						.map((car) => (
							<div className="model" key={car.id}>
								<Photo name={car.model} image={car.image} />
								<span>
									<span>
										<small>{car.make}</small>
										{car.model}
									</span>
								</span>
							</div>
						))}
				</div>
			</>
		);
	if (page === "about")
		return (
			<div className="hero">
				<small>{showroom || "CarStudio 360"}</small>
				<h1>About Us</h1>
				<p>
					We help you choose upgrades that fit your car. Start with your model,
					year and variant, then compare lighting, wheels, interior accessories
					and paint protection.
				</p>
				<p>
					Save your estimate and bring it to the studio to confirm fit, stock
					and installation costs.
				</p>
				<Link href="/showroom" className="cta">
					Explore the showroom →
				</Link>
			</div>
		);
	return (
		<div className="panel accountForm">
			<small>{showroom || "CarStudio 360"}</small>
			<h1>Contact Us</h1>
			<p>
				Include your car model, year and the upgrades you’re interested in.
				Share your enquiry with the studio representative who invited you.
			</p>
			<label>
				Your enquiry
				<textarea
					rows={6}
					value={message}
					placeholder="I have a 2026 Thar and would like a quote for seat covers…"
					onChange={(e) => {
						set(e.target.value);
						notify("");
					}}
				/>
			</label>
			<div className="choices">
				<button
					type="button"
					disabled={!message.trim()}
					onClick={async () => {
						try {
							await navigator.clipboard.writeText(message);
							notify(
								"Copied. Paste your enquiry into a message to your studio.",
							);
						} catch {
							notify("Select the text above and copy it manually.");
						}
					}}
				>
					Copy enquiry
				</button>
				<a
					className="cta"
					href={`mailto:?subject=${encodeURIComponent(`${showroom || "CarStudio 360"} enquiry`)}&body=${encodeURIComponent(message)}`}
				>
					Open email draft
				</a>
			</div>
			<p role="status">
				{status ||
					"Add your studio’s email address in the draft before sending."}
			</p>
		</div>
	);
}
