import { useEffect, useState } from "react";
import index from "../public/spins/index.json";

type Pack = { folder: string; frames: number; layers: string[] };
const packs: Record<string, Pack> = index;

export function usePhotoSpin(vehicle: string, angle: number, layers: string[]) {
	const pack = packs[vehicle];
	const frame = pack
		? Math.round(((((angle % 360) + 360) % 360) * pack.frames) / 360) %
			pack.frames
		: 0;
	const paths =
		pack && layers.every((layer) => pack.layers.includes(layer))
			? ["base", ...layers]
					.map((layer) => `/spins/${pack.folder}/${layer}-${frame}.webp`)
					.join("|")
			: "";
	const [loaded, setLoaded] = useState<{
		paths: string;
		images: HTMLImageElement[];
	}>();
	useEffect(() => {
		if (!paths) return;
		let live = true;
		const images = paths.split("|").map((src) => {
			const img = new Image();
			img.src = src;
			return img;
		});
		Promise.all(images.map((img) => img.decode()))
			.then(() => {
				if (
					live &&
					images.every(
						(img) =>
							img.naturalWidth === images[0].naturalWidth &&
							img.naturalHeight === images[0].naturalHeight,
					)
				)
					setLoaded({ paths, images });
			})
			.catch(() => {
				if (live) setLoaded(undefined);
			});
		return () => {
			live = false;
		};
	}, [paths]);
	return loaded?.paths === paths ? loaded.images : undefined;
}
