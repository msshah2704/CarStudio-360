// Local example data only. Signed-in users load vehicle records and fitment from the catalogue.
export const demoCars = [
	["Mahindra", "Scorpio-N", "Black", "Z4", "Z8"],
	["Mahindra", "Thar", "Red", "AX", "LX"],
	["Toyota", "Fortuner", "White", "4x2", "4x4"],
	["Toyota", "Innova Hycross", "Silver", "VX", "ZX"],
	["Hyundai", "Creta", "Blue", "S", "SX"],
	["Hyundai", "Venue", "White", "S", "SX"],
].flatMap(([make, model, colour, ...variants], i) =>
	variants.map((variant, j) => ({
		id: `CS-CAR-${i}-${j}`,
		make,
		model,
		colour,
		variant,
		year: "2025",
		generation: "Sample",
		image: `car${i}`,
	})),
);
export const demoExtras = [
	[
		"CS-LED",
		"LED projector headlights",
		"18500",
		"led",
		"Headlights",
		"Projector pair with daytime running lights.",
	],
	[
		"CS-RIM",
		"Apex alloy wheel",
		"14500",
		"wheel",
		"Alloy Wheels",
		"Graphite finish. Priced per wheel.",
	],
	[
		"CS-PPF",
		"Paint protection film (PPF)",
		"45000",
		"ppf",
		"Protection",
		"Clear protective film for painted exterior panels.",
	],
	[
		"CS-CER",
		"Ceramic coating",
		"15000",
		"ceramic",
		"Protection",
		"Paint preparation and a hydrophobic ceramic finish.",
	],
	[
		"CS-CAM",
		"Dual dash camera",
		"8990",
		"camera",
		"Dash Cameras",
		"Front and rear recording with a compact mount.",
	],
	[
		"CS-MAT",
		"Contour floor mats",
		"3490",
		"mats",
		"Floor Mats",
		"Raised edges help contain dust and water.",
	],
	[
		"CS-AUD",
		"Pulse component speakers",
		"6790",
		"audio",
		"Sound System",
		"Paired drivers and separate tweeters.",
	],
].map(([id, name, price, image, category, description]) => ({
	id,
	name,
	price,
	image,
	category,
	description,
	kind: category === "Protection" ? "service" : "sku",
	installation: "0",
}));
export function sampleFit(id: string, car: string) {
	return id === "CS-LED"
		? !["car3", "car5"].includes(car)
		: id === "CS-MAT"
			? car !== "car1"
			: true;
}

export const sampleCategories: Record<string, string> = {
	"Alloy Wheels": "CS-WHEELS",
	Headlights: "CS-LIGHTING",
	"Floor Mats": "CS-INTERIOR",
	"Sound System": "CS-AUDIO",
	"Dash Cameras": "CS-ELECTRONICS",
	Protection: "CS-PROTECTION",
};
