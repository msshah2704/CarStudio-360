import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
	return {
		name: "MonsterTheCarWorld",
		short_name: "Monster",
		start_url: "/",
		display: "standalone",
		theme_color: "#101316",
		background_color: "#101316",
		icons: [192, 512].map((size) => ({
			src: "/alert-icon/" + size,
			sizes: size + "x" + size,
			type: "image/png",
		})),
	};
}
