import { Package } from "lucide-react";
import { useState, useEffect } from "react";
import { api } from "./studio-api";
const refs = [
	"wheel",
	"camera",
	"mats",
	"audio",
	"led",
	"ppf",
	"ceramic",
	"rim",
];
export function Photo({
	image = "",
	name,
}: {
	image?: string | null;
	name: string;
}) {
	const [url, set] = useState("");
	const [broken, fail] = useState(false);
	const ref = image || "";
	useEffect(() => {
		let ignore = false;
		set("");
		fail(false);
		if (ref.startsWith("photo:"))
			api(`photo?id=${encodeURIComponent(ref.slice(6))}`)
				.then((r) => {
					if (!ignore) set(`data:image/jpeg;base64,${r.jpeg}`);
				})
				.catch(() => {
					if (!ignore) fail(true);
				});
		return () => {
			ignore = true;
		};
	}, [ref]);
	const car = /^car[0-5]$/.test(ref);
	const i = car ? Number(ref.slice(3)) : refs.indexOf(ref);
	if (i >= 0)
		return (
			<div
				className={car ? "photo carPhoto" : "photo"}
				role="img"
				aria-label={name}
				style={{
					backgroundImage: car
						? "url(/garage.png)"
						: i > 3
							? "url(/upgrades.png)"
							: "url(/sheet.png)",
					backgroundSize: car ? "200% 300%" : "200% 200%",
					backgroundPosition: `${(i % 2) * 100}% ${Math.floor((car ? i : i % 4) / 2) * (car ? 50 : 100)}%`,
				}}
			/>
		);
	const src =
		url || (/^(https:\/\/|data:image\/jpeg;base64,)/i.test(ref) ? ref : "");
	if (src && !broken)
		return (
			// biome-ignore lint/performance/noImgElement: These are browser-local previews or authenticated images.
			<img
				className="photo"
				alt={name}
				src={src}
				referrerPolicy="no-referrer"
				onError={() => fail(true)}
			/>
		);
	return (
		<div className="photo">
			<Package size={32} />
		</div>
	);
}
